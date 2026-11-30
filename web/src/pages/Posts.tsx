import { Anchor, Badge, Button, CopyButton, Group, SegmentedControl, Select, SimpleGrid, Stack, Text, Textarea, Title } from "@mantine/core";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { loadCsv, loadJson, useLoad, type GameRow, type Meta, type RatingRow } from "../data";
import { niceDate } from "../format";
import { LoadError, Loading } from "../components/States";
import { getLevel, z } from "../lib/confidence";
import { getTeam, subscribeTeam } from "../lib/myTeam";
import { realOrGrey, resultWordFor, type EloGame, type SimSnapshot } from "../lib/overview";
import { codeByName, type EloTeam, type TeamXgGame } from "../lib/teams";
import { teamGame, teamGameCard, teamGames } from "../lib/posts/teamGame";
import { breakdown, breakdownCard } from "../lib/posts/breakdown";

interface PostItem { kind: string; title: string; due: boolean; why: string; image: string; width: number; height: number; caption: string; alt: string }
interface Manifest { built: string; through: string; post_day: string; items: PostItem[] }

const FONTS = ["Barlow-Regular", "Barlow-Medium", "Barlow-SemiBold", "Barlow-Bold", "BarlowSemiCondensed-SemiBold", "BarlowSemiCondensed-Bold"];

/** The same renderer as the nightly build (resvg), in WebAssembly, loaded only when a post is made here. */
type Renderer = { render: (svg: string) => Uint8Array };
let renderer: Promise<Renderer> | null = null;
function getRenderer(): Promise<Renderer> {
  renderer ??= (async () => {
    const [{ initWasm, Resvg }, wasm] = await Promise.all([
      import("@resvg/resvg-wasm"), import("@resvg/resvg-wasm/index_bg.wasm?url").then((m) => m.default),
    ]);
    await initWasm(fetch(wasm));
    const fontBuffers = await Promise.all(FONTS.map((f) => fetch(`/fonts/${f}.ttf`).then((r) => r.arrayBuffer()).then((b) => new Uint8Array(b))));
    return {
      render: (svg: string) => new Resvg(svg, { font: { fontBuffers, defaultFontFamily: "Barlow" }, fitTo: { mode: "original" } }).render().asPng(),
    };
  })();
  return renderer;
}

function PostCard({ title, badge, src, width, height, alt, caption, download }: {
  title: string; badge: React.ReactNode; src: string | null; width: number; height: number; alt: string; caption: string; download: string;
}) {
  return (
    <div className="panel" style={{ padding: 12 }}>
      <Group justify="space-between" mb={8} wrap="nowrap">
        <Text fw={600} ff="heading" size="lg">{title}</Text>
        {badge}
      </Group>
      {src ? (
        <Anchor href={src} target="_blank" rel="noopener noreferrer">
          <img src={src} alt={alt} width={width} height={height}
            style={{ width: "100%", height: "auto", display: "block", border: "1px solid var(--mantine-color-default-border)", borderRadius: 4 }} />
        </Anchor>
      ) : <div style={{ aspectRatio: `${width} / ${height}` }}><Loading /></div>}
      <Text size="xs" c="dimmed" mt={4}>{width} × {height}</Text>
      <Textarea label="Caption" value={caption} readOnly autosize minRows={3} mt="sm" />
      <Textarea label="Alt text" value={alt} readOnly autosize minRows={2} mt="xs" />
      <Group gap="xs" mt="sm">
        <Button component="a" href={src ?? undefined} download={download} size="xs" variant="filled" disabled={!src}>Download image</Button>
        <CopyButton value={caption}>
          {({ copied, copy }) => <Button size="xs" variant="light" onClick={copy}>{copied ? "Caption copied" : "Copy caption"}</Button>}
        </CopyButton>
        <CopyButton value={alt}>
          {({ copied, copy }) => <Button size="xs" variant="light" onClick={copy}>{copied ? "Alt text copied" : "Copy alt text"}</Button>}
        </CopyButton>
      </Group>
    </div>
  );
}

