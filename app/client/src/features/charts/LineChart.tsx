import { tr, bucketTitle, formatRub } from '../../shared/i18n/index.ts';
import type { ChartPoint } from '../../shared/api/money.ts';


/**
 * Плавный график факта против бюджета (ТЗ 46:18).
 *
 * Кривая строится кубическими Безье через середины отрезков: ломаная из
 * прямых на четырёх-пяти точках выглядит грубо, а сглаживание по всем точкам
 * сразу выносит кривую за пределы данных и рисует расход, которого не было.
 */
export function LineChart({
  points,
  through,
  cumulative,
  title,
  color,
}: {
  points: ChartPoint[];
  through?: string;
  cumulative: boolean;
  title: string;
  color: string;
}) {
  if (points.length < 2) {
    return (
      <div className="chart">
        <span className="chart__title">{title}</span>
        <p className="radar__hint">{tr("Для графика нужно хотя бы две точки")}</p>
      </div>
    );
  }

  const fact = points.filter(p => !through || p.from <= through).map((p) => (cumulative ? p.factCumulative : p.fact));
  const plan = points.map((p) => (cumulative ? p.planCumulative : p.plan));
  const max = Math.max(1, ...fact, ...plan);

  const W = 560;
  const H = 200;
  const PAD = 28;

  const x = (i: number) => PAD + (i * (W - PAD * 2)) / (points.length - 1);
  const y = (v: number) => H - PAD - (v / max) * (H - PAD * 2);

  return (
    <div className="chart">
      <span className="chart__title">{title}</span>

      <svg viewBox={`0 0 ${W} ${H}`} className="chart__svg" role="img" aria-label={title}>
        {[0, 0.5, 1].map((r) => (
          <line key={r} x1={PAD} x2={W - PAD} y1={y(max * r)} y2={y(max * r)} className="chart__grid" />
        ))}

        <path d={smooth(points.map((_, i) => [x(i), y(plan[i]!)]))} className="chart__plan" />
        <path
          d={smooth(fact.map((v, i) => [x(i), y(v)]))}
          className="chart__fact"
          style={{ stroke: color }}
        />

        {points.map((p, i) => (
          <g key={p.from}>
            {i < fact.length && <circle cx={x(i)} cy={y(fact[i]!)} r="3" className="chart__dot" style={{ fill: color }}>
              <title>{tr("{0}: факт {1} ₽, план {2} ₽", bucketTitle(p.label), formatRub(fact[i]!), formatRub(plan[i]!))}</title>
            </circle>}
            <text x={x(i)} y={H - 8} className="chart__label" textAnchor="middle">
              {bucketTitle(p.label)}
            </text>
          </g>
        ))}
      </svg>

      <div className="chart__legend">
        <span className="chart__key" style={{ background: color }} /> {tr("факт")}
        <span className="chart__key chart__key--plan" /> {tr("бюджет")}
      </div>
    </div>
  );
}

/** Сглаживание через середины отрезков: кривая не вылезает за данные. */
function smooth(pts: (readonly [number, number])[]): string {
  if (pts.length < 2) return '';
  let d = `M${pts[0]![0].toFixed(1)} ${pts[0]![1].toFixed(1)}`;
  for (let i = 1; i < pts.length; i += 1) {
    const [px, py] = pts[i - 1]!;
    const [cx, cy] = pts[i]!;
    const mx = (px + cx) / 2;
    d += ` Q${px.toFixed(1)} ${py.toFixed(1)} ${mx.toFixed(1)} ${((py + cy) / 2).toFixed(1)}`;
    d += ` Q${cx.toFixed(1)} ${cy.toFixed(1)} ${cx.toFixed(1)} ${cy.toFixed(1)}`;
  }
  return d;
}
