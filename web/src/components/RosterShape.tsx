import { Loader, Stack, Text } from "@mantine/core";
import { useEffect, useMemo, useState } from "react";
import { loadJson, useLoad } from "../data";
import { atLevel, POST_LEVEL } from "../lib/confidence";
import { nickname } from "../lib/posts/matter";
import type { GamePreview, PreviewTeam } from "../lib/posts/preview";
import { getRenderer } from "../lib/posts/render";
import { rosterShapeCard, type LineTiers, type ShapeOut, type ShapePlayer } from "../lib/posts/rosterShape";
import type { PreviewInputs } from "../lib/previewData";

const MIN_LEAGUE_MINUTES = 100;   // same cut-off as the post cards (scripts/posts/rosterShapeData.ts)
const lastOf = (n: string) => n.split(" ").slice(1).join(" ") || n;
const shortDate = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const city = (full: string) => full.slice(0, full.length - nickname(full).length).trim();

/** The two teams' expected-lineup "roster shape" cards for one upcoming game (the same picture as /posts, without the lines and pairs,
 *  which come from shift charts), drawn in the browser when the fold is first opened. */
export function RosterShape({ game, inputs }: { game: GamePreview; inputs: PreviewInputs }) {
  const tiers = useLoad("line-tiers", () => loadJson<LineTiers>("line_tiers.json").catch(() => null));
  const posts = useMemo(() => {
    if (tiers.data === undefined) return null;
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
    return atLevel(POST_LEVEL, () => ([game.away, game.home] as PreviewTeam[]).map((t) => {
      const mine = t.skaterIds.map((id) => rated.get(id)).filter((p): p is ShapePlayer => !!p);
      const out: ShapeOut[] = t.absences.filter((a) => a.status !== "day-to-day" && rated.has(a.id)).map((a) => ({ player: rated.get(a.id)!, status: a.status }));
      return rosterShapeCard({
        code: t.code, nickname: nickname(t.name), linkCode: t.code,
        when: `${city(game.away.name)} at ${city(game.home.name)} · ${day}`,
        through: shortDate(game.date), madeOn: shortDate(game.date),
        players: mine, dayToDay: t.absences.filter((a) => a.status === "day-to-day").map((a) => lastOf(a.name)),
        unrated: t.skaterIds.filter((id) => !rated.has(id) && names.has(id)).map((id) => lastOf(names.get(id)!)), out,
        lines: { lines: [], pairs: [] }, linesFrom: "none", league, tiers: tiers.data, noise,
      });
    }));
  }, [game, inputs, tiers.data]);
  const [pngs, setPngs] = useState<string[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!posts) return;
    let live = true; const urls: string[] = [];
    getRenderer().then((r) => {
      if (!live) return;
      for (const p of posts) urls.push(URL.createObjectURL(new Blob([r.render(p.svg) as BlobPart], { type: "image/png" })));
      setPngs([...urls]);
    }, (e: Error) => live && setErr(`Couldn't draw the cards: ${e.message}`));
    return () => { live = false; urls.forEach((u) => URL.revokeObjectURL(u)); };
  }, [posts]);
  if (err) return <Text size="sm" c="red">{err}</Text>;
  if (!pngs) return <Loader size="sm" />;
  if (!posts?.length) return <Text size="sm" c="dimmed">No ratings to draw this from yet.</Text>;
  return (
    <Stack gap="sm">
      {pngs.map((u, i) => <img key={posts[i].kind} src={u} alt={posts[i].alt} style={{ width: "100%", maxWidth: 540, height: "auto", borderRadius: 6 }} />)}
      <Text size="xs" c="dimmed">
        Each team's expected lineup (last game's players minus those out, plus call-ups) as a shape of 5v5 Impact, weighted by ice time,
        against the league's. With one game, most of the width is noise: colour shows only where the evidence leans. Lines and pairs are on the
        post version of this card.
      </Text>
    </Stack>
  );
}