/** Make a post on demand: one team's side of any game this season. */
function PostMaker() {
  const followed = useSyncExternalStore(subscribeTeam, getTeam, () => null);
  const base = useLoad("postmaker", async () => {
    const meta = await loadJson<Meta>("meta.json");
    const season = meta.current_season;
    const [teams, games, xg, history, ratings] = await Promise.all([
      loadCsv<EloTeam>("elo_ratings.csv"), loadCsv<EloGame>("elo_games.csv"), loadCsv<TeamXgGame>(`team_xg_${season}.csv`),
      loadCsv<SimSnapshot>("elo_simulation_history.csv"), loadCsv<RatingRow>("ratings.csv"),
    ]);
    return { season, teams, games, xg, history, ratings, play: realOrGrey(teams, xg).teams };
  });
  const [team, setTeam] = useState<string | null>(null);
  const [kind, setKind] = useState<"game" | "breakdown">("game");
  const code = team ?? followed ?? "SEA";
  const rows = useLoad(`postmaker-${code}-${base.data?.season}`, () =>
    base.data ? loadCsv<GameRow>(`games_${base.data.season}_${code}.csv`).catch(() => [] as GameRow[]) : Promise.resolve([] as GameRow[]));
  const teamName = base.data?.teams.find((t) => t.Abbrev === code)?.Team ?? "";
  const options = useMemo(() => (base.data ? teamGames(base.data.games, teamName) : []), [base.data, teamName]);
  const [gameId, setGameId] = useState<string | null>(null);
  const gid = options.some((g) => String(g.game_id) === gameId) ? Number(gameId) : options[0]?.game_id;

  const post = useMemo(() => {
    if (!base.data || !rows.data || gid == null) return null;
    const d = teamGame({ gameId: gid, code, teams: base.data.teams, games: base.data.games, xg: base.data.xg, rows: rows.data, play: base.data.play, history: base.data.history });
    if (!d) return null;
    const b = breakdown({ gameId: d.id, team: d.team, opp: d.opp, home: d.home, date: d.date, gf: d.gf, ga: d.ga, extra: d.extra,
      rows: rows.data, ratings: base.data.ratings, z: z(), level: getLevel() });
    return kind === "game" ? teamGameCard(d, getLevel(), b) : breakdownCard(b);
  }, [base.data, rows.data, gid, code, kind]);

  const [png, setPng] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!post) return;
    let live = true, url: string | null = null;
    setPng(null);
    getRenderer().then((r) => {
      if (!live) return;
      url = URL.createObjectURL(new Blob([r.render(post.svg) as BlobPart], { type: "image/png" }));
      setPng(url);
    }, (e: Error) => live && setErr(`Couldn't draw the image: ${e.message}`));
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
  }, [post]);

  if (base.error) return <LoadError message={base.error} />;
  if (!base.data) return <Loading />;
  const codeName = codeByName(base.data.teams);
  const teamOptions = [...base.data.teams].sort((a, b) => a.Team.localeCompare(b.Team)).map((t) => ({ value: t.Abbrev, label: t.Team }));
  const gameOptions = options.map((g) => {
    const home = g.Home === teamName, opp = codeName.get(home ? g.Away : g.Home) ?? "";
    return { value: String(g.game_id), label: `${niceDate(g.Date, false)} ${home ? "vs" : "at"} ${opp} · ${resultWordFor(g, home)}` };
  });

  return (
    <Stack gap="sm">
      <div className="prose" id="make" style={{ scrollMarginTop: 64 }}>
        <Title order={2}>Make a post</Title>
        <Text size="sm" c="dimmed">Any team, any game this season. <b>Team game</b>: the score, the expected-goals battle, who drove
          it, the goalie and where the season stands. <b>Player breakdown</b>: every player's 5v5 night against his own usual range,
          so you can see whose game was really unusual and whose was noise. Drawn by the same renderer as the nightly cards.</Text>
      </div>
      <SegmentedControl value={kind} onChange={(v) => setKind(v as "game" | "breakdown")} w="fit-content"
        data={[{ value: "game", label: "Team game" }, { value: "breakdown", label: "Player breakdown" }]} aria-label="Card" />
      <Group gap="sm" wrap="wrap">
        <Select label="Team" w={240} searchable allowDeselect={false} value={code} data={teamOptions}
          onChange={(v) => { setTeam(v); setGameId(null); }} />
        <Select label="Game" w={300} searchable allowDeselect={false} value={gid != null ? String(gid) : null} data={gameOptions}
          onChange={setGameId} nothingFoundMessage="No games yet" />
      </Group>
      {err && <Text size="sm" c="red">{err}</Text>}
      {rows.error ? <LoadError message={rows.error} /> : post ? (
        <div style={{ maxWidth: 760 }}>
          <PostCard title={post.title} badge={<Badge color="gray" variant="light">On demand</Badge>} src={png} width={post.size[0]} height={post.size[1]}
            alt={post.alt} caption={post.caption} download={`greyarea-${kind}-${code}-${gid}.png`} />
        </div>
      ) : <Loading />}
    </Stack>
  );
}

/** Not linked from the menu: the day's post cards for review, plus a maker for one-off posts. */
export default function Posts() {
  const data = useLoad("posts", () => fetch("/posts/posts.json").then((r) => {
    if (!r.ok) throw new Error("No posts have been built yet.");
    return r.text();
  }).then((t) => {
    if (t.trimStart().startsWith("<")) throw new Error("No posts have been built yet.");
    return JSON.parse(t) as Manifest;
  }));
  useEffect(() => {   // keep this page out of search results
    const m = document.createElement("meta");
    m.name = "robots"; m.content = "noindex, nofollow";
    document.head.appendChild(m);
    return () => { m.remove(); };
  }, []);

  return (
    <Stack gap="xl">
      <div className="prose">
        <Title order={1}>Posts for review</Title>
        <Text size="sm" c="dimmed">
          {data.data ? <>Built from games through {niceDate(data.data.through)}, to go out {niceDate(data.data.post_day)}. </> : null}
          Cards marked "Due today" are on the schedule for that day; the others are ready if you want them. Check each card,
          then download the image and copy the caption and alt text. This page isn't in the menu or search results.{" "}
          <Anchor href="#make" size="sm">Make a post for any team's game ↓</Anchor>
        </Text>
      </div>
      {data.error ? <LoadError message={data.error} /> : !data.data ? <Loading /> : (
        <SimpleGrid cols={{ base: 1, lg: 2 }} spacing="lg">
          {[...data.data.items].sort((a, b) => Number(b.due) - Number(a.due)).map((p) => {
            const src = `/posts/${p.image}?v=${encodeURIComponent(data.data!.built)}`;
            return (
              <PostCard key={p.kind} title={p.title} src={src} width={p.width} height={p.height} alt={p.alt} caption={p.caption}
                download={`greyarea-${p.kind}-${data.data!.post_day}.png`}
                badge={p.due ? <Badge color="rink" variant="light">Due today</Badge> : <Badge color="gray" variant="light">{p.why}</Badge>} />
            );
          })}
        </SimpleGrid>
      )}
      <PostMaker />
    </Stack>
  );
}
