import { Anchor, Text } from "@mantine/core";
import { Link } from "react-router";
import { Signed } from "../format";
import { getLevel, z } from "../lib/confidence";
import type { RolePlayer } from "../lib/roleShape";
import { ROLE_HOW } from "../lib/roles";
import { HeadTip } from "./HeadTip";

// What the team page and the game preview share when they draw players by role.

export const lastName = (n: string) => n.trim().split(/\s+/).slice(1).join(" ") || n;
export const signed = (v: number) => `${v < 0 ? "−" : "+"}${Math.abs(v).toFixed(2)}`;


/** Blue or red when the range clears an average skater at the reader's confidence level, faded when it only leans, else grey. */
export function verdict(p: RolePlayer) {
  const s = p.v / p.se, clear = Math.abs(s) > z(), lean = !clear && Math.abs(s) > 1;
  return { clear, lean, cls: clear || lean ? (s > 0 ? "good" : "bad") : "even" };
}

/** A player on a role's row, sized by ice time (`most` = the ice time of the largest dot); hollow when he is out. */
export function Dot({ p, most, out = false }: { p: RolePlayer; most: number; out?: boolean }) {
  const v = verdict(p), size = Math.round(9 + 11 * Math.sqrt(Math.min(p.w, most) / most));
  return <span className={`rs-dot ${out ? "out" : v.cls}${v.lean && !out ? " lean" : ""}`} style={{ width: size, height: size, left: -size / 2, top: -size / 2 }} />;
}

/** How many players fill a role, against the average team's seats. */
export function Seats({ n, typical }: { n: number; typical: number }) {
  return <span className="rs-seats">{Array.from({ length: Math.max(n, typical) }, (_, i) => <i key={i} className={i >= n ? "fewer" : i >= typical ? "extra" : ""} />)}</span>;
}

/** One player's Impact as on the rest of the site (grey band = range of an average skater), plus his role's average as a tick. */
export function PlayerBar({ p, avg, note }: { p: RolePlayer; avg: number; note: string }) {
  const S = 0.6, at = (v: number) => ((Math.min(S, Math.max(-S, v)) + S) / (2 * S)) * 100;
  const half = z() * p.se, clear = Math.abs(p.v) > half;
  return (
    <div className="rs-player">
      <span className="rs-who"><Anchor component={Link} to={`/player/${p.id}`} size="sm">{p.name}</Anchor><Text span size="xs" c="dimmed" display="block">{note}</Text></span>
      <span className={`rbar rs-bar ${clear ? (p.v > 0 ? "good" : "bad") : "even"}`}>
        <span className="rbar-band" style={{ left: `${at(-half)}%`, width: `${at(half) - at(-half)}%` }} />
        <span className="rbar-fill" style={{ left: `${Math.min(50, at(p.v))}%`, width: `${Math.abs(at(p.v) - 50)}%` }} />
        <span className="rbar-mid" style={{ left: "50%" }} />
        <span className="rs-tick" style={{ left: `${at(avg)}%` }} />
      </span>
      <span className="rs-value"><Signed v={p.v} digits={2} margin={half} /></span>
    </div>
  );
}

export function RoleKey({ out = false }: { out?: boolean }) {
  return (
    <div className="rs-key wrap">
      <span><i className="k-all" />all NHL</span><span><i className="k-avg" />role average</span><span><i className="k-zero" />average skater</span>
      <span><i className="rs-dot good" />better</span><span><i className="rs-dot bad" />worse</span>
      {getLevel() >= 80 && <span><i className="rs-dot bad lean" />faded: leans</span>}<span><i className="rs-dot even" />can't tell</span>
      {out && <span><i className="rs-dot out" />out</span>}
      <span className="rs-seats"><i className="extra" />extra</span><span className="rs-seats"><i className="fewer" />one fewer</span>
      <span><HeadTip label="How roles work" tip={ROLE_HOW} /></span>
    </div>
  );
}
