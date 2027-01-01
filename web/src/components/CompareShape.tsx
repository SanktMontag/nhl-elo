// Two skaters on one stat, drawn like the league-shape post card: the league's spread, both places on it, each one's range and the
// gap between them. Ink is the first player and orange the second: names only, never better or worse, and used nowhere but here
// and on that card. Blue and red keep their one meaning and appear only in each player's number.
import { Text } from "@mantine/core";
import type { ReactNode } from "react";
import { strength } from "../lib/confidence";
import type { Shape } from "../lib/leagueShape";
import { avgOf, formatValue, gap, ordinal, verdictOf, type Metric, type Percentiles, type Skater } from "../lib/skaters";
import { HeadTip } from "./HeadTip";
import { ShapeArea } from "./LeagueShape";

export function CompareShape({ m, a, b, names, pct, s }: { m: Metric; a: Skater; b: Skater; names: [string, string]; pct: Percentiles; s: Shape }) {
  const g = gap(m, a, b), avg = m.margin ? avgOf(m, a) : null;
  const who = [a, b].map((r, i) => {
    const few = !!m.tooFew?.(r), v = few ? null : m.get(r) ?? null, mg = few ? null : m.margin?.(r) ?? null, vd = verdictOf(m, r);
    return { name: names[i], id: i ? "b" : "a", v, few, vd, p: few ? null : pct.get(r.player_id)?.[m.key] ?? null, ranged: v != null && mg != null && Number.isFinite(mg), mg: mg ?? 0 };
  });
  const on = who.filter((w) => w.v != null), lower = on.length === 2 && s.at(on[1].v!) < s.at(on[0].v!) ? 1 : 0;
  const span = (lo: number, hi: number) => { const [x, y] = [s.at(lo), s.at(hi)].sort((p, q) => p - q); return { left: `${x}%`, width: `${Math.max(y - x, 0.5)}%` }; };
  const top = (v: number) => (1 - s.height(v) * 0.96) * 100;
  const ahead = g?.better === "a" ? 0 : g?.better === "b" ? 1 : null, lean = g?.lean === "a" ? 0 : g?.lean === "b" ? 1 : null;
  const size = g?.text.replace(/^[+−]/, ""), ranged = g != null && Number.isFinite(g.margin) && avg != null;
  const give = ranged ? formatValue({ ...m, signed: false, format: m.format === "mult" ? "dec2" : m.format === "pct" ? "pts" : m.format }, g.margin).replace(/^[+−]/, "") : null;
  const call = !g ? "No gap to compare" : g.better === null ? `Gap ${size}` : ahead != null ? `${names[ahead]} by ${size}` : lean != null ? `${names[lean]} probably better` : "Can't tell them apart";
  const label = `${m.label}: ${who.map((w) => `${w.name} ${w.few ? "too few minutes" : formatValue(m, w.v)}${w.p != null ? `, ${ordinal(w.p)} percentile` : ""}`).join("; ")}. ${call}${ahead != null ? ", clear of the uncertainty" : ""}.`;
  return (
    <div className="panel cs">
      <div className="cs-head">
        <Text fz={13} fw={600} ff="heading"><HeadTip label={m.label} tip={m.def} /></Text>
        <span className={`cs-call ${ahead == null ? "open" : ""}`}>{ahead != null && <i>{strength()} better</i>}{call}</span>
      </div>
      <div className="cs-who">
        {who.map((w) => (
          <span key={w.id}><b className={`cs-${w.id}`}>{w.name}</b> {w.few ? <span className="even">too few minutes</span> : <><b className={`num ${w.vd === "none" ? "" : w.vd}`}>{formatValue(m, w.v)}</b>{w.p != null && <span className="even num"> {ordinal(w.p)}</span>}</>}</span>
        ))}
      </div>
      <div className="cs-grid" role="img" aria-label={label}>
        <span />
        <div className="cs-plot">
          <ShapeArea s={s} />
          {avg != null && <span className="ls-avg cs-avg" style={{ left: `${s.at(avg)}%`, bottom: `-${16 * on.filter((w) => w.ranged).length + (ranged ? 18 : 0)}px` }} />}
          {on.map((w) => {
            const x = s.at(w.v!), y = top(w.v!), left = on.length === 2 && who.indexOf(w) === lower;
            const down = w.ranged ? (w.id === "a" || !who[0].ranged ? 3 : 19) : 0;
            return (
              <span key={w.id} className={`cs-${w.id}`}>
                <span className="cs-drop" style={{ left: `${x}%`, top: `${y}%`, bottom: `-${down}px` }} />
                <span className="ls-dot" style={{ left: `${x}%`, top: `${y}%` }} />
                <b className="cs-name" style={{ top: `${y}%`, ...(left ? { right: `calc(${100 - x}% + 8px)` } : x + 4 + w.name.length * 2.8 > 100 ? { right: 0, marginTop: -20 } : { left: `calc(${x}% + 8px)` }) }}>{w.name}</b>
              </span>
            );
          })}
        </div>
        {who.filter((w) => w.ranged).map((w) => [
          <b key={`n${w.id}`} className={`cs-side cs-${w.id}`}>{w.name}</b>,
          <div key={w.id} className={`cs-bar cs-${w.id}`}><span className="cs-range" style={span(w.v! - w.mg, w.v! + w.mg)} /><span className="cs-tick" style={{ left: `${s.at(w.v!)}%` }} /></div>,
        ])}
        {ranged && <>
          <b className="cs-side">Gap</b>
          <div className="cs-bar">
            <span className="cs-gapband" style={span(avg + g.diff - g.margin, avg + g.diff + g.margin)} />
            <span className={`cs-gap ${ahead != null ? "clear" : ""}`} style={span(Math.min(avg, avg + g.diff), Math.max(avg, avg + g.diff))} />
          </div>
        </>}
      </div>
      <Text fz={11} c="dimmed" lh={1.3} className="num">{!g ? "" : g.better === null ? "No range for this one, so the gap isn't judged" : ranged ? `Gap ${g.text} (±${give})` : "Too few games for a range"}</Text>
    </div>
  );
}

/** The key under a page of these. */
export const compareKey = (names: [string, string], who: string, level: number): [ReactNode, string][] => [
  [<span className="ls-key"><i className="all" /></span>, `${who}; darker = the middle half`],
  [<><b className="cs-a">{names[0]}</b> / <b className="cs-b">{names[1]}</b></>, `where each sits, with the ${level}% range below`],
  [<span className="ls-key"><i className="avg" /></span>, "average; better is always to the right"],
  ["Gap", "dark when clear; to the right of the dashed line, the first player is ahead"],
  [<><span className="good">Blue</span> / <span className="bad">red</span></>, "that player is clear of average"],
];
