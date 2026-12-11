// "Form" post: one team's last 10 games. For each skater, 5v5 on-ice expected goals for minus against in each game and
// over the whole stretch, the stretch judged against his own earlier games this season (usualStretch in breakdown.ts).
// The three furthest above and below their usual are shown large, everyone else as a total. Plain TypeScript.

import type { GameRow } from "../../data.ts";
import type { EloGame } from "../overview.ts";
import type { EloTeam, TeamXgGame } from "../teams.ts";
import { usualRange, usualStretch, type SkaterLine } from "./breakdown.ts";
import { fullCaption, type Post } from "./cards.ts";
import type { CaptionParts } from "./platforms.ts";
import { band, BODY, chipWidth, coded, C, day, footer, HEAD, header, keyPic, pct, runs, signed, svg, text, width } from "./svg.ts";
import { often, SKATER_EXT, SKATER_MAX } from "./breakdown.ts";

const SITE = "greyareahockey.com";
export const FORM_GAMES = 10;
const MIN_PLAYED = 5;
const shortName = (name: string) => (name.includes(" ") ? `${name[0]}. ${name.split(" ").slice(1).join(" ")}` : name);
const lastName = (name: string) => name.split(" ").slice(1).join(" ") || name;

type Call = SkaterLine["call"];
export interface FormSlot { net: number; lo: number | null; hi: number | null; call: Call }
export interface FormPlayer {
  id: number; name: string; gp: number; g: number; ixg: number;
  /** One per team game in the stretch, oldest first; null = didn't play. */
  slots: (FormSlot | null)[];
  net: number; typical: number | null; lo: number | null; hi: number | null; call: Call;
}
export interface TeamForm {
  team: string; through: string; w: number; l: number; otl: number; share: number | null; players: FormPlayer[]; level: number;
}

/**
 * `rows` are the team's player-game rows this season; `current` the ids of skaters on the team now, so a player who
 * has since been traded away is left out. Null until the team has played FORM_GAMES games.
 */
export function teamForm(o: {
  code: string; teams: EloTeam[]; games: EloGame[]; xg: TeamXgGame[]; rows: GameRow[]; current?: Set<number>; z: number; level: number;
}): TeamForm | null {
  const t = o.teams.find((x) => x.Abbrev === o.code);
  if (!t) return null;
  const mine = o.rows.filter((r) => r.team === o.code);
  const published = new Set(mine.map((r) => r.game_id));
  const last = o.games.filter((g) => (g.Home === t.Team || g.Away === t.Team) && g["Away Score"] != null && published.has(g.game_id))
    .sort((a, b) => a.Date.localeCompare(b.Date) || a.game_id - b.game_id).slice(-FORM_GAMES);
  if (last.length < FORM_GAMES) return null;
  const ids = last.map((g) => g.game_id), inStretch = new Set(ids);
  let w = 0, l = 0, otl = 0;
  for (const g of last) {
    const won = (g["Home Score"] > g["Away Score"]) === (g.Home === t.Team);
    if (won) w += 1; else if (g.Outcome === "OT" || g.Outcome === "SO") otl += 1; else l += 1;
  }
  const x = o.xg.filter((r) => r.team === o.code && inStretch.has(r.game_id));
  const f = x.reduce((s, r) => s + (r.xgf_5v5 ?? 0), 0), a = x.reduce((s, r) => s + (r.xga_5v5 ?? 0), 0);

  const skaters = mine.filter((r) => r.pos !== "G" && r.has_shifts && (r.toi_5v5 ?? 0) > 0 && (!o.current || o.current.has(r.player_id)));
  const byPlayer = new Map<number, GameRow[]>();
  for (const r of skaters) byPlayer.set(r.player_id, [...(byPlayer.get(r.player_id) ?? []), r]);
  const netOf = (r: GameRow) => (r.oi_xgf_5v5 ?? 0) - (r.oi_xga_5v5 ?? 0);
  const players: FormPlayer[] = [];
  for (const [id, all] of byPlayer) {
    const played = all.filter((r) => inStretch.has(r.game_id));
    if (played.length < MIN_PLAYED) continue;
    const slots = ids.map((gid) => {
      const r = played.find((q) => q.game_id === gid);
      if (!r) return null;
      const u = usualRange(r.toi_5v5 ?? 0, netOf(r), all.filter((q) => q.game_id !== gid), o.z);
      return { net: netOf(r), lo: u.lo, hi: u.hi, call: u.call };
    });
    // "earlier" means before the stretch started, so games he missed inside it don't change the comparison
    const earlier = all.filter((r) => !inStretch.has(r.game_id) && r.date <= last[0].Date);
    players.push({ id, name: all[0].name, gp: played.length, g: played.reduce((s, r) => s + (r.g ?? 0), 0),
      ixg: played.reduce((s, r) => s + (r.ixg ?? 0), 0), slots, ...usualStretch(played, earlier, o.z) });
  }
  players.sort((p, q) => gap(q) - gap(p) || q.net - p.net);
  return { team: o.code, through: last[last.length - 1].Date, w, l, otl, share: f + a > 0 ? f / (f + a) : null, players, level: o.level };
}

