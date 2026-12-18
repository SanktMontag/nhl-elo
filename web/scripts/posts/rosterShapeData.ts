// Builds the "roster shape" cards for the two teams of one upcoming game: the preview's expected lineup, the lines and pairs
// from each team's last game sheet (or the team's own published lineup when it is for that game), and the league's shape.
// Shared by the one-off script (rosterShape.ts) and the daily build (build.ts, on trial).

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import Papa from "papaparse";
import { GAME_SECONDS, linesFromSheet, weightedFaceoffs, type GameSheet, type Lines } from "../../src/lib/posts/lines.ts";
import { rosterShapeCard, type LineTiers, type ShapeOut, type ShapePlayer } from "../../src/lib/posts/rosterShape.ts";
import { nickname } from "../../src/lib/posts/matter.ts";
import type { Post } from "../../src/lib/posts/cards.ts";
import type { PreviewTeam } from "../../src/lib/posts/preview.ts";
import type { GameRow, SkaterRow, RatingRow } from "../../src/data.ts";
import { buildPreview } from "./previewData.ts";

const here = new URL(".", import.meta.url).pathname;
const REPO_DATA = join(here, "../../../data");
const FACEOFF_GAMES = 8;   // recent games whose faceoffs decide a line's centre
const MIN_LEAGUE_MINUTES = 100;

/** The NHL's endpoints rate-limit bursts and answer with an HTML page: wait and try again. */
async function nhl<T>(url: string): Promise<T> {
  for (let k = 0; k < 6; k++) {
    try {
      await new Promise((r) => setTimeout(r, 300 + k * 2500));
      return (await (await fetch(url)).json()) as T;
    } catch { /* retry */ }
  }
  throw new Error(`NHL request kept failing: ${url}`);
}
const seconds = (t: string) => { const [m, s] = t.split(":").map(Number); return m * 60 + s; };

/* eslint-disable @typescript-eslint/no-explicit-any */
interface Pbp { homeTeam: { id: number; abbrev: string }; awayTeam: { id: number; abbrev: string }; rosterSpots: { teamId: number; playerId: number; positionCode: string }[]; plays: any[] }

/** One game's shift chart as a GameSheet for one team. */
export async function sheetFor(gameId: number, code: string): Promise<GameSheet> {
  const pbp = await nhl<Pbp>(`https://api-web.nhle.com/v1/gamecenter/${gameId}/play-by-play`);
  const chart = await nhl<{ data: any[] }>(`https://api.nhle.com/stats/rest/en/shiftcharts?cayenneExp=gameId=${gameId}`);
  const teamId = pbp.homeTeam.abbrev === code ? pbp.homeTeam.id : pbp.awayTeam.id;
  const pos = new Map(pbp.rosterSpots.filter((r) => r.teamId === teamId).map((r) => [r.playerId, r.positionCode]));
  // 5v5 with both goalies in = situation code 1551
  const even = new Uint8Array(GAME_SECONDS);
  const states = pbp.plays.filter((p) => p.periodDescriptor.number <= 3 && p.situationCode)
    .map((p) => ({ t: (p.periodDescriptor.number - 1) * 1200 + seconds(p.timeInPeriod), s: String(p.situationCode) })).sort((a, b) => a.t - b.t);
  states.forEach((e, i) => {
    const end = Math.min(i + 1 < states.length ? states[i + 1].t : GAME_SECONDS, GAME_SECONDS);
    if (e.s === "1551") for (let t = e.t; t < end; t++) even[t] = 1;
  });
  const on = new Map<number, Uint8Array>(), first = new Map<number, Record<number, number>>();
  for (const s of chart.data) {
    if (s.teamId !== teamId || s.period > 3 || !s.startTime || !s.endTime) continue;
    const from = (s.period - 1) * 1200 + seconds(s.startTime), to = (s.period - 1) * 1200 + seconds(s.endTime);
    if (!on.has(s.playerId)) on.set(s.playerId, new Uint8Array(GAME_SECONDS));
    const a = on.get(s.playerId)!;
    for (let t = from; t < Math.min(to, GAME_SECONDS); t++) a[t] = 1;
    const f = first.get(s.playerId) ?? first.set(s.playerId, {}).get(s.playerId)!;
    f[s.period] = Math.min(f[s.period] ?? Infinity, from - (s.period - 1) * 1200);
  }
  return { on, even, first, pos };
}

/** Faceoffs each player took in one game. */
async function faceoffsIn(gameId: number): Promise<Map<number, number>> {
  const pbp = await nhl<Pbp>(`https://api-web.nhle.com/v1/gamecenter/${gameId}/play-by-play`);
  const n = new Map<number, number>();
  for (const p of pbp.plays) if (p.typeDescKey === "faceoff") for (const id of [p.details?.winningPlayerId, p.details?.losingPlayerId]) if (id) n.set(id, (n.get(id) ?? 0) + 1);
  return n;
}

const lastGames = (rows: GameRow[], n: number) => [...new Map(rows.map((r) => [r.game_id, r.date])).entries()]
  .sort((a, b) => b[1].localeCompare(a[1]) || b[0] - a[0]).slice(0, n).map(([id, date]) => ({ id, date }));

