import { Loader, Stack, Text } from "@mantine/core";
import { useEffect, useMemo, useState } from "react";
import { loadJson, useLoad, useMeta } from "../data";
import { atLevel, POST_LEVEL } from "../lib/confidence";
import type { GamePreview } from "../lib/posts/preview";
import { getRenderer } from "../lib/posts/render";
import type { LineTiers } from "../lib/posts/rosterShape";
import { shapePosts } from "../lib/posts/shapeFromPreview";
import type { PreviewInputs } from "../lib/previewData";

/** The two teams' expected-lineup "roster shape" cards for one upcoming game (without the lines and pairs, which come from shift
 *  charts), drawn in the browser when the fold is first opened. */
export function RosterShape({ game, inputs }: { game: GamePreview; inputs: PreviewInputs }) {
  const tiers = useLoad("line-tiers", () => loadJson<LineTiers>("line_tiers.json").catch(() => null));
  const meta = useMeta();
  const posts = useMemo(() => (tiers.data === undefined || !meta.data ? null
    : atLevel(POST_LEVEL, () => shapePosts({ game, inputs, tiers: tiers.data ?? null, through: meta.data!.last_game, madeOn: meta.data!.as_of }))), [game, inputs, tiers.data, meta.data]);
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
        against the league's. With one game, most of the width is noise: colour shows only where the evidence leans.
      </Text>
    </Stack>
  );
}
