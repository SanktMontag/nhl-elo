// The small grey graphics on closed rows: each draws the numbers behind its own row, so a glance says something before a tap.
// Ink only: blue and red stay for verdicts, which need a range and a sentence. Hidden from screen readers (the hint has the words).
import type { ReactNode } from "react";
import { loadJson, useLoad } from "../data";

const W = 84, H = 26;
const Mini = ({ children }: { children: ReactNode }) => <svg className="mini" viewBox={`0 0 ${W} ${H}`} aria-hidden>{children}</svg>;
const f1 = (x: number) => x.toFixed(1);

/** A line through the values with a dot at the latest. `range` fixes the scale (else its own); `at` draws a dashed
 *  reference, and `span` keeps at least that much either side of it, so a flat line looks flat. */
export function MiniLine({ v, range, at, span = 0 }: { v: number[]; range?: [number, number]; at?: number; span?: number }) {
  if (v.length < 2) return null;
  const all = at == null ? v : [...v, at - span, at + span];
  const [lo, hi] = range ?? [Math.min(...all), Math.max(...all)];
  const X = (i: number) => 2 + (i / (v.length - 1)) * (W - 7), Y = (x: number) => H - 4 - ((x - lo) / (hi - lo || 1)) * (H - 8);
  return (
    <Mini>
      {at != null && <line className="ref" x1={0} x2={W} y1={Y(at)} y2={Y(at)} />}
      <path className="line" d={`M${v.map((x, i) => `${f1(X(i))} ${f1(Y(x))}`).join("L")}`} />
      <circle className="ink" cx={X(v.length - 1)} cy={Y(v[v.length - 1])} r={2.6} />
    </Mini>
  );
}

/** Bars from a zero line, oldest or best first. `strong` marks the ones to draw dark (default: all alike). */
export function MiniBars({ v, strong }: { v: number[]; strong?: boolean[] }) {
  if (!v.length) return null;
  const hi = Math.max(0, ...v), lo = Math.min(0, ...v), Y = (x: number) => 2 + ((hi - x) / (hi - lo || 1)) * (H - 4);
  const step = Math.min(W / v.length, 12), w = step * 0.72, x0 = W - step * v.length;
  return (
    <Mini>
      {v.map((x, i) => <rect key={i} className={strong?.[i] ? "ink" : "soft"} x={f1(x0 + i * step)} width={f1(w)} y={f1(Math.min(Y(x), Y(0)))} height={f1(Math.max(Math.abs(Y(x) - Y(0)), 0.8))} />)}
      {lo < 0 && <line className="ref solid" x1={x0} x2={W} y1={Y(0)} y2={Y(0)} />}
    </Mini>
  );
}

/** Lengths side by side, longest first: a ranking. */
export function MiniRank({ v }: { v: number[] }) {
  if (!v.length) return null;
  const step = H / v.length;
  return <Mini>{v.map((x, i) => <rect key={i} className={i ? "soft" : "ink"} x={0} y={f1(i * step + step * 0.15)} height={f1(step * 0.7)} width={f1((x / v[0]) * W)} />)}</Mini>;
}

/** Ranges against average (the centre line): dark when clear of it. */
export function MiniRanges({ rows }: { rows: { v: number; m: number }[] }) {
  const some = rows.filter((r) => Number.isFinite(r.m)).slice(0, 3);
  if (!some.length) return null;
  const far = Math.max(...some.map((r) => Math.abs(r.v) + r.m)), X = (x: number) => W / 2 + (x / far) * (W / 2 - 2), step = H / some.length;
  return (
    <Mini>
      <line className="ref" x1={W / 2} x2={W / 2} y1={0} y2={H} />
      {some.map((r, i) => {
        const y = step * (i + 0.5);
        return <g key={i}><line className="range" x1={X(r.v - r.m)} x2={X(r.v + r.m)} y1={y} y2={y} /><circle className={Math.abs(r.v) > r.m ? "ink" : "mid"} cx={X(r.v)} cy={y} r={2.6} /></g>;
      })}
    </Mini>
  );
}

/** One bar with a tick: a share of the whole (tick at half), or an amount against what was expected. */
export function MiniBullet({ v, tick, max }: { v: number; tick: number; max: number }) {
  const X = (x: number) => Math.max(0, Math.min(1, x / max)) * W;
  return <Mini><rect className="track" x={0} y={8} width={W} height={10} /><rect className="soft" x={0} y={8} width={f1(X(v))} height={10} /><rect className="ink" x={f1(Math.min(X(tick) - 1, W - 2))} y={4} width={2} height={18} /></Mini>;
}

