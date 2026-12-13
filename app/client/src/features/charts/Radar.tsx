import { tr } from '../../shared/i18n/index.ts';
/**
 * Радарная диаграмма по категориям (ТЗ 32:50, 44:42).
 *
 * Нарисована своим SVG, а не библиотекой. Причины две. Библиотека графиков
 * весит больше, чем весь остальной клиент, а нужен из неё один тип диаграммы.
 * И вторая: здесь особая шкала — сто процентов это бюджет, а не максимум по
 * данным, и факт обязан выходить за контур при перерасходе. Готовые радары
 * нормируют по максимуму и такой перерасход прячут.
 */
export interface RadarAxis {
  label: string;
  /** Бюджет как доля. Всегда единица либо пусто, если бюджета нет. */
  plan: number | null;
  /** Факт как доля бюджета. Больше единицы означает перерасход. */
  fact: number | null;
  /** Сырая сумма — для подписи. */
  raw: number;
}

const SIZE = 240;
const CENTER = SIZE / 2;
/** Радиус, соответствующий ста процентам плана. Запас снаружи — под перерасход. */
const R100 = 74;
const R_MAX = 104;

export function Radar({ axes }: { axes: RadarAxis[] }) {
  const n = axes.length;
  if (n < 3) {
    return <p className="radar__hint">{tr("Для диаграммы нужно хотя бы три категории")}</p>;
  }

  const angle = (i: number) => (Math.PI * 2 * i) / n - Math.PI / 2;
  const point = (i: number, radius: number) => {
    const r = Math.min(radius, R_MAX);
    return [CENTER + Math.cos(angle(i)) * r, CENTER + Math.sin(angle(i)) * r] as const;
  };

  const ringPath = (ratio: number) =>
    axes
      .map((_, i) => {
        const [x, y] = point(i, R100 * ratio);
        return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(' ') + ' Z';

  const withFact = axes.every((a) => a.fact !== null);
  const factPath = withFact
    ? axes
        .map((a, i) => {
          const [x, y] = point(i, R100 * (a.fact ?? 0));
          return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`;
        })
        .join(' ') + ' Z'
    : null;

  return (
    <div className="radar">
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="radar__svg" role="img" aria-label={tr("Диаграмма по категориям")}>
        {/* Кольца: 50 %, 100 % и 150 % от бюджета */}
        {[0.5, 1, 1.4].map((ratio) => (
          <path key={ratio} d={ringPath(ratio)} className={ratio === 1 ? 'radar__ring radar__ring--plan' : 'radar__ring'} />
        ))}

        {axes.map((a, i) => {
          const [x, y] = point(i, R_MAX);
          return <line key={a.label} x1={CENTER} y1={CENTER} x2={x} y2={y} className="radar__spoke" />;
        })}

        {factPath && <path d={factPath} className="radar__fact" />}

        {axes.map((a, i) => {
          const [x, y] = point(i, R_MAX + 12);
          return (
            <text
              key={a.label}
              x={x}
              y={y}
              className="radar__label"
              textAnchor={x > CENTER + 4 ? 'start' : x < CENTER - 4 ? 'end' : 'middle'}
              dominantBaseline="middle"
            >
              {a.label.length > 12 ? `${a.label.slice(0, 11)}…` : a.label}
            </text>
          );
        })}
      </svg>

      {!withFact && (
        <p className="radar__hint">
          {tr("У части категорий бюджет не установлен, поэтому контур факта не строится")}
        </p>
      )}
    </div>
  );
}
