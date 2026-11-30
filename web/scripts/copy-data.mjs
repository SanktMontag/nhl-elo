// Copies the pipeline's published files into public/data so the static site can fetch them.
// Run before `vite` / `vite build` (npm run dev / build do it). Source of truth: ../output/players, ../data/players.csv.
import { cpSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const out = join(root, "web", "public", "data");
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

const players = join(root, "output", "players");
const files = readdirSync(players).filter((f) => f.endsWith(".csv") || f.endsWith(".json"));
for (const f of files) cpSync(join(players, f), join(out, f));
cpSync(join(root, "data", "players.csv"), join(out, "player_info.csv"));
cpSync(join(root, "data", "teams.csv"), join(out, "teams.csv"));
cpSync(join(root, "data", "divisions.csv"), join(out, "divisions.csv"));
console.log(`copied ${files.length + 3} data files to web/public/data`);