interface Published { team: string; game_id: number; group: string; slot: string; player_id: number }
/** Lines typed into data/published_lineups.csv for one game (the team's graphic for its last game, or morning-skate reports for tonight's), else null. */
function published(code: string, gameId: number): Lines | null {
  const file = join(REPO_DATA, "published_lineups.csv");
  if (!existsSync(file)) return null;
  const rows = Papa.parse<Published>(readFileSync(file, "utf8"), { header: true, dynamicTyping: true, skipEmptyLines: true }).data
    .filter((r) => r.team === code && r.game_id === gameId);
  if (!rows.length) return null;
  const group = (g: string) => rows.filter((r) => r.group === g);
  const lines = ["F1", "F2", "F3", "F4"].map((g) => ({ ids: group(g).map((r) => r.player_id), c: group(g).find((r) => r.slot === "C")?.player_id ?? null })).filter((l) => l.ids.length);
  const pairs = ["D1", "D2", "D3"].map((g) => ({ ids: group(g).map((r) => r.player_id) })).filter((p) => p.ids.length);
  return { lines, pairs };
}

/** Typical Impact of a league 1st-4th line forward and 1st-3rd pair defenceman, from scripts/posts/lineTiers.ts. */
function tiers(): LineTiers | null {
  const file = join(REPO_DATA, "line_tiers.json");
  return existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as LineTiers) : null;
}

/** "Fri Dec 18, 7:00 ET" from the schedule (just "Fri Dec 18" when the start isn't known). */
function gameDay(gameId: number, date: string): string {
  const file = join(REPO_DATA, "games.csv");
  const row = existsSync(file) ? Papa.parse<{ game_id: number; start_et: string }>(readFileSync(file, "utf8"), { header: true, dynamicTyping: true, skipEmptyLines: true }).data.find((x) => x.game_id === gameId) : null;
  const day = new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }).replace(",", "");
  const hm = row?.start_et ? String(row.start_et).slice(11, 16) : "";
  if (!hm) return day;
  const [h, m] = hm.split(":").map(Number);
  return `${day}, ${h % 12 || 12}:${String(m).padStart(2, "0")} ET`;
}

const shortDate = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/** One roster-shape post per team of the game (away first), or null when the game isn't in the predictions. */
export async function rosterShapePosts(gameId: number, start: string | null = null): Promise<Post[] | null> {
  const built = await buildPreview(gameId, start);
  if (!built) return null;
  const { g, meta, logs, skaters, ratings } = built;
  const rating = new Map(ratings.map((r: RatingRow) => [r.player_id, r]));
  const rated = new Map<number, ShapePlayer>();
  for (const s of skaters as SkaterRow[]) {
    const r = rating.get(s.player_id);
    if (r && r.ev_toi >= MIN_LEAGUE_MINUTES) rated.set(s.player_id, { id: s.player_id, name: s.name, pos: s.pos, v: r.ev_net, se: r.ev_net_se, minutes: r.ev_toi, gp: s.gp });
  }
  const league = [...rated.values()];
  const noise = [...league.map((p) => p.se)].sort((a, b) => a - b)[league.length >> 1];
  const names = new Map((skaters as SkaterRow[]).map((s) => [s.player_id, s.name]));
  const lastOf = (n: string) => n.split(" ").slice(1).join(" ") || n;
  const city = (full: string) => full.slice(0, full.length - nickname(full).length).trim();
  const when = `${city(g.away.name)} at ${city(g.home.name)} · ${gameDay(gameId, g.date)}`;
  const posts: Post[] = [];
  for (const t of [g.away, g.home] as PreviewTeam[]) {
    const mine = logs.get(t.code) ?? [];
    const recent = lastGames(mine, FACEOFF_GAMES);
    if (!recent.length) continue;
    // morning-skate lines keyed to this game win, and they also set who dresses; else the team's graphic for its last game
    const morning = published(t.code, gameId);
    let lines = morning ?? published(t.code, recent[0].id), from: "morning" | "published" | "shifts" = morning ? "morning" : "published";
    if (!lines) {
      const fo = weightedFaceoffs(await Promise.all(recent.map((x) => faceoffsIn(x.id))));
      lines = linesFromSheet(await sheetFor(recent[0].id, t.code), fo);
      from = "shifts";
    }
    const dressing = morning ? [...morning.lines.flatMap((l) => l.ids), ...morning.pairs.flatMap((p) => p.ids)] : t.skaterIds;
    const players = dressing.map((id) => rated.get(id)).filter((p): p is ShapePlayer => !!p);
    const unrated = dressing.filter((id) => !rated.has(id) && names.has(id)).map((id) => lastOf(names.get(id)!));
    const out: ShapeOut[] = t.absences.filter((a) => a.status !== "day-to-day" && rated.has(a.id)).map((a) => ({ player: rated.get(a.id)!, status: a.status }));
    const dayToDay = t.absences.filter((a) => a.status === "day-to-day").map((a) => lastOf(a.name));
    posts.push(rosterShapeCard({
      code: t.code, nickname: nickname(t.name), linkCode: t.code,
      when,
      through: shortDate(meta.last_game), madeOn: shortDate(meta.as_of),
      players, unrated, dayToDay, out, lines, linesFrom: from, league, tiers: tiers(), noise,
    }));
  }
  return posts;
}
