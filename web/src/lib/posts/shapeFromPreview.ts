// The roster shape cards of an upcoming game, from the preview's own data (the game page's fold and Make a post). The daily
// build's version (scripts/posts/rosterShapeData.ts) adds lines and pairs, which need the NHL's shift charts.
import type { PreviewInputs } from "../previewData";
import { nickname } from "./matter.ts";
import type { GamePreview, PreviewTeam } from "./preview.ts";
import { rosterShapeCard, type LineTiers, type ShapeOut, type ShapePlayer } from "./rosterShape.ts";
import type { Post } from "./cards.ts";

const MIN_LEAGUE_MINUTES = 100;   // same cut-off as scripts/posts/rosterShapeData.ts
const lastOf = (n: string) => n.split(" ").slice(1).join(" ") || n;
const shortDate = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const city = (full: string) => full.slice(0, full.length - nickname(full).length).trim();

/** Away then home; empty when nobody is rated yet. `through` and `madeOn` are the data's last game and build dates. */
export function shapePosts(o: { game: GamePreview; inputs: PreviewInputs; tiers: LineTiers | null; through: string; madeOn: string }): Post[] {
  const { game, inputs } = o;
  const rating = new Map(inputs.ratings.map((r) => [r.player_id, r]));
  const rated = new Map<number, ShapePlayer>();
  for (const s of inputs.skaters) {
    const r = rating.get(s.player_id);
    if (r && r.ev_toi != null && r.ev_net != null && r.ev_net_se != null && r.ev_toi >= MIN_LEAGUE_MINUTES && s.gp != null)
      rated.set(s.player_id, { id: s.player_id, name: s.name, pos: s.pos, v: r.ev_net, se: r.ev_net_se, minutes: r.ev_toi, gp: s.gp });
  }
  const league = [...rated.values()];
  if (!league.length) return [];
  const noise = [...league.map((p) => p.se)].sort((a, b) => a - b)[league.length >> 1];
  const names = new Map(inputs.skaters.map((s) => [s.player_id, s.name]));
  const day = new Date(`${game.date}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }).replace(",", "");
  return ([game.away, game.home] as PreviewTeam[]).flatMap((t) => {
    const mine = t.skaterIds.map((id) => rated.get(id)).filter((p): p is ShapePlayer => !!p);
    if (!mine.length) return [];
    const out: ShapeOut[] = t.absences.filter((a) => a.status !== "day-to-day" && rated.has(a.id)).map((a) => ({ player: rated.get(a.id)!, status: a.status }));
    return [rosterShapeCard({
      code: t.code, nickname: nickname(t.name), linkCode: t.code,
      when: `${city(game.away.name)} at ${city(game.home.name)} · ${day}`,
      through: shortDate(o.through), madeOn: shortDate(o.madeOn),
      players: mine, dayToDay: t.absences.filter((a) => a.status === "day-to-day").map((a) => lastOf(a.name)),
      unrated: t.skaterIds.filter((id) => !rated.has(id) && names.has(id)).map((id) => lastOf(names.get(id)!)), out,
      lines: { lines: [], pairs: [] }, linesFrom: "none", league, tiers: o.tiers, noise,
    })];
  });
}
