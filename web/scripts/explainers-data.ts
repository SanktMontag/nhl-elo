// Data for the explainer films, from the same code as the cards and pages: the Dec 8 Flyers breakdown and every team's shape.
// Run by research/explainers/render.py. Usage: node scripts/explainers-data.ts <out.json>
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import Papa from "papaparse";
import { breakdown } from "../src/lib/posts/breakdown.ts";
import { density, leagueFrom, versusAverage, mean, XS } from "../src/lib/roleShape.ts";

const ROOT = new URL("../../", import.meta.url).pathname, P = `${ROOT}output/players/`;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const csv = (f: string) => Papa.parse(readFileSync(f, "utf8"), { header: true, dynamicTyping: true, skipEmptyLines: true }).data as any[];
const ratings = csv(`${P}ratings.csv`), S: number = Math.max(...ratings.map((r) => r.season));
const skaters = csv(`${P}skaters_${S}.csv`), roles = csv(`${ROOT}data/player_roles.csv`);
const games = csv(`${ROOT}output/v2/${S}/games.csv`).length;

const rows = csv(`${P}games_${S}_PHI.csv`);
if (!existsSync(`${ROOT}output/games/${S}/2026020492.csv`)) throw new Error("The example game (Flyers at Jets, Dec 8 2026) isn't in this season's files: pick a new one");
const bd = { PHI: breakdown({ gameId: 2026020492, team: "PHI", opp: "WPG", home: false, date: "2026-12-08", gf: 3, ga: 4, extra: "",
  rows, ratings: ratings.filter((r) => r.season === S), level: 90, z: 1.645 }) };

const L = leagueFrom(roles, ratings, skaters, S, games);
const teams = Object.fromEntries([...new Set(L.players.map((p) => p.team))].map((t) => {
  const ps = L.players.filter((p) => p.team === t).sort((a, b) => b.v - a.v), m = mean(ps), w = ps.reduce((a, p) => a + p.w, 0);
  return [t, { d: density(ps), v: versusAverage(ps, L), sd: Math.sqrt(ps.reduce((a, p) => a + p.w * (p.v - m) ** 2, 0) / w),
    ps: ps.map((p) => [p.name, p.group, p.v, p.se, p.w]) }];
}));
writeFileSync(process.argv[2], JSON.stringify({ bd, xs: XS, league: L.shape, teams }));
