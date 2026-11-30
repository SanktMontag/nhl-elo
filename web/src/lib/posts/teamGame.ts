// "Team game" post: one game from one team's side, made on demand on the /posts page (any team, any game this
// season). Plain TypeScript: the data comes in as arrays from the published files, the card comes out as SVG.

import type { GameRow } from "../../data.ts";
import { DESERVED_GAP, gameVerdict, type EloGame, type RecordVsPlay, type SimSnapshot } from "../overview.ts";
import type { EloTeam, TeamXgGame } from "../teams.ts";
import type { Post } from "./cards.ts";
import type { Breakdown, SkaterLine } from "./breakdown.ts";
import { C, HEAD, day, footer, header, pct, runs, signed, svg, text } from "./svg.ts";

const SITE = "greyareahockey.com";
const last = (name: string) => name.split(" ").slice(1).join(" ") || name;

export interface TeamGame {
  id: number; date: string; team: string; teamName: string; opp: string; home: boolean;
  gf: number; ga: number; extra: "" | "OT" | "SO"; won: boolean; chance: number;
  xgf: number | null; xga: number | null; xgf5: number | null; xga5: number | null;
  verdict: "earned" | "stole" | "coin flip" | null;    // from the winner's side, as on the Games page
  scorers: string[]; chances: { name: string; ixg: number }[]; onIce: { name: string; net: number }[];
  goalie: { name: string; ga: number; xga: number; gsax: number } | null;
  record: string; play: RecordVsPlay | null; playoffs: number | null; playoffsBefore: number | null; playoffsSince: string | null;
}

/** The team's games this season, latest first (for the picker). */
export function teamGames(games: EloGame[], teamName: string) {
  return games.filter((g) => (g.Away === teamName || g.Home === teamName) && g["Away Score"] != null)
    .sort((a, b) => b.Date.localeCompare(a.Date) || b.game_id - a.game_id);
}

export function teamGame(o: {
  gameId: number; code: string; teams: EloTeam[]; games: EloGame[]; xg: TeamXgGame[]; rows: GameRow[];
  play: RecordVsPlay[]; history: SimSnapshot[];
}): TeamGame | null {
  const t = o.teams.find((x) => x.Abbrev === o.code);
  const g = o.games.find((x) => x.game_id === o.gameId);
  if (!t || !g) return null;
  const codeOf = new Map(o.teams.map((x) => [x.Team, x.Abbrev]));
  const home = g.Home === t.Team;
  const opp = codeOf.get(home ? g.Away : g.Home) ?? (home ? g.Away : g.Home);
  const gf = home ? g["Home Score"] : g["Away Score"], ga = home ? g["Away Score"] : g["Home Score"];
  const won = gf > ga;
  const mine = o.xg.find((r) => r.game_id === g.game_id && r.team === o.code);
  const xgf = mine?.xgf ?? null, xga = mine?.xga ?? null;
  const verdict = xgf != null && xga != null ? gameVerdict(won ? xgf : xga, won ? xga : xgf) : null;
  const rows = o.rows.filter((r) => r.game_id === g.game_id && r.team === o.code);
  const skaters = rows.filter((r) => r.pos !== "G");
  const scorers = skaters.filter((r) => (r.g ?? 0) > 0).flatMap((r) => Array(r.g ?? 0).fill(last(r.name)) as string[]);
  const chances = skaters.filter((r) => (r.ixg ?? 0) > 0).sort((a, b) => (b.ixg ?? 0) - (a.ixg ?? 0)).slice(0, 3)
    .map((r) => ({ name: last(r.name), ixg: r.ixg ?? 0 }));
  const onIce = skaters.filter((r) => (r.toi_5v5 ?? 0) >= 5 && r.oi_xgf_5v5 != null)
    .map((r) => ({ name: last(r.name), net: (r.oi_xgf_5v5 ?? 0) - (r.oi_xga_5v5 ?? 0) }))
    .sort((a, b) => b.net - a.net).slice(0, 2);
  const gk = rows.filter((r) => r.pos === "G" && (r.toi ?? 0) > 0).sort((a, b) => (b.toi ?? 0) - (a.toi ?? 0))[0];
  // playoff odds just after this game (first snapshot through its date) and just before it (last snapshot before)
  const snaps = o.history.filter((h) => h.Abbrev === o.code).sort((a, b) => a.Date.localeCompare(b.Date));
  const after = snaps.find((h) => h.Date >= g.Date) ?? null;
  const before = [...snaps].reverse().find((h) => h.Date < g.Date) ?? null;
  return {
    id: g.game_id, date: g.Date, team: o.code, teamName: t.Team, opp, home, gf, ga,
    extra: g.Outcome === "OT" ? "OT" : g.Outcome === "SO" ? "SO" : "", won,
    chance: home ? g["Home Win %"] / 100 : 1 - g["Home Win %"] / 100,
    xgf, xga, xgf5: mine?.xgf_5v5 ?? null, xga5: mine?.xga_5v5 ?? null, verdict,
    scorers, chances, onIce,
    goalie: gk ? { name: last(gk.name), ga: gk.ga ?? 0, xga: gk.xga_faced ?? 0, gsax: gk.gsax ?? 0 } : null,
    record: `${t.W}–${t.L}–${t.OTL}`, play: o.play.find((p) => p.code === o.code) ?? null,
    playoffs: after?.Playoffs ?? null, playoffsBefore: before?.Playoffs ?? null, playoffsSince: before?.Date ?? null,
  };
}