/**
 * How far the stretch is from his typical one, in half-widths of his range (past ±1 = outside it), so a player who is
 * clearly outside always ranks ahead of one who is merely further off in xG. 0 when there's nothing to compare with.
 */
const gap = (p: FormPlayer) => (p.typical == null || p.lo == null || p.hi == null || p.hi === p.lo ? 0 : (p.net - p.typical) / ((p.hi - p.lo) / 2));

const rect = (x: number, y: number, w: number, h: number, fill: string, rx = 0, extra = "") =>
  `<rect x="${x}" y="${y}" width="${Math.max(0, w)}" height="${h}" rx="${rx}" fill="${fill}" ${extra}/>`;
const colOf = (c: Call) => (c === "above" ? C.blue : c === "below" ? C.red : C.greyMark);
const outside = (c: Call) => c === "above" || c === "below";

/** Fixed scales, the same on every card: a 10-game total in ±5 xG (gridlines every 2), one game in ±1.5 xG (as on the game page
 *  and the other cards). Bars stop at the outer tick and end in an arrow past it. */
const TOTAL_EXT = 5.3, TOTAL_MAX = 5, TOTAL_TICKS = [-4, -2, 0, 2, 4];
const arrow = (x: number, cy: number, dir: number, size: number, fill: string) =>
  `<path d="M${x + dir * 2} ${cy - size} l${dir * size * 1.1} ${size} l${-dir * size * 1.1} ${size} z" fill="${fill}"/>`;

/** The site's player bar for the whole stretch: grey usual range, bar from zero, tick at his typical stretch. */
function totalBar(p: FormPlayer, x: number, cy: number, w: number, h: number) {
  const mid = x + w / 2, X = (v: number) => mid + (Math.max(-TOTAL_MAX, Math.min(TOTAL_MAX, v)) / TOTAL_EXT) * (w / 2);
  return TOTAL_TICKS.map((t) => rect(mid + (t / TOTAL_EXT) * (w / 2) - 0.5, cy - h * 0.72, 1, h * 1.44, t ? C.zone : C.mid, 0, t ? `opacity="0.7"` : "")).join("")
    + (p.lo == null || p.hi == null ? "" : rect(X(p.lo), cy - h / 2, X(p.hi) - X(p.lo), h, C.zone, 4, `opacity="0.6"`))
    + rect(Math.min(mid, X(p.net)), cy - h * 0.19, Math.max(2, Math.abs(X(p.net) - mid)), h * 0.38, colOf(p.call), 3)
    + (Math.abs(p.net) > TOTAL_MAX ? arrow(X(p.net), cy, Math.sign(p.net), h * 0.3, colOf(p.call)) : "")
    + (p.typical == null ? "" : rect(X(p.typical) - 1.25, cy - h * 0.45, 2.5, h * 0.9, C.ink));
}

