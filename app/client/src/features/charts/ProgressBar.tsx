import { tr, formatRub } from '../../shared/i18n/index.ts';


/**
 * Прогресс-бар по категории (ТЗ 43:28, 49:49, 50:40).
 *
 * Проценты — внутри полосы, рубли — над ней. Кнопка «Прогноз» дорисовывает
 * третью величину тонкой неоновой линией. Если прогноз выходит за пределы
 * полосы, линия останавливается на краю, а число пишется рядом: линия,
 * уехавшая за карточку, ничего не сообщает, кроме того, что она уехала.
 */
export function ProgressBar({
  label,
  glyph,
  color,
  fact,
  plan,
  level,
  forecast,
  showForecast,
}: {
  label: string;
  glyph: string | null;
  color: string;
  fact: number;
  plan: number;
  level: string;
  forecast: number | null;
  showForecast: boolean;
}) {
  const hasPlan = plan > 0;
  const ratio = hasPlan ? fact / plan : 0;
  const width = Math.min(100, ratio * 100);

  const forecastRatio = hasPlan && forecast !== null ? forecast / plan : null;
  const forecastOut = forecastRatio !== null && forecastRatio > 1;
  const forecastLeft = forecastRatio === null ? 0 : Math.min(100, forecastRatio * 100);

  return (
    <div className="pbar">
      <div className="pbar__head">
        <span className="pbar__name">
          {glyph && <span aria-hidden="true">{glyph} </span>}
          {label}
        </span>
        <span className="pbar__numbers">
          <b>{formatRub(fact)} ₽</b>
          {hasPlan ? tr(" из {0} ₽", formatRub(plan)) : tr(" (без бюджета)")}
        </span>
      </div>

      <div className={`pbar__track${hasPlan ? '' : ' pbar__track--noplan'}`}>
        <span
          className={`pbar__fill pbar__fill--${hasPlan ? level : 'none'}`}
          style={{ width: `${hasPlan ? width : 100}%`, background: hasPlan ? undefined : color }}
        />

        {hasPlan && <span className="pbar__percent">{Math.round(ratio * 100)}%</span>}

        {showForecast && forecastRatio !== null && (
          <span
            className={`pbar__forecast${forecastOut ? ' pbar__forecast--out' : ''}`}
            style={{ left: `${forecastLeft}%` }}
            title={tr("Прогноз к концу периода: {0} ₽", formatRub(forecast!))}
          />
        )}
      </div>

      {showForecast && forecast !== null && (
        <span className={`pbar__forecastValue${forecastOut ? ' pbar__forecastValue--bad' : ''}`}>
          {tr("прогноз")} {formatRub(forecast)} ₽
          {forecastRatio !== null && ` (${Math.round(forecastRatio * 100)}%)`}
        </span>
      )}
    </div>
  );
}