/** Two amounts back to back from the middle. */
export function MiniPair({ left, right }: { left: number; right: number }) {
  const top = Math.max(left, right, 1), w = (x: number) => (x / top) * (W / 2 - 2);
  return <Mini><rect className="faint" x={f1(W / 2 - w(left))} y={8} width={f1(w(left))} height={10} /><rect className="mid" x={W / 2} y={8} width={f1(w(right))} height={10} /><line className="ref solid" x1={W / 2} x2={W / 2} y1={3} y2={H - 3} /></Mini>;
}

/** Parts of a whole in one bar, darkest first. */
export function MiniStack({ v }: { v: number[] }) {
  const all = v.reduce((a, x) => a + x, 0);
  if (!(all > 0)) return null;
  let x = 0;
  return <Mini>{v.map((p, i) => { const w = (p / all) * W, r = <rect key={i} className={["mid", "soft", "faint"][i]} x={f1(x)} y={8} width={f1(Math.max(0, w - 1))} height={10} />; x += w; return r; })}</Mini>;
}

/** Yes or no, season by season: filled when the call was right. */
export function MiniCalls({ v }: { v: number[] }) {
  if (!v.length) return null;
  const n = Math.ceil(v.length / 2), s = Math.min(W / n, H / 2), x0 = W - n * s;
  return <Mini>{v.map((ok, i) => <rect key={i} className={ok ? "mid" : "open"} x={f1(x0 + (i % n) * s + 1.5)} y={f1(Math.floor(i / n) * s + (H - 2 * s) / 2 + 1.5)} width={f1(s - 3)} height={f1(s - 3)} rx={1.5} />)}</Mini>;
}

const NY = 5;
/** Where shots come from, bigger dots for more: the net at the right end, and with `against` the other end on the left. */
export function MiniShots({ shots, against }: { shots?: string; against?: string }) {
  if (!shots) return null;
  const nx = shots.length / NY, half = against ? (W - 6) / 2 : 46, cw = half / nx, ch = H / NY;
  const dots = (s: string, X: (i: number) => number) => [...s].map((c, k) => c !== "0" && (
    <circle key={k} className={Number(c) >= 6 ? "ink" : "soft"} cx={f1(X(Math.floor(k / NY) + 0.5))} cy={f1((NY - 0.5 - (k % NY)) * ch)} r={(0.3 + 0.033 * Number(c) ** 2).toFixed(2)} />));
  return <Mini>{dots(shots, (i) => W - half + i * cw)}{against && dots(against, (i) => half - i * cw)}</Mini>;
}

/** A career from 18 to 40 with a dot at his age; `ahead` opens the years after it. */
export function MiniAge({ age, ahead }: { age: number; ahead?: boolean }) {
  const X = (a: number) => 3 + ((Math.min(40, Math.max(18, a)) - 18) / 22) * (W - 6), x = X(age), y = H / 2;
  return (
    <Mini>
      {ahead && <path className="faint" d={`M${f1(x)} ${y}L${f1(X(age + 5))} ${y - 10}L${f1(X(age + 5))} ${y + 10}Z`} />}
      <line className="ref solid" x1={0} x2={W} y1={y} y2={y} />
      {[18, 22, 26, 30, 34, 38].map((a) => <line key={a} className="ref solid" x1={X(a)} x2={X(a)} y1={y - 3} y2={y + 3} />)}
      <circle className="ink" cx={f1(x)} cy={y} r={3.6} />
    </Mini>
  );
}

export interface TeamMinis { shotsFor?: string; shotsAgainst?: string; calls: number[]; elo: number[]; points: number[] }
export interface PlayerMinis { seasons?: number[]; rating?: number[]; games?: number[]; shots?: string }
export const useTeamMinis = (code: string): TeamMinis | undefined => useLoad("fold-minis-teams", () => loadJson<Record<string, TeamMinis>>("fold_minis_teams.json")).data?.[code];
export const usePlayerMinis = (id: number): PlayerMinis | undefined => useLoad("fold-minis-players", () => loadJson<Record<string, PlayerMinis>>("fold_minis_players.json")).data?.[id];
