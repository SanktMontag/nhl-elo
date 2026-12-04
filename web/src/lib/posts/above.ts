// "Above their usual" post: the skaters from one night who finished furthest above their own normal. Not a best-player
// list. It uses breakdown() (the same range as the game pages), so a pick is a player the site tags ABOVE who was also
// at least MIN_NET up in 5v5 on-ice expected goals (without that, "broke even for once" would qualify).
// Built every day for /posts but never scheduled: we are watching it before deciding whether to post it.

import type { GameRow, RatingRow } from "../../data.ts";
import { breakdown, type GoalieLine, type SkaterLine } from "./breakdown.ts";
import { fullCaption, type Post } from "./cards.ts";
import type { CaptionParts } from "./platforms.ts";
import { C, chipWidth, coded, day, footer, HEAD, header, signed, svg, text } from "./svg.ts";
import type { NightGame } from "../overview.ts";

const SITE = "greyareahockey.com";
export const MIN_NET = 0.5;
const MAX_PICKS = 3;

type Side = { team: string; opp: string; home: boolean };
export type Pick = SkaterLine & Side & { a: number; score: number };
export type NightGoalie = GoalieLine & Side;

export function aboveUsual(date: string, games: NightGame[], rowsByTeam: Map<string, GameRow[]>, ratings: RatingRow[], z: number, level: number) {
  const picks: Pick[] = [], goalies: NightGoalie[] = [];
  let rated = 0, above = 0;
  for (const g of games) {
    for (const [team, opp, home] of [[g.away, g.home, false], [g.home, g.away, true]] as const) {
      // nothing after the night in question, so an earlier date builds as it would have that morning
      const rows = (rowsByTeam.get(team) ?? []).filter((r) => String(r.date) <= date);
      if (!rows.some((r) => r.game_id === g.id)) continue;
      const b = breakdown({ gameId: g.id, team, opp, home, date, gf: 0, ga: 0, extra: "", rows, ratings, z, level });
      for (const l of [...b.forwards, ...b.defence]) {
        if (l.call === "few games") continue;
        rated++;
        if (l.call !== "above") continue;
        above++;
        if (l.net < MIN_NET) continue;
        const a = rows.find((r) => r.game_id === g.id && r.player_id === l.id)?.a ?? 0;
        picks.push({ ...l, a, team, opp, home, score: (l.net - l.typical!) / (l.hi! - l.typical!) });
      }
      goalies.push(...b.goalies.map((q) => ({ ...q, team, opp, home })));
    }
  }
  const luck = (q: GoalieLine) => q.gsax / Math.sqrt(Math.max(q.xga, 0.5));
  return {
    picks: picks.sort((x, y) => y.score - x.score).slice(0, MAX_PICKS),
    goalie: goalies.sort((x, y) => luck(y) - luck(x))[0] ?? null,
    rated, above,
  };
}