/** Each game, oldest first, as an upright version of the same bar; a dot where he didn't play. */
function strip(p: FormPlayer, x: number, cy: number, w: number, h: number) {
  const step = w / p.slots.length, Y = (v: number) => cy - (Math.max(-SKATER_MAX, Math.min(SKATER_MAX, v)) / SKATER_EXT) * (h / 2);
  return `<line x1="${x}" x2="${x + w}" y1="${cy}" y2="${cy}" stroke="${C.zone}"/>` + p.slots.map((s, i) => {
    const bx = x + i * step + step * 0.12, bw = step * 0.76;
    if (!s) return `<circle cx="${bx + bw / 2}" cy="${cy}" r="2.5" fill="${C.mid}"/>`;
    return (s.lo == null || s.hi == null ? "" : rect(bx, Y(s.hi), bw, Y(s.lo) - Y(s.hi), C.zone, 2, `opacity="0.55"`))
      + rect(bx + bw * 0.22, Math.min(cy, Y(s.net)), bw * 0.56, Math.max(2, Math.abs(Y(s.net) - cy)), colOf(s.call), 2)
      + (Math.abs(s.net) > SKATER_MAX ? `<path d="M${bx + bw * 0.15} ${Y(s.net)} l${bw * 0.35} ${s.net > 0 ? -7 : 7} l${bw * 0.35} ${s.net > 0 ? 7 : -7} z" fill="${colOf(s.call)}"/>` : "");
  }).join("");
}

const pill = (x: number, cy: number, call: Call) => rect(x, cy - 10, 60, 20, colOf(call), 10)
  + text(x + 30, cy + 4, call.toUpperCase(), { size: 11, weight: 700, fill: C.white, anchor: "middle" });

