/**
 * Звуки действий (ТЗ 16:05): проведение расхода, проведение дохода и отмена
 * звучат по-разному.
 *
 * Звуки синтезируются в браузере, а не лежат файлами. Причин две. Первая:
 * программа передаётся другим людям, и тащить с ней чужие звуковые файлы
 * значит тащить и вопрос о правах на них. Вторая: три коротких сигнала весят
 * меньше килобайта кода против сотен килобайт mp3, которые пришлось бы
 * грузить до первого клика.
 *
 * Звук включается сам от действия человека, поэтому браузер его не блокирует:
 * запрет на автозапуск снимается первым же нажатием.
 */
type SoundName = 'expense' | 'income' | 'cancel';

interface Tone {
  /** Частоты по порядку: короткая мелодия из двух-трёх нот. */
  notes: number[];
  /** Длительность одной ноты, секунды. */
  step: number;
  type: OscillatorType;
  gain: number;
}

const TONES: Record<SoundName, Tone> = {
  // Расход: две ноты вниз, звук «ушло»
  expense: { notes: [660, 440], step: 0.09, type: 'triangle', gain: 0.06 },
  // Доход: две ноты вверх, звук «пришло»
  income: { notes: [523, 784], step: 0.09, type: 'sine', gain: 0.07 },
  // Отмена: короткий глухой щелчок вниз
  cancel: { notes: [300, 200], step: 0.06, type: 'square', gain: 0.04 },
};

let context: AudioContext | null = null;
let enabled = true;

/** Звук можно выключить в личном кабинете. */
export function setSoundEnabled(value: boolean): void {
  enabled = value;
}

export function soundEnabled(): boolean {
  return enabled;
}

function audio(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  // Ленивое создание: контекст, созданный до первого клика, браузер
  // держит остановленным, и первый звук пропадает.
  const Ctor = window.AudioContext ?? (window as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  context ??= new Ctor();
  if (context.state === 'suspended') void context.resume();
  return context;
}

export function play(name: SoundName): void {
  if (!enabled) return;
  const ctx = audio();
  if (!ctx) return;

  const tone = TONES[name];
  const start = ctx.currentTime;

  tone.notes.forEach((frequency, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = tone.type;
    osc.frequency.value = frequency;

    const at = start + i * tone.step;
    // Плавное затухание: резкий обрыв даёт щелчок в динамике
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(tone.gain, at + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + tone.step);

    osc.connect(gain).connect(ctx.destination);
    osc.start(at);
    osc.stop(at + tone.step + 0.02);
  });
}