/** The verdict from the team's side, in a sentence. */
function shotsLine(d: TeamGame): string {
  const f = (d.xgf ?? 0).toFixed(1), a = (d.xga ?? 0).toFixed(1);
  if (d.xgf == null || d.xga == null || !d.verdict) return "";
  if (d.verdict === "coin flip") return `A coin flip on expected goals, ${f}–${a}`;
  if (d.won) return d.verdict === "earned" ? `Earned it: ahead ${f}–${a} on expected goals` : `Stole one: behind ${f}–${a} on expected goals`;
  return d.verdict === "earned" ? `Outchanced ${f}–${a} on expected goals` : `Outchanced ${d.opp} ${f}–${a} and still lost`;
}

const extraWord = (e: string) => (e === "OT" ? " in overtime" : e === "SO" ? " in a shootout" : "");

export function teamGameCard(d: TeamGame, level: number, notable?: Breakdown | null): Post {
  const W = 1200, H = 675, pad = 48;
  const headline = `${d.team} ${d.won ? "beat" : "lost to"} ${d.opp} ${d.gf}–${d.ga}${extraWord(d.extra)}.`;
  const sub = [shotsLine(d), `${d.team} had a ${pct(d.chance)} chance before the game`].filter(Boolean).join(". ") + ".";

  // left: expected goals bars
  const maxX = Math.max(d.xgf ?? 0, d.xga ?? 0, 0.1);
  // Colour the bars only when one side won the chance battle by the "earned it / stole one" margin; a coin flip stays grey.
  const edge = d.xgf != null && d.xga != null ? Math.round(d.xgf * 10) / 10 - Math.round(d.xga * 10) / 10 : 0;
  const usCol = edge >= DESERVED_GAP - 1e-9 ? C.blue : edge <= -DESERVED_GAP + 1e-9 ? C.red : C.greyMark;
  const themCol = edge >= DESERVED_GAP - 1e-9 ? C.zone : edge <= -DESERVED_GAP + 1e-9 ? C.mid : C.zone;
  const bx = pad + 70, bw = 380;
  const bar = (y: number, label: string, v: number | null, strong: boolean) =>
    text(pad, y + 17, label, { size: 20, family: HEAD, weight: strong ? 700 : 500, fill: strong ? C.ink : C.grey })
    + `<rect x="${bx}" y="${y}" width="${bw}" height="20" rx="5" fill="${C.line}"/>`
    + (v != null ? `<rect x="${bx}" y="${y}" width="${Math.max(3, (v / maxX) * bw)}" height="20" rx="5" fill="${strong ? usCol : themCol}"/>` : "")
    + text(bx + bw + 16, y + 17, v == null ? "–" : v.toFixed(1), { size: 20, family: HEAD, weight: 600 });
  const left = text(pad, 232, "Expected goals", { size: 20, family: HEAD, weight: 600 })
    + bar(250, d.team, d.xgf, true) + bar(282, d.opp, d.xga, false)
    + text(pad, 336, `At 5-on-5: ${d.team} ${(d.xgf5 ?? 0).toFixed(1)}, ${d.opp} ${(d.xga5 ?? 0).toFixed(1)}.`, { size: 17, fill: C.text2 });

  // left, below the bars: goals and the goalie
  const line = (x: number, y: number, label: string, value: string, max: number) =>
    text(x, y, label, { size: 14, weight: 600, fill: C.grey }) + text(x, y + 25, value || "–", { size: 20, max });
  const goals = d.scorers.length ? [...new Set(d.scorers)].map((n) => `${n}${d.scorers.filter((x) => x === n).length > 1 ? ` (${d.scorers.filter((x) => x === n).length})` : ""}`).join(", ") : "None";
  const leftMore = line(pad, 380, "GOALS", goals, 540)
    + (d.goalie ? line(pad, 436, "IN NET", `${d.goalie.name}: ${d.goalie.ga} on ${d.goalie.xga.toFixed(1)} xG (${signed(d.goalie.gsax)} saved above expected)`, 540) : "");

  // right: notable players — outside their own usual 5v5 range this game (as in the player breakdown)
  const rx = 640, rw = W - pad - rx;
  const outside = notable ? [...notable.forwards, ...notable.defence].filter((l) => l.call === "above" || l.call === "below") : [];
  const show = [...outside.filter((l) => l.call === "above").sort((a, b) => b.net - a.net),
    ...outside.filter((l) => l.call === "below").sort((a, b) => a.net - b.net)].slice(0, 6);
  const ext = Math.max(0.8, ...show.flatMap((l) => [Math.abs(l.net), Math.abs(l.lo ?? 0), Math.abs(l.hi ?? 0)])) * 1.08;
  const mbx = rx + 58 + 8 + 150 + 8, mbw = rw - (58 + 8 + 150 + 8) - 76, mcx = mbx + mbw / 2;
  const MX = (v: number) => mcx + (v / ext) * (mbw / 2);
  const row = (l: SkaterLine, i: number) => {
    const cy = 268 + i * 34, col = l.call === "above" ? C.blue : C.red;
    return `<rect x="${rx}" y="${cy - 10}" width="58" height="20" rx="10" fill="${col}"/>`
      + text(rx + 29, cy + 4, l.call === "above" ? "ABOVE" : "BELOW", { size: 11, weight: 700, fill: C.white, anchor: "middle" })
      + text(rx + 66, cy + 6, `${l.name.split(" ")[0][0]}. ${l.name.split(" ").slice(1).join(" ")}`, { size: 18, family: HEAD, weight: 700, max: 150 })
      + (l.lo != null ? `<rect x="${MX(l.lo)}" y="${cy - 9}" width="${Math.max(2, MX(l.hi!) - MX(l.lo))}" height="18" rx="4" fill="${C.zone}" opacity="0.55"/>` : "")
      + `<line x1="${mcx}" x2="${mcx}" y1="${cy - 11}" y2="${cy + 11}" stroke="${C.mid}"/>`
      + `<rect x="${Math.min(mcx, MX(l.net))}" y="${cy - 5}" width="${Math.max(2, Math.abs(MX(l.net) - mcx))}" height="10" rx="3" fill="${col}"/>`
      + (l.typical != null ? `<line x1="${MX(l.typical)}" x2="${MX(l.typical)}" y1="${cy - 10}" y2="${cy + 10}" stroke="${C.ink}" stroke-width="2"/>` : "")
      + text(W - pad, cy + 6, signed(l.net, 2), { size: 18, family: HEAD, weight: 700, fill: col, anchor: "end" });
  };
  const right = text(rx, 232, `Notable for ${d.team}`, { size: 20, family: HEAD, weight: 600 })
    + (show.length
      ? show.map(row).join("") + text(rx, 268 + show.length * 34 + 4, `5v5 on-ice xG for − against vs his usual range (${level}%); tick = his typical night.`, { size: 13, fill: C.grey, max: rw })
      : text(rx, 266, notable ? "Nobody was outside his usual 5v5 range:" : "Player ranges unavailable.", { size: 19, fill: C.text2, max: rw })
        + (notable ? text(rx, 292, "an ordinary night for everyone, whatever the score said.", { size: 19, fill: C.text2, max: rw }) : ""));

  // bottom: the season
  let season = "";
  if (d.play && d.play.xg.share != null) {
    const v = d.play.verdict, col = v === "good" ? C.blue : v === "bad" ? C.red : C.grey;
    const words = v === "good" ? "clearly above even" : v === "bad" ? "clearly below even" : "can't tell from even yet";
    const move = d.playoffs != null && d.playoffsBefore != null ? Math.round((d.playoffs - d.playoffsBefore) * 100) : null;
    const odd = (p: number) => (p > 0 && p < 0.005 ? "<1%" : p > 0.995 && p < 1 ? ">99%" : pct(p));
    const odds = d.playoffs == null ? "" : ` · playoff chance after the game ${odd(d.playoffs)}`
      + (move == null ? "" : move === 0 ? " (unchanged)" : ` (${move > 0 ? "up" : "down"} ${Math.abs(move)} from ${odd(d.playoffsBefore!)})`);
    season = `<rect x="${pad}" y="500" width="${W - 2 * pad}" height="66" rx="8" fill="${C.white}" stroke="${C.line}"/>`
      + text(pad + 20, 527, "SEASON", { size: 14, weight: 600, fill: C.grey })
      + runs(pad + 20, 553, [
        { s: `${d.record}  ·  5v5 xG share ` }, { s: pct(d.play.xg.share, 1), weight: 700, fill: col },
        { s: ` (${words} at ${level}%)${odds}`, fill: C.text2 },
      ], 19);
  }
  const body = header(W, pad, `${d.team} ${d.home ? "vs" : "at"} ${d.opp} · ${day(d.date)}`)
    + text(pad, 140, headline, { size: 44, family: HEAD, weight: 700, max: W - 2 * pad })
    + text(pad, 174, sub, { size: 19, fill: C.text2, max: W - 2 * pad })
    + left + leftMore + right + season
    + footer(W, H, pad, `Coloured only when it's clear: xG bars when one side won the chances by ${DESERVED_GAP}+, players outside their usual range, the season share outside even. Not affiliated with the NHL.`);

  const caption = [
    `${headline}`,
    shotsLine(d) ? `${shotsLine(d)}.` : "",
    d.scorers.length ? `Goals: ${goals}.` : "",
    d.goalie ? `${d.goalie.name}: ${d.goalie.ga} goals on ${d.goalie.xga.toFixed(1)} expected (${signed(d.goalie.gsax)}).` : "",
    show.some((l) => l.call === "above") ? `Above their usual: ${show.filter((l) => l.call === "above").map((l) => `${l.name.split(" ").slice(1).join(" ")} ${signed(l.net, 2)}`).join(", ")}.` : "",
    show.some((l) => l.call === "below") ? `Below their usual: ${show.filter((l) => l.call === "below").map((l) => `${l.name.split(" ").slice(1).join(" ")} ${signed(l.net, 2)}`).join(", ")}.` : "",
    d.play && d.play.xg.share != null ? `Season: ${d.record}, 5v5 xG share ${pct(d.play.xg.share, 1)}.` : "",
    `${SITE}/game/${d.id}`,
  ].filter(Boolean).join("\n");
  const alt = `${headline} Expected-goals bars for both teams, ${d.team}'s goal scorers and goalie, the players whose night was above or below their usual range, and the season so far.`;
  return { kind: `team-game-${d.team}-${d.id}`, title: `${d.team} game`, due: false, why: "On demand", svg: svg(W, H, body), caption, alt, size: [W, H] };
}
