import type { Condition, ScoredValue } from "@/engine/types";

export function Panel({ title, right, wide, children, id, className }: { title: string; right?: React.ReactNode; wide?: boolean; children: React.ReactNode; id?: string; className?: string }) {
  return (
    <section className={`panel${wide ? " wide" : ""}${className ? ` ${className}` : ""}`} id={id}>
      <div className="ph"><span>{title}</span>{right != null && <span>{right}</span>}</div>
      {children}
    </section>
  );
}

export function Row({ label, value, tone, dim }: { label: React.ReactNode; value: React.ReactNode; tone?: "acc"; dim?: boolean }) {
  return <div className="r"><span>{label}</span><span className={`v${tone ? ` ${tone}` : ""}${dim ? " dim" : ""}`}>{value}</span></div>;
}

export function ScoreRow({ s }: { s: ScoredValue }) {
  const na = s.score == null;
  return (
    <div className={`ar${na ? " na" : ""}`} title={s.note}>
      <span className="an">{s.label}</span>
      <span className="av">{s.display}{s.note && s.score == null ? ` · ${s.note}` : ""}</span>
      <span className="as">{na ? "—" : s.score}</span>
      <div className="bar"><i style={{ width: `${na ? 0 : s.score}%` }} /></div>
    </div>
  );
}

export function ConditionRow({ c }: { c: Condition }) {
  return (
    <div className="r">
      <span className="lbl"><i className={`dot${c.tone === "accent" ? "" : ` ${c.tone}`}`} />{c.label}</span>
      <span className="v dim">{c.detail}</span>
    </div>
  );
}

export function Spark({ values, className = "spark", raw }: { values: number[]; className?: string; raw?: number[] }) {
  const w = 200, h = 60;
  if (values.length < 2) return <svg className={className} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true"><path className="g" d={`M0 ${h / 2}H${w}`} /></svg>;
  const all = raw ? values.concat(raw) : values;
  let mn = Math.min(...all), mx = Math.max(...all);
  if (mx - mn < 1e-6) { mn -= 1; mx += 1; }
  const pad = (mx - mn) * 0.1; mn -= pad; mx += pad;
  const x = (i: number, n: number) => (i / (n - 1)) * w;
  const y = (v: number) => h - ((v - mn) / (mx - mn)) * h;
  const d = values.map((v, i) => `${i ? "L" : "M"}${x(i, values.length).toFixed(1)} ${y(v).toFixed(1)}`).join(" ");
  return (
    <svg className={className} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
      <path className="g" d={`M0 ${h * 0.25}H${w}M0 ${h * 0.5}H${w}M0 ${h * 0.75}H${w}`} />
      <path className="a" d={`${d} L${w} ${h} L0 ${h} Z`} />
      {raw && raw.map((v, i) => <circle key={i} className="raw" cx={x(i, raw.length)} cy={y(v)} r="1.6" />)}
      <path className="l" d={d} />
    </svg>
  );
}
