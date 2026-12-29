export interface Point { t: number; v: number }
export interface TrendPoint extends Point { trend: number }

const DAY = 86_400_000;

/**
 * Time-aware exponentially weighted moving average. The weight of each new
 * reading depends on the time elapsed since the previous one, so irregular
 * sampling (a week-long gap, three readings in one morning) is handled correctly.
 */
export function ewmaTrend(points: Point[], tauDays = 10): TrendPoint[] {
  const sorted = [...points].filter((p) => Number.isFinite(p.v)).sort((a, b) => a.t - b.t);
  const out: TrendPoint[] = [];
  let trend = NaN, lastT = NaN;
  for (const p of sorted) {
    if (!Number.isFinite(trend)) { trend = p.v; }
    else {
      const dtDays = Math.max(0, (p.t - lastT) / DAY);
      const alpha = 1 - Math.exp(-dtDays / tauDays);
      trend = trend + alpha * (p.v - trend);
    }
    lastT = p.t;
    out.push({ t: p.t, v: p.v, trend });
  }
  return out;
}

/** Least-squares slope of the trend over the trailing window, in units per week. */
export function slopePerWeek(points: TrendPoint[], windowDays = 28, at?: number): number | null {
  if (!points.length) return null;
  const end = at ?? points[points.length - 1].t;
  const win = points.filter((p) => p.t >= end - windowDays * DAY && p.t <= end);
  if (win.length < 3) return null;
  const n = win.length;
  const mt = win.reduce((s, p) => s + p.t, 0) / n;
  const mv = win.reduce((s, p) => s + p.trend, 0) / n;
  let num = 0, den = 0;
  for (const p of win) { num += (p.t - mt) * (p.trend - mv); den += (p.t - mt) * (p.t - mt); }
  if (den === 0) return null;
  return (num / den) * 7 * DAY;
}

/** Trend value at an arbitrary time: the last trend point at or before t (or the first after). */
export function trendAt(points: TrendPoint[], t: number): number | null {
  if (!points.length) return null;
  let best: TrendPoint | null = null;
  for (const p of points) { if (p.t <= t) best = p; else break; }
  return (best ?? points[0]).trend;
}
