/**
 * Ступени операции из ТЗ: шесть весов, у каждого своё животное. При проведении
 * животное шлёпается печатью в пустой кружок карточки.
 *
 * Границы читаются как «до 500» и «от 500 до 2000», то есть нижняя граница
 * входит в ступень, верхняя нет. Ровно 500 ₽ — уже капибара, а не мышь.
 *
 * Ступень «очень большие» в надиктованном ТЗ осталась без животного.
 * Носорог — рабочее умолчание, отмечено в открытых вопросах плана.
 */

export type WeightTier = 'tiny' | 'small' | 'medium' | 'large' | 'huge' | 'giant';

export interface WeightLevel {
  tier: WeightTier;
  /** Нижняя граница включительно, в копейках. */
  fromKopeks: number;
  title: string;
  animal: string;
  emoji: string;
}

/** От большего к меньшему: поиск идёт первым подходящим сверху. */
export const WEIGHT_LEVELS: readonly WeightLevel[] = [
  { tier: 'giant', fromKopeks: 500_000_00, title: 'Гигантские', animal: 'кит', emoji: '🐋' },
  { tier: 'huge', fromKopeks: 25_000_00, title: 'Очень большие', animal: 'носорог', emoji: '🦏' },
  { tier: 'large', fromKopeks: 10_000_00, title: 'Большие', animal: 'слон', emoji: '🐘' },
  { tier: 'medium', fromKopeks: 2_000_00, title: 'Средние', animal: 'кабан', emoji: '🐗' },
  { tier: 'small', fromKopeks: 500_00, title: 'Маленькие', animal: 'капибара', emoji: '🦫' },
  { tier: 'tiny', fromKopeks: 0, title: 'Крошечные', animal: 'мышь', emoji: '🐭' },
];

/** Ступень по сумме в копейках. Знак не важен: вес считается по модулю. */
export function weightLevel(kopeks: number): WeightLevel {
  const abs = Math.abs(kopeks);
  for (const level of WEIGHT_LEVELS) {
    if (abs >= level.fromKopeks) return level;
  }
  // Недостижимо: последняя ступень начинается с нуля.
  return WEIGHT_LEVELS[WEIGHT_LEVELS.length - 1]!;
}

export function weightTier(kopeks: number): WeightTier {
  return weightLevel(kopeks).tier;
}