export function formCard(d: TeamForm): Post {
  const W = 1080, H = 1350, P = 56, FULL = W - 2 * P;
  const rated = d.players.filter((p) => p.typical != null);
  const hot = rated.filter((p) => gap(p) > 0).slice(0, 3);
  const cold = rated.filter((p) => gap(p) < 0).slice(-3).reverse();
  const rest = d.players.filter((p) => !hot.includes(p) && !cold.includes(p)).sort((p, q) => q.net - p.net);
  const above = rated.filter((p) => p.call === "above"), below = rated.filter((p) => p.call === "below").reverse();
  const chance = Math.round(rated.length * (1 - d.level / 100));
  const record = `${d.w}–${d.l}–${d.otl}`;
  const count = rated.length
    ? `${above.length + below.length} of ${rated.length} skaters outside their usual over the stretch (chance alone: about ${chance})`
    : "too early to know anyone's usual";

  let body = header(W, P, `${d.team} form · through ${day(d.through)}`) + band(P, P + 40, FULL, d.team)
    + coded(P, 160, d.team, { size: 46, home: true })
    + text(P + chipWidth(46) + 20, 159, `Last ${FORM_GAMES} games: who's really hot, who's not`, { size: 36, family: HEAD, weight: 700, max: FULL - chipWidth(46) - 20 })
    + text(P, 204, [record, d.share == null ? "" : `5v5 xG share ${pct(d.share, 1)}`, count].filter(Boolean).join(" · "), { size: 22, fill: C.text2, max: FULL });

  // picture key, as on the other cards, then what the band and tick mean
  if (rated.length) body += [[0, "usual for him"], [1, "unusually good"], [-1, "unusually bad"]].map(([k, label], i) =>
      keyPic(P + 12 + i * 250 + (k === -1 ? 12 : 0), 236, k as 0 | 1 | -1, 0.8) + text(P + 12 + i * 250 + 72, 242, label as string, { size: 17, fill: C.ink })).join("")
    + keyPic(P + 12, 262, "tick", 0.8)
    + runs(P + 84, 268, [{ s: "Grey band: ", weight: 700 }, { s: `${often(d.level)} of his ordinary ${FORM_GAMES}-game stretches. `, fill: C.text2 }, { s: "Tick: ", weight: 700 }, { s: "his usual. Same scales on every card.", fill: C.text2 }], 15);

  let y = rated.length ? 284 : 236;
  for (const [title, list] of [["Furthest above their usual", hot], ["Furthest below their usual", cold]] as const) {
    if (!list.length) continue;
    body += text(P, y + 24, title, { size: 28, family: HEAD, weight: 600 });
    y += 38;
    for (const p of list) {
      const out = outside(p.call), name = shortName(p.name);
      body += rect(P, y, FULL, 96, C.white, 12, `stroke="${C.line}"`)
        + text(P + 20, y + 36, name, { size: Math.min(28, Math.floor(28 * (188 / Math.max(188, width(name, 28, HEAD, 700) * 1.1)))), family: HEAD, weight: 700 })
        + text(P + 20, y + 59, `${p.gp} GP · ${p.g} G, ${p.ixg.toFixed(1)} ixG`, { size: 15, fill: C.grey, max: 190 })
        + (out ? pill(P + 20, y + 76, p.call) : text(P + 20, y + 80, "within his usual", { size: 14, family: BODY, fill: C.grey }))
        + strip(p, P + 220, y + 48, 360, 72)
        + totalBar(p, P + 600, y + 48, 260, 34)
        + text(W - P - 20, y + 59, signed(p.net, 1), { size: 34, family: HEAD, weight: 700, anchor: "end", fill: out ? colOf(p.call) : C.ink });
      y += 106;
    }
    y += 10;
  }
  if (rest.length) {
    body += text(P, y + 24, `${hot.length || cold.length ? "Everyone else" : "Every skater"} · ${FORM_GAMES}-game total`, { size: 28, family: HEAD, weight: 600 });
    y += 40;
    const per = Math.ceil(rest.length / 2), cw = (FULL - 40) / 2, rowH = Math.min(36, Math.floor((1240 - y) / per));
    rest.forEach((p, i) => {
      const x = P + Math.floor(i / per) * (cw + 40), cy = y + (i % per) * rowH + rowH / 2, out = outside(p.call);
      body += text(x, cy + 7, shortName(p.name), { size: 20, family: HEAD, weight: out ? 700 : 600, fill: out ? colOf(p.call) : C.ink, max: 160 })
        + totalBar(p, x + 168, cy, cw - 236, Math.min(22, rowH - 8))
        + text(x + cw, cy + 7, signed(p.net, 1), { size: 20, family: HEAD, weight: 700, anchor: "end", fill: out ? colOf(p.call) : C.text2 });
    });
  }
  const unrated = d.players.some((p) => p.typical == null);
  body += footer(W, H, P, `${unrated ? "No grey band: under 10 earlier games. " : ""}Raw 5v5 on-ice xG for − against; strips run oldest first, dot = didn't play. Totals on a ±5 xG scale, games on ±1.5; an arrow means past the edge.`, true);

  const names = (list: FormPlayer[]) => list.map((p) => `${lastName(p.name)} ${signed(p.net, 1)}`).join(", ");
  const head = `${d.team}'s last ${FORM_GAMES}: ${record}${d.share == null ? "" : `, ${pct(d.share, 1)} of 5v5 expected goals`}.`;
  const calls = [
    above.length ? `Clearly above their usual: ${names(above)}.` : "",
    below.length ? `Clearly below their usual: ${names(below)}.` : "",
    rated.length && !above.length && !below.length ? "No skater is clearly outside his usual over the stretch." : "",
  ];
  const parts: CaptionParts = {
    lines: [head, ...calls, rated.length ? `${above.length + below.length} of ${rated.length} outside their range; chance alone would give about ${chance}.` : ""],
    must: 2, link: `${SITE}/teams/${d.team}`, team: d.team,
  };
  const alt = `${head} Each skater's 5v5 on-ice expected-goal difference over the stretch against his own usual range; the furthest above and below also game by game. Fixed scales: stretch totals from −5 to +5 xG, single games from −1.5 to +1.5; an arrow marks a value past the edge. ${calls.filter(Boolean).join(" ")}`;
  return { kind: `form-${d.team}-${d.through}`, title: `${d.team} form`, due: false, why: "On demand", svg: svg(W, H, body), size: [W, H], format: "portrait", parts, caption: fullCaption(parts), alt };
}
