// "Team game" post: one game from one team's side, made on demand on the /posts page (any team, any game this
// season). Plain TypeScript: the data comes in as arrays from the published files, the card comes out as SVG.

import type { GameRow } from "../../data.ts";
import { DESERVED_GAP, VERDICT_WORDS, gameVerdict, isUpset, type EloGame, type RecordVsPlay, type SimSnapshot } from "../overview.ts";
import type { EloTeam, TeamXgGame } from "../teams.ts";
import { fullCaption, type Post } from "./cards.ts";
import type { CaptionParts, Format } from "./platforms.ts";
import type { Breakdown, SkaterLine } from "./breakdown.ts";
import { BODY, C, HEAD, band, coded, day, footer, header, para, pct, runs, signed, svg, text, width, fit } from "./svg.ts";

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
  /** Dates of the two snapshots when they aren't the ones right around this game (another game falls in between). */
  playoffsDates: { before: string; after: string } | null;
}

/** Snapshots are nightly but some nights are missing: true when no other game of the team falls between them. */
function snapsTight(games: EloGame[], team: string, g: EloGame, before: string, after: string) {
  return !games.some((x) => x.game_id !== g.game_id && (x.Away === team || x.Home === team) && x["Away Score"] != null
    && ((x.Date > before && x.Date <= g.Date) || (x.Date >= g.Date && x.Date <= after)));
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
    playoffsDates: after && before && !(snapsTight(o.games, t.Team, g, before.Date, after.Date)) ? { before: before.Date, after: after.Date } : null,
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

/** "Earned it" / "EDM stole one" / "Coin flip", plus " · upset" — the Games page verdict, from the winner's side. */
function verdictTag(d: TeamGame): string {
  if (!d.verdict) return "";
  const winner = d.won ? d.team : d.opp;
  const upset = isUpset(d.won ? d.chance : 1 - d.chance) ? " · upset" : "";
  const word = d.verdict === "coin flip" ? "Coin flip" : d.won ? VERDICT_WORDS[d.verdict] : `${winner} ${d.verdict === "earned" ? "earned it" : "stole one"}`;
  return word + upset;
}

const extraWord = (e: string) => (e === "OT" ? " in overtime" : e === "SO" ? " in a shootout" : "");

export function teamGameCard(d: TeamGame, level: number, notable?: Breakdown | null, format: Format = "landscape"): Post {
  const tall = format === "portrait";
  const W = tall ? 1080 : 1200, H = tall ? 1350 : 675, pad = tall ? 56 : 48;
  const full = W - 2 * pad;
  const headline = `${d.team} ${d.won ? "beat" : "lost to"} ${d.opp} ${d.gf}–${d.ga}${extraWord(d.extra)}.`;
  const sub = [shotsLine(d), `${d.team} had a ${pct(d.chance)} chance before the game`].filter(Boolean).join(". ") + ".";
  // size set: landscape is the original two-column card; portrait stacks the same blocks with bigger type
  const F = tall
    ? { title: 26, label: 26, barH: 28, barGap: 44, val: 26, small: 20, lab: 15, value: 22, pillW: 66, pillH: 22, pill: 12, name: 22, nameW: 210, rowGap: 46, rowVal: 22 }
    : { title: 20, label: 20, barH: 20, barGap: 32, val: 20, small: 17, lab: 14, value: 20, pillW: 58, pillH: 20, pill: 11, name: 18, nameW: 150, rowGap: 34, rowVal: 18 };

  const outside = notable ? [...notable.forwards, ...notable.defence].filter((l) => l.call === "above" || l.call === "below") : [];
  const show = [...outside.filter((l) => l.call === "above").sort((a, b) => b.net - a.net),
    ...outside.filter((l) => l.call === "below").sort((a, b) => a.net - b.net)].slice(0, 6);

  let intro: string, y: number;
  let gap = 0;                                          // portrait: spare height shared out between the blocks
  if (tall) {
    const h = para(pad, 166, headline, { size: 54, lh: 62, family: HEAD, weight: 700, max: full, lines: 2 });
    const sb = para(pad, h.end + 48, sub, { size: 23, max: full, fill: C.text2, lines: 3 });
    intro = h.svg + sb.svg;
    y = sb.end + 76;
    const notableH = 44 + (show.length ? (show.length - 1) * F.rowGap + 42 : 30);
    const needed = y + 130 + 58 + (d.goalie ? 164 : 40) + notableH + 50 + 124;
    gap = Math.max(0, Math.min(56, (H - pad - 80 - needed) / 4));
    y += gap;
  } else {
    intro = text(pad, 140, headline, { size: 44, family: HEAD, weight: 700, max: full })
      + text(pad, 174, sub, { size: 19, fill: C.text2, max: full });
    y = 232;
  }

  // expected goals bars
  const maxX = Math.max(d.xgf ?? 0, d.xga ?? 0, 0.1);
  // Colour the bars only when one side won the chance battle by the "earned it / stole one" margin; a coin flip stays grey.
  const edge = d.xgf != null && d.xga != null ? Math.round(d.xgf * 10) / 10 - Math.round(d.xga * 10) / 10 : 0;
  const usCol = edge >= DESERVED_GAP - 1e-9 ? C.blue : edge <= -DESERVED_GAP + 1e-9 ? C.red : C.greyMark;
  const themCol = edge >= DESERVED_GAP - 1e-9 ? C.zone : edge <= -DESERVED_GAP + 1e-9 ? C.mid : C.zone;
  const bx = pad + (tall ? 84 : 70), bw = tall ? full - 84 - 80 : 380;
  const bar = (by: number, label: string, v: number | null, strong: boolean) =>
    coded(pad, by + F.barH * 0.85, label, { size: F.label, weight: strong ? 700 : 500, fill: strong ? C.ink : C.grey })
    + `<rect x="${bx}" y="${by}" width="${bw}" height="${F.barH}" rx="5" fill="${C.line}"/>`
    + (v != null ? `<rect x="${bx}" y="${by}" width="${Math.max(3, (v / maxX) * bw)}" height="${F.barH}" rx="5" fill="${strong ? usCol : themCol}"/>` : "")
    + text(bx + bw + 16, by + F.barH * 0.85, v == null ? "–" : v.toFixed(1), { size: F.val, family: HEAD, weight: 600 });
  const xgTop = y;
  // the Games page verdict, from the winner's side, plus "upset" when the winner was under 50% before the game
  const tag = verdictTag(d).toUpperCase();
  const tagW = tag ? width(tag, F.pill + 1, BODY, 700) * 1.1 + 24 : 0, tagH = F.pillH + 2;
  const tagX = pad + width("Expected goals", F.title, HEAD, 600) * 1.06 + 14;
  let left = text(pad, y, "Expected goals", { size: F.title, family: HEAD, weight: 600 })
    + (tag ? `<rect x="${tagX}" y="${y - F.title * 0.72 - (tagH - F.title * 0.72) / 2}" width="${tagW}" height="${tagH}" rx="${tagH / 2}" fill="${C.white}" stroke="${C.mid}"/>`
      + text(tagX + tagW / 2, y - F.title * 0.36 + (F.pill + 1) * 0.36, tag, { size: F.pill + 1, weight: 700, fill: C.ink, anchor: "middle" }) : "")
    + bar(y + 18, d.team, d.xgf, true) + bar(y + 18 + F.barGap, d.opp, d.xga, false);
  y += 18 + F.barGap + F.barH + (tall ? 40 : 34);
  left += text(pad, y, `At 5-on-5: ${d.team} ${(d.xgf5 ?? 0).toFixed(1)}, ${d.opp} ${(d.xga5 ?? 0).toFixed(1)}.`, { size: F.small, fill: C.text2 });

  // goals and the goalie
  const textW = tall ? full : 540;
  const line = (x: number, ly: number, label: string, value: string) =>
    text(x, ly, label, { size: F.lab, weight: 600, fill: C.grey }) + text(x, ly + F.value + 5, value || "–", { size: F.value, max: textW });
  const goals = d.scorers.length ? [...new Set(d.scorers)].map((n) => `${n}${d.scorers.filter((x) => x === n).length > 1 ? ` (${d.scorers.filter((x) => x === n).length})` : ""}`).join(", ") : "None";
  y += (tall ? 58 : 44) + gap;
  left += line(pad, y, "GOALS", goals);
  y += tall ? 64 : 56;
  if (d.goalie) left += line(pad, y, "IN NET", `${d.goalie.name}: ${d.goalie.ga} on ${d.goalie.xga.toFixed(1)} xG (${signed(d.goalie.gsax)} saved above expected)`);

  // notable players — outside their own usual 5v5 range this game (as in the player breakdown).
  // Landscape: a right-hand column beside the bars. Portrait: a full-width block below the goalie.
  const rx = tall ? pad : 640, rw = tall ? full : W - pad - rx;
  const ry = tall ? y + (d.goalie ? 100 : 40) + gap : xgTop;
  const ext = Math.max(0.8, ...show.flatMap((l) => [Math.abs(l.net), Math.abs(l.lo ?? 0), Math.abs(l.hi ?? 0)])) * 1.08;
  const lead = F.pillW + 8 + F.nameW + 8;
  const mbx = rx + lead, mbw = rw - lead - (tall ? 90 : 76), mcx = mbx + mbw / 2;
  const MX = (v: number) => mcx + (v / ext) * (mbw / 2);
  const r0 = ry + (tall ? 44 : 36);
  const row = (l: SkaterLine, i: number) => {
    const cy = r0 + i * F.rowGap, col = l.call === "above" ? C.blue : C.red;
    const bh = tall ? 22 : 18;
    return `<rect x="${rx}" y="${cy - F.pillH / 2}" width="${F.pillW}" height="${F.pillH}" rx="${F.pillH / 2}" fill="${col}"/>`
      + text(rx + F.pillW / 2, cy + F.pill * 0.37, l.call === "above" ? "ABOVE" : "BELOW", { size: F.pill, weight: 700, fill: C.white, anchor: "middle" })
      + text(rx + F.pillW + 8, cy + F.name * 0.34, `${l.name.split(" ")[0][0]}. ${l.name.split(" ").slice(1).join(" ")}`, { size: F.name, family: HEAD, weight: 700, max: F.nameW })
      + (l.lo != null ? `<rect x="${MX(l.lo)}" y="${cy - bh / 2}" width="${Math.max(2, MX(l.hi!) - MX(l.lo))}" height="${bh}" rx="4" fill="${C.zone}" opacity="0.55"/>` : "")
      + `<line x1="${mcx}" x2="${mcx}" y1="${cy - bh / 2 - 2}" y2="${cy + bh / 2 + 2}" stroke="${C.mid}"/>`
      + `<rect x="${Math.min(mcx, MX(l.net))}" y="${cy - bh / 4 - 1}" width="${Math.max(2, Math.abs(MX(l.net) - mcx))}" height="${bh / 2 + 2}" rx="3" fill="${col}"/>`
      + (l.typical != null ? `<line x1="${MX(l.typical)}" x2="${MX(l.typical)}" y1="${cy - bh / 2 - 1}" y2="${cy + bh / 2 + 1}" stroke="${C.ink}" stroke-width="2"/>` : "")
      + text(rx + rw, cy + F.rowVal * 0.34, signed(l.net, 2), { size: F.rowVal, family: HEAD, weight: 700, fill: col, anchor: "end" });
  };
  const help = `5v5 on-ice xG for − against vs his usual range (${level}%); tick = his typical night.`;
  const right = text(rx, ry, `Notable for ${d.team}`, { size: F.title, family: HEAD, weight: 600 })
    + (show.length
      ? show.map(row).join("") + text(rx, r0 + (show.length - 1) * F.rowGap + (tall ? 42 : 38), help, { size: tall ? 16 : 13, fill: C.grey, max: rw })
      : text(rx, r0 - 2, notable ? "Nobody was outside his usual 5v5 range:" : "Player ranges unavailable.", { size: tall ? 22 : 19, fill: C.text2, max: rw })
        + (notable ? text(rx, r0 + (tall ? 30 : 24), "an ordinary night for everyone, whatever the score said.", { size: tall ? 22 : 19, fill: C.text2, max: rw }) : ""));
  const rightEnd = show.length ? r0 + (show.length - 1) * F.rowGap + 42 : r0 + 30;

  // the season
  let season = "";
  if (d.play && d.play.xg.share != null) {
    const v = d.play.verdict, col = v === "good" ? C.blue : v === "bad" ? C.red : C.grey;
    const words = v === "good" ? "clearly above even" : v === "bad" ? "clearly below even" : "can't tell from even yet";
    const move = d.playoffs != null && d.playoffsBefore != null ? Math.round(d.playoffs * 100) - Math.round(d.playoffsBefore * 100) : null;   // from the shown (rounded) figures
    const odd = (p: number) => (p > 0 && p < 0.005 ? "<1%" : p > 0.995 && p < 1 ? ">99%" : pct(p));
    // When the nightly snapshots either side of this game are missing, the nearest ones span other games too: say their dates.
    const pd = d.playoffsDates;
    const oddsText = d.playoffs == null ? "" : pd
      ? `Playoff chance ${odd(d.playoffs)} on ${day(pd.after)}` + (move == null ? "" : ` (${move === 0 ? "unchanged" : `${move > 0 ? "up" : "down"} ${Math.abs(move)}`} from ${odd(d.playoffsBefore!)} on ${day(pd.before)})`)
      : `Playoff chance after the game ${odd(d.playoffs)}`
        + (move == null ? "" : move === 0 ? " (unchanged)" : ` (${move > 0 ? "up" : "down"} ${Math.abs(move)} from ${odd(d.playoffsBefore!)})`);
    if (tall) {
      const sy = rightEnd + 50 + gap;
      season = `<rect x="${pad}" y="${sy}" width="${full}" height="124" rx="8" fill="${C.white}" stroke="${C.line}"/>`
        + text(pad + 24, sy + 32, "SEASON", { size: 15, weight: 600, fill: C.grey })
        + runs(pad + 24, sy + 66, [
          { s: `${d.record}  ·  5v5 xG share ` }, { s: pct(d.play.xg.share, 1), weight: 700, fill: col },
          { s: ` (${words} at ${level}%)`, fill: C.text2 },
        ], 22)
        + (oddsText ? text(pad + 24, sy + 100, oddsText + ".", { size: 22, fill: C.text2, max: full - 48 }) : "");
    } else {
      season = `<rect x="${pad}" y="500" width="${full}" height="66" rx="8" fill="${C.white}" stroke="${C.line}"/>`
        + text(pad + 20, 527, "SEASON", { size: 14, weight: 600, fill: C.grey })
        + runs(pad + 20, 553, [
          { s: `${d.record}  ·  5v5 xG share ` }, { s: pct(d.play.xg.share, 1), weight: 700, fill: col },
          { s: ` (${words} at ${level}%)${oddsText ? ` · ${oddsText[0].toLowerCase()}${oddsText.slice(1)}` : ""}`, fill: C.text2 },
        ], fit(`${d.record}  ·  5v5 xG share ${pct(d.play.xg.share, 1)} (${words} at ${level}%) · ${oddsText}`, full - 40, 19));
    }
  }
  const body = header(W, pad, `${d.team} ${d.home ? "vs" : "at"} ${d.opp} · ${day(d.date)}`)
    + band(pad, pad + 40, full, d.team)
    + intro + left + right + season
    + footer(W, H, pad, `Coloured only when it's clear: xG bars when one side won the chances by ${DESERVED_GAP}+, players outside their usual range, the season share outside even. Not affiliated with the NHL.`, tall);

  const lastName = (l: SkaterLine) => l.name.split(" ").slice(1).join(" ");
  const parts: CaptionParts = {
    lines: [
      headline,
      shotsLine(d) ? `${shotsLine(d)}.${/upset/.test(verdictTag(d)) ? ` An upset: ${d.won ? d.team : d.opp} had a ${pct(d.won ? d.chance : 1 - d.chance)} chance before the game.` : ""}` : "",
      show.some((l) => l.call === "above") ? `Above their usual: ${show.filter((l) => l.call === "above").map((l) => `${lastName(l)} ${signed(l.net, 2)}`).join(", ")}.` : "",
      show.some((l) => l.call === "below") ? `Below their usual: ${show.filter((l) => l.call === "below").map((l) => `${lastName(l)} ${signed(l.net, 2)}`).join(", ")}.` : "",
      d.goalie ? `${d.goalie.name}: ${d.goalie.ga} goals on ${d.goalie.xga.toFixed(1)} expected (${signed(d.goalie.gsax)}).` : "",
      d.scorers.length ? `Goals: ${goals}.` : "",
      d.play && d.play.xg.share != null ? `Season: ${d.record}, 5v5 xG share ${pct(d.play.xg.share, 1)}.` : "",
    ],
    must: 1, link: `${SITE}/game/${d.id}`,
  };
  const alt = `${headline} Expected-goals bars for both teams, ${d.team}'s goal scorers and goalie, the players whose night was above or below their usual range, and the season so far.`;
  return { kind: `team-game-${d.team}-${d.id}`, title: `${d.team} game`, due: false, why: "On demand", svg: svg(W, H, body), size: [W, H], format, parts, caption: fullCaption(parts), alt };
}