export function aboveCard(date: string, games: NightGame[], rowsByTeam: Map<string, GameRow[]>, ratings: RatingRow[], z: number, level: number): Post | null {
  const n = aboveUsual(date, games, rowsByTeam, ratings, z, level);
  if (!n.rated) return null;
  const W = 1080, H = 1350, pad = 56, inner = W - 2 * pad;
  const byLuck = Math.round(n.rated * (1 - level / 100) / 2);
  const context = `${n.above} of ${n.rated} rated skaters landed above their usual range. Luck alone would put about ${byLuck} there.`;
  let s = header(W, pad, `Last night · ${day(date)}`)
    + text(pad, 168, "Above their usual", { size: 62, family: HEAD, weight: 700 })
    + text(pad, 212, "Not the best players of the night: the ones furthest above their own normal.", { size: 24, fill: C.text2, max: inner })
    + text(pad, 246, context, { size: 21, fill: C.grey, max: inner });

  const top = 274, bottom = 1068, gap = 14;
  const count = n.picks.length;
  // one or two picks: taller panels, so a short night doesn't leave the card half empty
  const h = count ? Math.min(360, (bottom - top - gap * (count - 1)) / count) : 0;
  const ext = Math.max(0.8, ...n.picks.flatMap((l) => [Math.abs(l.net), Math.abs(l.lo!), Math.abs(l.hi!)])) * 1.1;
  const bx = pad + 32, bw = inner - 64, X = (v: number) => bx + bw / 2 + (v / ext) * (bw / 2);
  n.picks.forEach((l, i) => {
    const y = top + i * (h + gap), lift = (h - (bottom - top - 2 * gap) / 3) / 2;
    const by = y + 148 + lift, barH = 52;
    s += `<rect x="${pad}" y="${y}" width="${inner}" height="${h}" rx="12" fill="${C.white}" stroke="${C.line}"/>`
      + text(bx, y + 56 + lift / 2, l.name, { size: 46, family: HEAD, weight: 700, max: 640 })
      + coded(bx, y + 102 + lift / 2, l.team, { size: 28, home: l.home })
      + text(bx + chipWidth(28) + 14, y + 102 + lift / 2, `${l.home ? "vs" : "at"} ${l.opp} · ${l.pos === "D" ? "D" : "F"} · ${l.g} G, ${l.a} A`, { size: 24, fill: C.grey })
      + text(W - pad - 32, y + 70 + lift / 2, signed(l.net, 2), { size: 60, family: HEAD, weight: 700, fill: C.blue, anchor: "end" })
      + text(W - pad - 32, y + 102 + lift / 2, `usual ${signed(l.typical!, 2)}`, { size: 22, fill: C.grey, anchor: "end" })
      + `<rect x="${X(l.lo!)}" y="${by}" width="${X(l.hi!) - X(l.lo!)}" height="${barH}" rx="8" fill="${C.zone}" opacity="0.55"/>`
      + `<line x1="${X(0)}" x2="${X(0)}" y1="${by - 6}" y2="${by + barH + 6}" stroke="${C.mid}" stroke-width="2"/>`
      + `<rect x="${X(0)}" y="${by + 13}" width="${X(l.net) - X(0)}" height="26" rx="5" fill="${C.blue}"/>`
      + `<line x1="${X(l.typical!)}" x2="${X(l.typical!)}" y1="${by - 3}" y2="${by + barH + 3}" stroke="${C.ink}" stroke-width="4"/>`
      + text(X(0), by + barH + 28, "0", { size: 18, fill: C.grey, anchor: "middle" });
  });
  if (!count) s += `<rect x="${pad}" y="${top}" width="${inner}" height="260" rx="12" fill="${C.white}" stroke="${C.line}"/>`
    + text(W / 2, top + 122, "A quiet night.", { size: 44, family: HEAD, weight: 700, anchor: "middle" })
    + text(W / 2, top + 168, `No skater was above his range and at least ${signed(MIN_NET, 2)}.`, { size: 23, fill: C.text2, anchor: "middle", max: inner - 40 });

  // key: what the three marks in a bar mean
  const ky = 1106;
  if (count) s += `<rect x="${pad}" y="${ky - 17}" width="44" height="20" rx="5" fill="${C.zone}" opacity="0.55"/>`
    + text(pad + 54, ky, `his usual range (${level}%)`, { size: 20, fill: C.text2 })
    + `<line x1="${pad + 370}" x2="${pad + 370}" y1="${ky - 20}" y2="${ky + 6}" stroke="${C.ink}" stroke-width="4"/>`
    + text(pad + 384, ky, "his typical night", { size: 20, fill: C.text2 })
    + `<rect x="${pad + 620}" y="${ky - 14}" width="44" height="14" rx="3" fill="${C.blue}"/>`
    + text(pad + 674, ky, "last night", { size: 20, fill: C.text2 });

  const q = n.goalie;
  if (q) s += `<line x1="${pad}" x2="${W - pad}" y1="1134" y2="1134" stroke="${C.line}"/>`
    + text(pad, 1164, "BEST NIGHT IN NET", { size: 16, weight: 600, fill: C.grey })
    + coded(pad, 1206, q.team, { size: 28, home: q.home })
    + text(pad + chipWidth(28) + 14, 1206, q.name, { size: 34, family: HEAD, weight: 700, max: 420 })
    + text(W - pad, 1192, `${signed(q.gsax, 1)} goals saved above expected`, { size: 24, weight: 600, fill: q.call === "above" ? C.blue : C.ink, anchor: "end" })
    + text(W - pad, 1220, q.call === "above" ? "beyond luck’s usual range" : "within luck’s usual range", { size: 19, fill: C.grey, anchor: "end" });

  s += footer(W, H, pad, "5-on-5 expected goals for minus against while on the ice, linemates included. One night is mostly noise; most won’t repeat. Not affiliated with the NHL.", true);

  const names = n.picks.map((l) => `${l.name} (${l.team}) ${signed(l.net, 2)}, usually ${signed(l.typical!, 2)}`);
  const parts: CaptionParts = { must: 2, link: `${SITE}/games`, team: n.picks[0]?.team, lines: [
    `Above their usual, ${day(date, true)}.`,
    names.length ? `${names.join("; ")}.` : "A quiet night: nobody cleared the bar.",
    "5v5 on-ice expected goals against each player’s own normal. Most won’t repeat.",
  ] };
  const alt = `${count ? `Bars for ${names.join("; ")}: each player's 5-on-5 on-ice expected-goal difference against his usual range.` : "No skater cleared the bar."}${q ? ` Best night in net: ${q.name} (${q.team}), ${signed(q.gsax, 1)} goals saved above expected.` : ""}`;
  return { kind: "above", title: "Above their usual", due: false, why: "Watching: not scheduled", svg: svg(W, H, s), size: [W, H], format: "portrait", parts, caption: fullCaption(parts), alt };
}
