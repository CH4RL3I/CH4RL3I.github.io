import { niceScale, signed, dateText } from '@/lib/honest-odds/forward-log.mjs';
import { BACKTEST } from '@/content/honest-odds';

type Point = { n: number; mean: number; lo: number | null; hi: number | null };
type Props = {
  series: Point[];
  verdictAfter: number;
  frozenAt: string;
  nextResolution: number | null;
  ci: { lo: number | null; hi: number | null };
  layout: 'wide' | 'narrow';
};

const GEOMETRY = {
  wide: { w: 928, h: 390, l: 52, r: 150, t: 50, b: 40, xStep: 50, font: 11 },
  narrow: { w: 360, h: 340, l: 50, r: 14, t: 66, b: 36, xStep: 100, font: 10 },
} as const;

/** Hand-made SVG: running mean P&L per contract over resolved picks (docs/honest-odds-direction.md, section 2.3). */
export function ForwardChart({ series, verdictAfter, frozenAt, nextResolution, ci, layout }: Props) {
  const g = GEOMETRY[layout];
  const id = 'ho-' + layout;
  const n = series.length;
  const xMax = Math.max(verdictAfter, Math.ceil(n / g.xStep) * g.xStep);
  // The first few running means and bands swing widely; the scale follows the line from 10 picks and the band from 20, and clips the rest.
  const settled = n >= 10 ? series.filter((p) => p.n >= 10) : series;
  const yValues = [0, BACKTEST.mean, ...settled.map((p) => p.mean), ...series.filter((p) => p.n >= 20).flatMap((p) => [p.lo ?? p.mean, p.hi ?? p.mean])];
  const { lo, hi, ticks } = niceScale(yValues, layout === 'wide' ? 7 : 6);
  const pw = g.w - g.l - g.r;
  const ph = g.h - g.t - g.b;
  const x = (v: number) => g.l + (v / xMax) * pw;
  const y = (v: number) => g.t + ((hi - v) / (hi - lo)) * ph;
  const xTicks: number[] = [];
  for (let v = 0; v <= xMax; v += g.xStep) xTicks.push(v);

  const line = series.map((p, k) => (k ? 'L' : 'M') + x(p.n).toFixed(1) + ' ' + y(p.mean).toFixed(1)).join(' ');
  const banded = series.filter((p) => p.lo !== null && p.hi !== null);
  const band = banded.length > 1
    ? 'M' + banded.map((p) => x(p.n).toFixed(1) + ' ' + y(p.hi as number).toFixed(1)).join(' L') + ' L' + [...banded].reverse().map((p) => x(p.n).toFixed(1) + ' ' + y(p.lo as number).toFixed(1)).join(' L') + ' Z'
    : null;
  const last = series[n - 1];
  const yBack = y(BACKTEST.mean);
  const frozen = dateText(Date.parse(frozenAt + 'T00:00:00Z'));
  const endY = last ? y(last.mean) : 0;
  // Keep the end label clear of the backtest label on the wide layout.
  const endLabelY = last ? (Math.abs(endY - yBack) < 26 ? (endY <= yBack ? Math.min(endY, yBack - 26) : Math.max(endY, yBack + 26)) : endY) : 0;
  const ciText = ci.lo !== null && ci.hi !== null ? '95% CI ' + signed(ci.lo) + ' to ' + signed(ci.hi) : null;

  return (
    <svg
      viewBox={'0 0 ' + g.w + ' ' + g.h}
      width="100%"
      className="ho-chart block h-auto"
      style={{ fontSize: g.font }}
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <clipPath id={id + '-plot'}>
          <rect x={g.l} y={g.t} width={pw} height={ph} />
        </clipPath>
      </defs>

      {ticks.map((v) => (
        <g key={v}>
          <line x1={g.l} x2={g.l + pw} y1={y(v)} y2={y(v)} className={v === 0 ? 'ho-zero' : 'ho-grid'} />
          <text x={g.l - 8} y={y(v)} dy="0.35em" textAnchor="end">{signed(v, 2)}</text>
        </g>
      ))}
      {xTicks.map((v) => (
        <text key={v} x={x(v)} y={g.t + ph + 20} textAnchor={v === 0 ? 'start' : 'middle'}>{v}</text>
      ))}
      <text x={g.l + pw} y={g.h - 2} textAnchor="end">RESOLVED PICKS</text>
      <text x={g.l - 8} y={layout === 'wide' ? g.t - 36 : 12} textAnchor="start">USD PER CONTRACT</text>

      {/* Backtest reference: dashed neutral line, labelled at its end. */}
      <line x1={g.l} x2={g.l + pw} y1={yBack} y2={yBack} className="ho-ref" />
      {layout === 'wide' ? (
        <text x={g.l + pw + 10} y={yBack} dy="0.35em">BACKTEST {signed(BACKTEST.mean)}</text>
      ) : (
        <text x={g.l + 6} y={yBack - 6} className="ho-halo">BACKTEST {signed(BACKTEST.mean)}</text>
      )}

      {/* Notes with 1px pointers (Distill). */}
      <line x1={x(0)} x2={x(0)} y1={g.t - 8} y2={g.t + ph} className="ho-pointer" />
      <text x={x(0) + 6} y={g.t - 12}>{'RULE FROZEN ' + frozen.toUpperCase()}</text>
      <line x1={x(verdictAfter)} x2={x(verdictAfter)} y1={g.t - (layout === 'wide' ? 8 : 26)} y2={g.t + ph} className="ho-verdict" />
      <text x={x(verdictAfter) - (layout === 'wide' ? 0 : 0)} y={g.t - (layout === 'wide' ? 12 : 30)} textAnchor={layout === 'wide' && verdictAfter < xMax ? 'middle' : 'end'}>
        {'VERDICT AT ' + verdictAfter + ' RESOLVED'}
      </text>

      {n === 0 ? (
        <g>
          <text x={g.l + pw / 2} y={g.t + ph * 0.74} textAnchor="middle" className="ho-empty ho-halo">No pick has resolved yet.</text>
          {nextResolution !== null && (
            <text x={g.l + pw / 2} y={g.t + ph * 0.74 + 20} textAnchor="middle" className="ho-empty-sub ho-halo">
              {'The first ones close from ' + dateText(nextResolution) + '.'}
            </text>
          )}
        </g>
      ) : (
        <g>
          <g clipPath={'url(#' + id + '-plot)'}>
            {band && <path d={band} className="ho-band" />}
            <path d={line} className="ho-line" />
          </g>
          <circle cx={x(last.n)} cy={endY} r={4} className="ho-end" />
          {layout === 'wide' ? (
            <g>
              {Math.abs(endLabelY - endY) > 1 && <line x1={x(last.n) + 6} x2={g.l + pw + 6} y1={endY} y2={endLabelY} className="ho-pointer" />}
              <text x={g.l + pw + 10} y={endLabelY} dy="0.35em" className="ho-strong">{'LIVE ' + signed(last.mean)}</text>
              {ciText && <text x={g.l + pw + 10} y={endLabelY + 16} dy="0.35em">95% CI</text>}
              {ciText && <text x={g.l + pw + 10} y={endLabelY + 31} dy="0.35em">{signed(ci.lo) + ' TO ' + signed(ci.hi)}</text>}
            </g>
          ) : (
            <g>
              <text x={Math.min(x(last.n) + 8, g.l + pw)} y={endY - 10} textAnchor={x(last.n) > g.l + pw / 2 ? 'end' : 'start'} className="ho-strong">{'LIVE ' + signed(last.mean)}</text>
            </g>
          )}
        </g>
      )}
    </svg>
  );
}
