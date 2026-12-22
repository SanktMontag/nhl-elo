// The team shape post for one upcoming game (matchupShapePost), shared by the one-off script (matchupShape.ts) and the daily
// build (build.ts, on trial), and a game's shift chart as a line sheet (sheetFor, used by lineTiers.ts).

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import Papa from "papaparse";
import { GAME_SECONDS, type GameSheet, type Lines } from "../../src/lib/posts/lines.ts";
import { shapePost } from "../../src/lib/posts/shapeFromPreview.ts";
import type { RoleRow } from "../../src/lib/roleMix.ts";
import type { Post } from "../../src/lib/posts/cards.ts";
import { buildPreview, csv } from "./previewData.ts";

const here = new URL(".", import.meta.url).pathname;
const REPO_DATA = join(here, "../../../data");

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

/** The team shape post for an upcoming game, or null when the game isn't in the predictions. Morning-skate lines typed in for
 *  this game decide who dresses; otherwise it is the preview's expected lineup. */
export async function matchupShapePost(gameId: number, start: string | null = null): Promise<Post | null> {
  const built = await buildPreview(gameId, start);
  if (!built) return null;
  const { g, meta, skaters, ratings } = built, season = meta.current_season;
  const dressed = <T extends { code: string; skaterIds: number[] }>(t: T): T => {
    const m = published(t.code, gameId);
    return m ? { ...t, skaterIds: [...m.lines.flatMap((l) => l.ids), ...m.pairs.flatMap((p) => p.ids)] } : t;
  };
  const games = (meta as unknown as { seasons: Record<string, { games: number }> }).seasons[String(season)]?.games ?? 0;
  return shapePost({ game: { ...g, away: dressed(g.away), home: dressed(g.home) }, roles: csv<RoleRow>("player_roles.csv"), ratings, skaters, season, games });
}
