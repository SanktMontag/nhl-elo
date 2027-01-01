import { posLabel } from "../lib/position";
import { Anchor, Badge, Button, CopyButton, Group, SegmentedControl, Select, SimpleGrid, Stack, Switch, Text, Textarea, TextInput, Title } from "@mantine/core";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { IconChevronDown, IconChevronRight, IconShare } from "@tabler/icons-react";
import { useMediaQuery } from "@mantine/hooks";
import { loadCsv, loadJson, loadTeamElo, seasonLabel, useLoad, type GameRow, type GoalieRow, type Meta, type PlayerInfo, type RatingRow, type SkaterRow } from "../data";
import { niceDate } from "../format";
import { LoadError, Loading } from "../components/States";
import { atLevel, getLevel, POST_LEVEL, z } from "../lib/confidence";
import { getTeam, subscribeTeam } from "../lib/myTeam";
import { movers, nightGame, realOrGrey, resultWordFor, type EloGame, type RecordVsPlay, type SimSnapshot } from "../lib/overview";
import { codeByName, type EloPrediction, type EloTeam, type TeamXgGame } from "../lib/teams";
import { preliminary, teamGame, teamGameCard, teamGames, type ShotRow, type TeamGame } from "../lib/posts/teamGame";
import type { StpRow, StRow } from "../lib/specialTeams";
import { breakdown, breakdownCard, type Breakdown } from "../lib/posts/breakdown";
import { formCard, teamForm } from "../lib/posts/formCard";
import { gamePreview, gamePreviewCard } from "../lib/posts/preview";
import { getRenderer } from "../lib/posts/render";
import { compareCard, comparePlayers } from "../lib/posts/compare";
import { compareShapeCard } from "../lib/posts/compareShape";
import { useGames } from "../components/GameStats";
import { playerCard, playerCardData, type FormMetric } from "../lib/posts/playerCard";
import { goalieCard, goalieCardData } from "../lib/posts/goalieCard";
import { compareGoalies, goalieCompareCard } from "../lib/posts/goalieCompare";
import { teamGoalies, teamGoaliesCard } from "../lib/posts/teamGoalies";
import { leaderMinimums } from "../lib/minimums";
import { ageOn } from "../lib/age";
import { seasonAge, type CareerFile } from "../lib/career";
import { AGES, outlook } from "../lib/outlook";
import { outlookCard } from "../lib/posts/outlookCard";
import { loadNow } from "../components/CareerCompare";
import type { RoleRow } from "../lib/roleMix";
import { getPwhlTeam, subscribePwhlTeam, usePwhl, usePwhlGame } from "../lib/pwhl";
import { unpack, type PwhlNights } from "../lib/pwhlNights";
import { upcomingId } from "../lib/pwhlTeams";
import { pwhlCard, pwhlGameFilms, pwhlMoversFilm, pwhlPreviewFilm } from "../lib/posts/pwhlPosts";
import { shapePost } from "../lib/posts/shapeFromPreview";
import { deploymentFor, type ContextRow } from "../lib/context";
import { defaultMinToi, mergeRatings } from "../lib/skaters";
import { loadPreviewInputs } from "../lib/previewData";
import { RACE_FPS, RACE_H, RACE_W, raceCaption, raceData, raceFrame, raceFrames, type RaceRow } from "../lib/posts/race";
import { canMakeVideo, makeVideo } from "../lib/posts/video";
import type { Post } from "../lib/posts/cards";
import { REEL_FPS, REEL_H, REEL_W, gameReel, type Reel, type ReelKind } from "../lib/posts/reel";
import { raceReel } from "../lib/posts/raceReel";
import { realOrGreyReel } from "../lib/posts/realOrGreyReel";
import { goalieReel, skaterReel } from "../lib/posts/playerReel";
import { outlookReel } from "../lib/posts/outlookReel";
import { previewReel } from "../lib/posts/previewReel";
import { moversReel } from "../lib/posts/moversReel";
import { spotlight } from "../lib/posts/spotlight";
import { EXPLAINER_POSTS, INTRO_POST, explainerImage, explainerVideo, videoAlt } from "../lib/posts/explainerPosts";
import { REEL_POSTS, isPast, reelVideo, type ReelPost } from "../lib/posts/reelPosts.ts";
import { PLATFORMS, captionLength, formatCaption, platformInfo, type CaptionParts, type Format, type Platform } from "../lib/posts/platforms";

interface Image { file: string; width: number; height: number }
interface PostItem { kind: string; title: string; due: boolean; why: string; images: Partial<Record<Format, Image>>; captions: Record<Platform, string>; parts?: CaptionParts; alt: string }
interface Manifest { built: string; through: string; post_day: string; items: PostItem[] }

/** The platform picked on this page, remembered in this browser. */
const PKEY = "greyarea:platform";
function usePlatform(): [Platform, (p: Platform) => void] {
  const [p, setP] = useState<Platform>(() => {
    try {
      const v = globalThis.localStorage?.getItem(PKEY);
      return PLATFORMS.some((x) => x.value === v) ? (v as Platform) : "x";
    } catch { return "x"; }
  });
  return [p, (v) => { setP(v); try { globalThis.localStorage?.setItem(PKEY, v); } catch { /* private mode */ } }];
}
/** The image a platform gets: its own shape if the post has one, else the only shape there is. */
const pick = <T,>(images: Partial<Record<Format, T>>, p: Platform): T | undefined => images[platformInfo(p).format] ?? images.portrait ?? images.landscape;

/** A phone: the page lists the cards as rows and pins Share and Copy to the bottom of an open card. */
const PHONE = "(max-width: 48em)";
const usePhone = () => useMediaQuery(PHONE, false, { getInitialValueInEffect: false }) ?? false;

/** Lines the person added by hand, newest first, remembered in this browser so one can be reused with a tap. */
const LKEY = "greyarea:lines";
function useRecentLines(): [string[], (line: string) => void] {
  const [lines, setLines] = useState<string[]>(() => {
    try { const v = JSON.parse(globalThis.localStorage?.getItem(LKEY) ?? "[]"); return Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(0, 4) : []; } catch { return []; }
  });
  return [lines, (line) => {
    const t = line.trim();
    if (!t) return;
    const next = [t, ...lines.filter((x) => x !== t)].slice(0, 4);
    setLines(next);
    try { globalThis.localStorage?.setItem(LKEY, JSON.stringify(next)); } catch { /* private mode */ }
  }];
}

/** One card's image on a phone is a preview: small enough that the caption and the buttons stay on screen. */
function PostCard({ title, badge, src, poster, sound, width, height, alt, caption, parts, download, platform, onClose }: {
  title: string; badge: React.ReactNode; src: string | null; width: number; height: number; alt: string; caption: string; download: string; platform: Platform;
  /** Set for a video: `src` is the video, this its preview picture. */
  poster?: string;
  /** The video has sound. */
  sound?: boolean;
  /** The caption's pieces, so a line added here is fitted with the rest; without them the card has no "Your line" box. */
  parts?: CaptionParts;
  /** On a phone the card opens from a row; this folds it back. */
  onClose?: () => void;
}) {
  const phone = usePhone();
  const info = platformInfo(platform);
  const [line, setLine] = useState("");
  const [at, setAt] = useState<"lead" | "sign">("lead");
  const [recent, remember] = useRecentLines();
  const text = line.trim();
  const fitted = parts && text ? formatCaption({ ...parts, hook: { text, at } }, platform) : caption;
  const n = captionLength(fitted, platform);
  const fmt = width > height ? "landscape" : width === height ? "square" : "portrait", wrong = !poster && fmt !== info.format;
  const share = useShareFile(poster && !phone ? null : src, download, poster ? "video/mp4" : "image/png");   // a computer shows every card at once: don't fetch every video
  const [shareMsg, setShareMsg] = useState<string | null>(null);
  const onShare = () => {
    if (!share) return;
    remember(text);
    // Copy the caption too: some apps (Instagram) drop shared text, so it's ready to paste.
    navigator.clipboard?.writeText(fitted).catch(() => {});
    navigator.share({ files: [share], text: fitted, title }).then(
      () => setShareMsg("Shared. The caption is also on your clipboard if the app left it out."),
      (e: Error) => { if (e.name !== "AbortError") setShareMsg(`Couldn't share: ${e.message}`); });
  };
  const copyCaption = (primary: boolean) => (
    <CopyButton value={fitted}>
      {({ copied, copy }) => <Button size={phone ? "md" : "xs"} variant={primary ? "filled" : "light"} style={phone ? { flex: 1 } : undefined}
        onClick={() => { remember(text); copy(); }}>{copied ? "Caption copied" : "Copy caption"}</Button>}
    </CopyButton>
  );
  const download_ = (primary: boolean) => (
    <Button component="a" href={src ?? undefined} download={download} size={phone ? "md" : "xs"} variant={primary ? "filled" : "light"} disabled={!src}
      style={phone ? { flex: 1 } : undefined}>{poster ? "Download video" : "Download image"}</Button>
  );
  const altBox = (
    <>
      <Textarea label="Alt text" value={alt} readOnly autosize minRows={2} mt="xs" />
      <CopyButton value={alt}>
        {({ copied, copy }) => <Button size="xs" variant="light" mt="xs" onClick={copy}>{copied ? "Alt text copied" : "Copy alt text"}</Button>}
      </CopyButton>
    </>
  );
  return (
    <div className="panel" style={{ padding: 12 }}>
      <Group justify="space-between" mb={8} wrap="nowrap" onClick={onClose} style={onClose ? { cursor: "pointer" } : undefined}>
        <Group gap={6} wrap="nowrap">
          {onClose && <IconChevronDown size={18} aria-hidden />}
          <Text fw={600} ff="heading" size="lg" component={onClose ? "button" : "div"}
            style={onClose ? { all: "unset", cursor: "pointer", fontWeight: 600 } : undefined} aria-expanded={onClose ? true : undefined}>{title}</Text>
        </Group>
        {badge}
      </Group>
      {src && poster ? (
        <video key={src} src={src} poster={poster} width={width} height={height} controls muted={!sound} playsInline preload="none" aria-label={alt}
          style={{ width: "100%", maxWidth: phone ? 230 : 440, margin: "0 auto", height: "auto", aspectRatio: `${width} / ${height}`, objectFit: "contain", display: "block", border: "1px solid var(--mantine-color-default-border)", borderRadius: 4 }} />
      ) : src ? (
        <Anchor href={src} target="_blank" rel="noopener noreferrer">
          <img src={src} alt={alt} width={width} height={height}
            style={{ width: "100%", maxWidth: phone ? 230 : undefined, margin: phone ? "0 auto" : undefined, height: "auto", display: "block", border: "1px solid var(--mantine-color-default-border)", borderRadius: 4 }} />
        </Anchor>
      ) : <div style={{ aspectRatio: `${width} / ${height}`, maxWidth: phone ? 230 : undefined, margin: phone ? "0 auto" : undefined }}><Loading /></div>}
      <Text size="xs" c="dimmed" mt={4} ta={phone ? "center" : undefined}>{width} × {height} · {fmt}{wrong ? ` (this card only comes ${fmt})` : ""}{poster ? sound ? " · video with sound" : " · video, no sound" : phone ? " · tap to enlarge" : ""}</Text>
      {parts && (
        <div style={{ marginTop: 12 }}>
          <Text size="sm" fw={600}>Your line (optional)</Text>
          <SegmentedControl size="xs" mt={4} value={at} onChange={(v) => setAt(v as "lead" | "sign")} aria-label="Where your line goes"
            data={[{ value: "lead", label: "Lead-in" }, { value: "sign", label: "Sign-off" }]} />
          <TextInput mt={6} value={line} onChange={(e) => setLine(e.currentTarget.value)} maxLength={240} aria-label="Your line"
            placeholder={at === "lead" ? "Opens the caption, e.g. A quiet night." : "Closes the caption, before the tags."}
            rightSection={line ? <button type="button" aria-label="Clear your line" onClick={() => setLine("")}
              style={{ all: "unset", cursor: "pointer", padding: "0 8px", fontSize: 18, lineHeight: 1 }}>×</button> : null} />
          {recent.length > 0 && (
            <Group gap={6} mt={6}>
              {recent.map((r) => <Button key={r} size="compact-xs" radius="xl" variant="default" onClick={() => setLine(r)}>{r.length > 32 ? `${r.slice(0, 31)}…` : r}</Button>)}
            </Group>
          )}
        </div>
      )}
      <Textarea label={`Caption for ${info.label}`} value={fitted} readOnly autosize minRows={3} mt="sm"
        description={<span style={{ color: n > info.limit ? "var(--mantine-color-red-7)" : undefined }}>{n} / {info.limit}{platform === "x" ? " (X's count)" : ""} · {info.note}</span>} />
      {phone ? (
        <>
          <details style={{ marginTop: 10 }}>
            <summary style={{ cursor: "pointer", fontSize: 14, fontWeight: 600 }}>Alt text and download</summary>
            {altBox}
            <Group gap="xs" mt="xs">{download_(false)}</Group>
          </details>
          {shareMsg && <Text size="xs" c="dimmed" mt={6}>{shareMsg}</Text>}
          <div style={{ position: "sticky", bottom: 0, zIndex: 4, display: "flex", gap: 8, margin: "12px -12px -12px", padding: "10px 12px calc(10px + env(safe-area-inset-bottom))",
            background: "var(--mantine-color-body)", borderTop: "1px solid var(--mantine-color-default-border)", borderRadius: "0 0 4px 4px" }}>
            {share
              ? <><Button size="md" leftSection={<IconShare size={16} />} style={{ flex: 1.4 }} onClick={onShare}>Share to {info.label}…</Button>{copyCaption(false)}</>
              : <>{download_(true)}{copyCaption(false)}</>}
          </div>
        </>
      ) : (
        <>
          <Textarea label="Alt text" value={alt} readOnly autosize minRows={2} mt="xs" />
          <Group gap="xs" mt="sm">
            {share && <Button size="xs" variant="filled" leftSection={<IconShare size={14} />} onClick={onShare}>Share to {info.label}…</Button>}
            {download_(!share)}
            {copyCaption(false)}
            <CopyButton value={alt}>
              {({ copied, copy }) => <Button size="xs" variant="light" onClick={copy}>{copied ? "Alt text copied" : "Copy alt text"}</Button>}
            </CopyButton>
          </Group>
          {shareMsg && <Text size="xs" c="dimmed" mt={6}>{shareMsg}</Text>}
        </>
      )}
    </div>
  );
}

/** A card as a row on a phone (thumbnail, name, whether its caption fits); tapping it opens the card. */
function PostRow({ title, badge, src, caption, platform, onOpen }: {
  title: string; badge: React.ReactNode; src: string; caption: string; platform: Platform; onOpen: () => void;
}) {
  const info = platformInfo(platform), n = captionLength(caption, platform), over = n > info.limit;
  return (
    <button type="button" onClick={onOpen} aria-expanded={false} className="panel"
      style={{ all: "unset", boxSizing: "border-box", width: "100%", display: "flex", alignItems: "center", gap: 12, padding: 10, cursor: "pointer",
        border: "1px solid var(--mantine-color-default-border)", borderRadius: 12 }}>
      <img src={src} alt="" loading="lazy" width={56} height={70}
        style={{ width: 56, height: 70, objectFit: "cover", objectPosition: "top", flex: "none", border: "1px solid var(--mantine-color-default-border)", borderRadius: 6 }} />
      <div style={{ minWidth: 0, flex: 1 }}>
        <Group gap={6} wrap="wrap"><Text fw={700} ff="heading" size="lg" lh={1.1}>{title}</Text>{badge}</Group>
        <Text size="xs" c={over ? "red.7" : "dimmed"} mt={3}>{over ? `Over the ${info.label} limit` : `Fits ${info.label}`} · {n} / {info.limit}</Text>
      </div>
      <IconChevronRight size={20} aria-hidden style={{ flex: "none", color: "var(--mantine-color-dimmed)" }} />
    </button>
  );
}

/**
 * The card's image as a File the phone's share sheet can take, or null where sharing files isn't supported (most
 * desktop browsers). Fetched ahead of the tap: browsers only allow share() straight from a click.
 */
function useShareFile(src: string | null, name: string, type = "image/png"): File | null {
  const [file, setFile] = useState<File | null>(null);
  useEffect(() => {
    setFile(null);
    if (!src || typeof navigator === "undefined" || !navigator.canShare) return;
    let live = true;
    fetch(src).then((r) => r.blob()).then((b) => {
      const f = new File([b], name, { type });
      if (live && navigator.canShare({ files: [f] })) setFile(f);
    }).catch(() => {});
    return () => { live = false; };
  }, [src, name, type]);
  return file;
}

/** A post's image, drawn here from its SVG. */
function usePng(post: Post | null): { png: string | null; err: string | null } {
  const [png, setPng] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!post) return;
    let live = true, url: string | null = null;
    setPng(null); setErr(null);
    getRenderer().then((r) => {
      if (!live) return;
      url = URL.createObjectURL(new Blob([r.render(post.svg) as BlobPart], { type: "image/png" }));
      setPng(url);
    }).catch((e: Error) => live && setErr(`Couldn't draw the image: ${e.message}`));
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
  }, [post]);
  return { png, err };
}

/** The maker for either league. */
function Maker({ platform }: { platform: Platform }) {
  const [league, setLeague] = useState<"NHL" | "PWHL">("NHL");
  const pick = <SegmentedControl value={league} onChange={(v) => setLeague(v as typeof league)} data={["NHL", "PWHL"]} aria-label="League" style={{ alignSelf: "flex-start" }} />;
  return league === "NHL" ? <PostMaker platform={platform} league={pick} /> : <PwhlMaker platform={platform} league={pick} />;
}

const PWHL_KINDS = [{ value: "game", label: "Team game" }, { value: "breakdown", label: "Player breakdown" }, { value: "preview", label: "Game preview" }] as const;
/** PWHL cards on demand: one team's side of any game this season, or a game to come. */
function PwhlMaker({ platform, league }: { platform: Platform; league: React.ReactNode }) {
  const followed = useSyncExternalStore(subscribePwhlTeam, getPwhlTeam, () => null);
  const data = usePwhl(), nights = useLoad("pwhl-maker-nights", () => loadJson<PwhlNights>("pwhl_nights.json").then(unpack)), d = data.data;
  const [kind, setKind] = useState<(typeof PWHL_KINDS)[number]["value"]>("game");
  const [team, setTeam] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const code = [team, followed, "SEA"].find((c) => d?.teams.some((t) => t.code === c)) ?? d?.teams[0]?.code ?? "";
  // this season's finished games with player lines, latest first; then the games to come, soonest first
  const has = useMemo(() => new Set(nights.data?.rows.map((r) => r.game_id)), [nights.data]);
  const played = useMemo(() => (d?.games ?? []).filter((g) => has.has(g.id) && (g.home === code || g.away === code)).sort((a, b) => b.date.localeCompare(a.date)), [d, has, code]);
  const next = useMemo(() => (d?.schedule ?? []).filter((g) => g.home === code || g.away === code).sort((a, b) => a.date.localeCompare(b.date)), [d, code]);
  const g = played.find((x) => String(x.id) === picked) ?? played[0], up = next.find((x) => upcomingId(x) === picked) ?? next[0];
  const detail = usePwhlGame(kind === "game" && g ? String(g.id) : null);
  const format = platformInfo(platform).format;
  const post = useMemo(() => atLevel(POST_LEVEL, () => {
    if (!d) return null;
    if (kind === "preview") return up ? pwhlCard(d, { kind, g: up }) : null;
    if (!g || !nights.data) return null;
    if (kind === "breakdown") return pwhlCard(d, { kind, g, team: code, n: nights.data });
    return detail.data?.id === g.id ? pwhlCard(d, { kind, g, team: code, x: detail.data, n: nights.data, format }) : null;
  }), [d, nights.data, detail.data, kind, g, up, code, format]);
  const films = useMemo(() => atLevel(POST_LEVEL, () => {
    if (!d || !post) return [];
    if (kind === "preview") { const f = up && pwhlPreviewFilm(d, up, post.parts); return f ? [f] : []; }
    return kind === "game" && g && nights.data && detail.data?.id === g.id ? pwhlGameFilms(d, nights.data, detail.data, g, code, post.parts) : [];
  }), [d, nights.data, detail.data, kind, g, up, code, post]);
  const { png, err } = usePng(post);
  const where = (x: { home: string; away: string }) => (x.home === code ? `vs ${x.away}` : `at ${x.home}`);
  const none = kind === "preview" ? d && !up : nights.data && !g;
  return (
    <Stack gap="sm">
      <div className="prose" id="make" style={{ scrollMarginTop: 64 }}>
        <Title order={2}>Make a post</Title>
        <Text size="sm" c="dimmed">Any PWHL team, any game this season. Unofficial data, so look the card over before you post it.</Text>
      </div>
      {league}
      <SegmentedControl value={kind} onChange={(v) => { setKind(v as typeof kind); setPicked(null); }} data={[...PWHL_KINDS]} aria-label="Card" style={{ alignSelf: "flex-start" }} />
      {data.error ? <LoadError message={data.error} /> : !d ? <Loading /> : (
        <>
          <Group gap="sm" wrap="wrap">
            <Select label="Team" w={240} searchable allowDeselect={false} value={code} onChange={(v) => { setTeam(v); setPicked(null); }}
              data={[...d.teams].sort((a, b) => a.name.localeCompare(b.name)).map((t) => ({ value: t.code, label: t.name }))} />
            {kind === "preview"
              ? <Select label="Upcoming game" w={300} searchable allowDeselect={false} value={up ? upcomingId(up) : null} onChange={setPicked} nothingFoundMessage="No upcoming games"
                  data={next.map((x) => ({ value: upcomingId(x), label: `${niceDate(x.date, false)} ${where(x)}` }))} />
              : <Select label="Game" w={300} searchable allowDeselect={false} value={g ? String(g.id) : null} onChange={setPicked} nothingFoundMessage="No games yet"
                  data={played.map((x) => { const [us, them] = x.home === code ? [x.home_goals, x.away_goals] : [x.away_goals, x.home_goals];
                    return { value: String(x.id), label: `${niceDate(x.date, false)} ${where(x)} · ${us > them ? "W" : "L"} ${us}–${them}${x.extra ? ` (${x.extra})` : ""}` }; })} />}
          </Group>
          {err && <Text size="sm" c="red">{err}</Text>}
          {kind !== "preview" && (nights.error || detail.error) ? <LoadError message={(nights.error ?? detail.error)!} /> : post ? (
            <div style={{ maxWidth: 760 }}>
              <PostCard key={post.kind} title={post.title} badge={<Badge color="gray" variant="light">On demand</Badge>} src={png} width={post.size[0]} height={post.size[1]}
                alt={post.alt} caption={formatCaption(post.parts, platform)} parts={post.parts} platform={platform} download={`greyarea-${post.kind}-${post.format}.png`} />
              {films.length > 0 && <Stack gap="xs" mt="md">
                <Title order={3}>{films.length > 1 ? "Videos" : "Video"} for Reels</Title>
                {films.map((f) => <ReelMaker key={f.file} {...f} platform={platform} />)}
              </Stack>}
            </div>
          ) : none ? <Text size="sm" c="dimmed">{kind === "preview" ? "No games left on the schedule for this team." : "No games with player data for this team yet."}</Text> : <Loading />}
        </>
      )}
    </Stack>
  );
}

/** Make a post on demand: one team's side of any game this season. */
function PostMaker({ platform, league }: { platform: Platform; league: React.ReactNode }) {
  const followed = useSyncExternalStore(subscribeTeam, getTeam, () => null);
  const base = useLoad("postmaker", async () => {
    const meta = await loadJson<Meta>("meta.json");
    const season = meta.current_season;
    const [teams, games, xg, history, ratings, preds, st, stp] = await Promise.all([
      loadTeamElo(), loadCsv<EloGame>("elo_games.csv"), loadCsv<TeamXgGame>(`team_xg_${season}.csv`),
      loadCsv<SimSnapshot>("elo_simulation_history.csv"), loadCsv<RatingRow>("ratings.csv"),
      loadCsv<EloPrediction>("elo_predictions.csv").catch(() => [] as EloPrediction[]),
      // optional: without them the cards leave special teams out
      loadCsv<StRow>(`special_teams_${season}.csv`).catch(() => [] as StRow[]), loadCsv<StpRow>(`special_teams_players_${season}.csv`).catch(() => [] as StpRow[]),
    ]);
    return { season, teams, games, xg, history, ratings, preds, st, stp, play: realOrGrey(teams, xg).teams };
  });
  const [team, setTeam] = useState<string | null>(null);
  const [kind, setKind] = useState<"game" | "breakdown" | "form" | "preview" | "shape" | "compare" | "player" | "goalies" | "outlook" | "race">("game");
  const code = team ?? followed ?? "SEA";
  const rows = useLoad(`postmaker-${code}-${base.data?.season}`, () =>
    base.data ? loadCsv<GameRow>(`games_${base.data.season}_${code}.csv`).catch(() => [] as GameRow[]) : Promise.resolve([] as GameRow[]));
  const teamName = base.data?.teams.find((t) => t.Abbrev === code)?.Team ?? "";
  const options = useMemo(() => (base.data ? teamGames(base.data.games, teamName) : []), [base.data, teamName]);
  const [gameId, setGameId] = useState<string | null>(null);
  const gid = options.some((g) => String(g.game_id) === gameId) ? Number(gameId) : options[0]?.game_id;

  // the picked game's shots (for the replay share and the xG chart), with shooters' names
  const shotData = useLoad(`postmaker-shots-${base.data?.season}-${gid}`, async () => {
    if (!base.data || gid == null) return null;
    const [shots, info] = await Promise.all([
      loadCsv<ShotRow>(`games/${base.data.season}/${gid}.csv`).catch(() => [] as ShotRow[]),
      loadCsv<PlayerInfo>("player_info.csv").catch(() => [] as PlayerInfo[]),
    ]);
    return { gid, shots, names: new Map(info.map((p) => [p.player_id, p.name ?? ""])) };
  });

  // form card: who is on each team now, so a skater traded away is left out of his old team's card
  const roster = useLoad(`postmaker-roster-${base.data?.season}`, () =>
    base.data ? loadCsv<SkaterRow>(`skaters_${base.data.season}.csv`) : Promise.resolve([] as SkaterRow[]));

  // team goalies: who else is on the roster (optional: without it the card just leaves that line out)
  const onRoster = useLoad("postmaker-roster-snapshot", () => loadCsv<{ team: string; player_id: number; name: string; pos: string }>("roster_snapshot.csv").catch(() => []));

  // game preview: the team's next scheduled games (earliest first)
  const upcoming = useMemo(() => (base.data ? base.data.preds.filter((p) => p.Away === teamName || p.Home === teamName)
    .sort((a, b) => a.Date.localeCompare(b.Date) || a.game_id - b.game_id) : []), [base.data, teamName]);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const pid = upcoming.some((g) => String(g.game_id) === previewId) ? Number(previewId) : upcoming[0]?.game_id;
  const pv = useLoad(`postmaker-preview-${base.data?.season}-${pid}`, async () => {
    if (!base.data || pid == null) return null;
    const p = base.data.preds.find((x) => x.game_id === pid)!;
    const codes = [p.Away, p.Home].map((n) => base.data!.teams.find((t) => t.Team === n)?.Abbrev ?? "");
    const [inputs, roles, meta] = await Promise.all([loadPreviewInputs(base.data.season, codes),
      loadCsv<RoleRow>("player_roles.csv").catch(() => [] as RoleRow[]), loadJson<Meta>("meta.json")]);
    return { ...inputs, roles, meta };
  });

  // player comparison: this season's skaters with their ratings, picked by name
  const [pa, setPa] = useState<string | null>(null);
  const [pb, setPb] = useState<string | null>(null);
  const cmp = useLoad(`postmaker-compare-${base.data?.season}`, async () => {
    if (!base.data) return null;
    const meta = await loadJson<Meta>("meta.json");
    const [sk, info, goalies] = await Promise.all([loadCsv<SkaterRow>(`skaters_${base.data.season}.csv`), loadCsv<PlayerInfo>("player_info.csv"), loadCsv<GoalieRow>(`goalies_${base.data.season}.csv`)]);
    const league = mergeRatings(sk, base.data.ratings.filter((r) => r.season === base.data!.season) as never, meta.seasons[String(base.data.season)]?.league_avg?.xgf60_5v5);
    return { meta, league, goalies, info: new Map(info.map((p) => [p.player_id, p])) };
  });
  const playerOptions = useMemo(() => [...(cmp.data?.league ?? [])].sort((x, y) => x.name.localeCompare(y.name))
    .map((r) => ({ value: String(r.player_id), label: `${r.name} (${r.teams}, ${posLabel(r.pos)})` })), [cmp.data]);
  // the player card and the comparison also take goalies
  const cardOptions = useMemo(() => [...playerOptions, ...(cmp.data?.goalies ?? []).filter((r) => r.gp > 0).map((r) => ({ value: String(r.player_id), label: `${r.name} (${r.team}, Goalie)` }))]
    .sort((x, y) => x.label.localeCompare(y.label)), [cmp.data, playerOptions]);
  // comparison: a goalie only with a goalie, a skater only with a skater
  const isGoalie = (id: string | null) => !!id && !!cmp.data?.goalies.some((r) => String(r.player_id) === id) && !cmp.data.league.some((r) => String(r.player_id) === id);

  // players like him: skaters young enough for the Player page's section (same ages, same matches)
  const young = (id: number) => {
    const birth = cmp.data?.info.get(id)?.birth_date, age = birth && base.data ? seasonAge(birth, base.data.season) : 0;
    return age >= AGES[0] && age <= AGES[1];
  };
  const youngOptions = useMemo(() => playerOptions.filter((p) => young(Number(p.value))), [playerOptions]);
  const like = useLoad(`postmaker-outlook-${base.data?.season}-${kind === "outlook" && cmp.data ? pa : null}`, async () => {
    const row = cmp.data?.league.find((x) => String(x.player_id) === pa), birth = row && cmp.data?.info.get(row.player_id)?.birth_date;
    if (kind !== "outlook" || !base.data || !row || !birth || !young(row.player_id)) return null;
    const rt = base.data.ratings.find((x) => x.player_id === row.player_id && x.season === base.data!.season);
    const impact = rt && rt.ev_net != null && rt.ev_net_se != null && rt.ev_off != null && rt.ev_off_se != null && rt.ev_def != null && rt.ev_def_se != null
      ? { net: { v: rt.ev_net, se: rt.ev_net_se }, off: { v: rt.ev_off, se: rt.ev_off_se }, def: { v: rt.ev_def, se: rt.ev_def_se }, minutes: rt.ev_toi ?? 0 } : null;
    const [file, now] = await Promise.all([loadJson<CareerFile>(row.pos === "D" ? "career_d.json" : "career.json"), loadNow(row.player_id, base.data.season, String(row.teams), impact)]);
    return { row, birth, o: outlook(file, row.player_id, birth, now) };
  });

  const [withForm, setWithForm] = useState(false);
  const [formMetric, setFormMetric] = useState<FormMetric>("share");
  const [withDeploy, setWithDeploy] = useState(false);
  const [withShape, setWithShape] = useState(false);   // comparison card: draw the league's spread behind each rating (optional version)
  const [withPrelim, setWithPrelim] = useState(false);   // game card: mark it preliminary and guard the verdict (a game that just finished)
  const ctx = useLoad(`postmaker-context-${base.data?.season}`, () =>
    base.data ? loadCsv<ContextRow>(`context_${base.data.season}.csv`) : Promise.resolve([] as ContextRow[]));
  const picked = cmp.data?.league.find((r) => String(r.player_id) === pa);
  const pickedGoalie = picked ? undefined : cmp.data?.goalies.find((r) => String(r.player_id) === pa);
  const pickedRow = picked ?? pickedGoalie;
  const secondOptions = useMemo(() => (pa ? cardOptions.filter((o) => o.value !== pa && isGoalie(o.value) === isGoalie(pa)) : cardOptions), [cardOptions, pa, cmp.data]);
  const pbOk = secondOptions.some((o) => o.value === pb) ? pb : null;
  const secondGoalie = kind === "compare" && pickedGoalie ? cmp.data?.goalies.find((r) => String(r.player_id) === pbOk) : undefined;
  const pickedGames = useGames(String(base.data?.season ?? ""), [pickedRow, secondGoalie].flatMap((r) => (r ? [{ id: r.player_id, name: r.name, teams: String(r.teams) }] : [])));

  // the picked game from the team's side, for its card and its video (at 90%, like every card)
  const game = useMemo(() => atLevel(POST_LEVEL, () => {
    if ((kind !== "game" && kind !== "breakdown") || !base.data || !rows.data || gid == null) return null;
    if (kind === "game" && shotData.data?.gid !== gid) return null;   // wait for this game's shots
    const d = teamGame({ gameId: gid, code, teams: base.data.teams, games: base.data.games, xg: base.data.xg, rows: rows.data, play: base.data.play, history: base.data.history,
      shots: shotData.data?.shots, names: shotData.data?.names, stp: base.data.stp });
    if (!d) return null;
    const b = breakdown({ gameId: d.id, team: d.team, opp: d.opp, home: d.home, date: d.date, gf: d.gf, ga: d.ga, extra: d.extra,
      rows: rows.data, ratings: base.data.ratings, z: z(), level: getLevel(), st: base.data.st, stp: base.data.stp });
    return { d: kind === "game" && withPrelim ? preliminary(d) : d, b };
  }), [base.data, rows.data, gid, code, kind, withPrelim, shotData.data]);

  // cards always at 90%, whatever the colour key is set to on this device: a card travels without the key
  // (`reel` is the same card as a full-screen video, for the cards that have one here; games have their own below)
  const made = useMemo(() => atLevel(POST_LEVEL, (): { post: Post | null; reel?: Reel | null } => {
    const ratingOf = (id: number) => base.data?.ratings.find((r) => r.player_id === id && r.season === base.data!.season);
    const goalieData = (row: GoalieRow) => (!cmp.data || !base.data ? null : goalieCardData({ row, rating: ratingOf(row.player_id), info: cmp.data.info.get(row.player_id),
      games: pickedGames.data?.get(row.player_id) ?? [], asOf: cmp.data.meta.as_of, season: seasonLabel(String(base.data.season)), through: niceDate(cmp.data.meta.last_game, false), level: getLevel() }));
    // the league's goalies with enough games, for the shapes on the two goalie comparison cards
    const goaliePool = () => {
      const minGp = leaderMinimums(cmp.data?.meta.seasons[String(base.data?.season)]?.games ?? 0).goalieGp;
      return { minGp, league: (cmp.data?.goalies ?? []).filter((r) => r.gp >= minGp && r.xga_faced > 0).map((r) => ({ talent: ratingOf(r.player_id)?.gk_saved_per100 ?? null, gsax: r.gsax, xga: r.xga_faced })) };
    };
    if (kind === "goalies") {
      if (!cmp.data || !base.data || !rows.data || !onRoster.data) return { post: null };
      const m = cmp.data.meta, d = teamGoalies({ code, team: teamName, rows: rows.data, goalies: cmp.data.goalies, ratings: base.data.ratings, season: base.data.season, info: cmp.data.info,
        roster: onRoster.data, asOf: m.as_of, label: seasonLabel(String(base.data.season)), through: niceDate(m.last_game, false), level: getLevel() });
      return { post: d ? teamGoaliesCard({ d, ...goaliePool() }) : null };
    }
    if (kind === "outlook") {
      if (!cmp.data || !base.data || !like.data?.o || String(like.data.row.player_id) !== pa) return { post: null };
      const { row, birth, o } = like.data, m = cmp.data.meta;
      const card = { o, id: row.player_id, name: row.name, team: String(row.teams), pos: row.pos, age: ageOn(birth, m.as_of), gp: row.gp,
        season: seasonLabel(String(base.data.season)), through: niceDate(m.last_game, false), names: new Map([...cmp.data.info].map(([k, p]) => [k, p.name ?? `Player ${k}`])) };
      return { post: outlookCard(card), reel: outlookReel(card) };
    }
    if (kind === "player") {
      if (!cmp.data || !pa || !base.data) return { post: null };
      if (pickedGoalie) {
        if (!pickedGames.data && !pickedGames.error) return { post: null };   // wait for his games
        const g = goalieData(pickedGoalie)!;
        return { post: goalieCard(g), reel: goalieReel(g) };
      }
      if (!withDeploy && !pickedGames.data && !pickedGames.error) return { post: null };   // wait for his games
      // with Deployment on, never fall back to another chart: no card until his breakdown is there
      const deployment = withDeploy && ctx.data?.length ? deploymentFor(ctx.data, new Map([...cmp.data.info].map(([k, p]) => [k, p.position ?? ""])), Number(pa)) : null;
      if (withDeploy && !deployment) return { post: null };
      const m = cmp.data.meta, minToi = defaultMinToi(m.seasons[String(base.data.season)]?.games ?? 0);
      const d = playerCardData({ league: cmp.data.league, id: Number(pa), minToi, info: cmp.data.info, asOf: m.as_of,
        season: seasonLabel(String(base.data.season)), through: niceDate(m.last_game, false), level: getLevel(),
        games: pickedGames.data?.get(Number(pa)), withForm, formMetric, deployment });
      return d ? { post: playerCard(d), reel: pickedGames.data || pickedGames.error ? skaterReel(d) : null } : { post: null };
    }
    if (kind === "compare") {
      if (!cmp.data || !pa || !pbOk || !base.data) return { post: null };
      if (pickedGoalie) {
        if (!secondGoalie || !pickedGames.data) return { post: null };   // wait for their games; no card without them
        const c = compareGoalies(goalieData(pickedGoalie)!, goalieData(secondGoalie)!);
        return { post: c ? goalieCompareCard({ c, ...goaliePool() }) : null };
      }
      const m = cmp.data.meta, minToi = defaultMinToi(m.seasons[String(base.data.season)]?.games ?? 0);
      const c = comparePlayers({ league: cmp.data.league, a: Number(pa), b: Number(pbOk), minToi, info: cmp.data.info, asOf: m.as_of,
        season: seasonLabel(String(base.data.season)), through: niceDate(m.last_game, false), level: getLevel() });
      if (c && withShape) return { post: compareShapeCard({ c, league: cmp.data.league, minToi }) };
      return { post: c ? compareCard(c) : null };
    }
    if (kind === "preview" || kind === "shape") {
      if (!base.data || !pv.data || pid == null) return { post: null };
      const g = gamePreview({ gameId: pid, pred: base.data.preds, teams: base.data.teams as never, play: base.data.play, teamGames: base.data.xg, skaters: pv.data.skaters,
        goalies: pv.data.goalies, ratings: pv.data.ratings, logs: pv.data.logs, live: pv.data.live, notes: pv.data.notes, goalieProj: pv.data.goalieProj });
      if (g && kind === "shape") return { post: shapePost({ game: g, roles: pv.data.roles, ratings: pv.data.ratings, skaters: pv.data.skaters, season: base.data.season,
        games: pv.data.meta.seasons[String(base.data.season)]?.games ?? 0, names: new Map([...(pv.data.live?.roster.values() ?? [])].flat().map((p) => [p.id, p.name])) }) };
      return g ? { post: gamePreviewCard(g, getLevel()), reel: previewReel(g) } : { post: null };
    }
    if (kind === "form") {
      if (!base.data || !rows.data || !roster.data) return { post: null };
      const current = new Set(roster.data.filter((r) => r.team === code).map((r) => r.player_id));
      const f = teamForm({ code, teams: base.data.teams, games: base.data.games, xg: base.data.xg, rows: rows.data, current, z: z(), level: getLevel() });
      return { post: f ? formCard(f) : null };
    }
    if (!game) return { post: null };
    return { post: kind === "game" ? teamGameCard(game.d, getLevel(), game.b, platformInfo(platform).format) : breakdownCard(game.b) };
  }), [game, base.data, rows.data, gid, code, kind, platform, pv.data, pid, cmp.data, pa, pbOk, secondGoalie, withForm, formMetric, withDeploy, withShape, ctx.data, pickedGoalie, pickedGames.data, pickedGames.error, roster.data, onRoster.data, teamName, like.data]);
  const post = made.post;

  const { png, err } = usePng(post);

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
        <Text size="sm" c="dimmed">Any team, any game this season.</Text>
        <details>
          <summary style={{ cursor: "pointer", fontSize: 14, fontWeight: 600 }}>What each card is</summary>
          <Text size="sm" c="dimmed" mt={6}><b>Game preview</b>: an upcoming game, with win chances, who's
          injured or scratched and who was called up (injuries come from ESPN's unofficial feed, scratches from the game sheet).{" "}<b>Team game</b>: the score, how often each side wins if the same shots are
          played again, how the chances added up, who was outside his usual range, the goalie and where the season stands. <b>Player breakdown</b>: every player's 5v5 night against his own usual range,
          so you can see whose game was really unusual and whose was noise. <b>10-game form</b>: whose last ten games were really unlike his usual, and whose only looked it. <b>Player comparison</b>: two skaters' ratings side by side, or two goalies' talent and results this season, with who is clearly better and who is too close to call. <b>Team shape by role</b>: both expected lineups for an upcoming game, role by role, against an average NHL team. <b>Player card</b>: one player's season. A skater gets pELO, each rating against average and every game against his usual range; a goalie gets pELO, his talent beside this season's results, and every game against what luck alone gives. <b>Team goalies</b>: everyone who has played in net for a team this season, their talent and results side by side, and who got each game. <b>Players like him</b>: the 30 players most like a young skater at his age, and where their 5v5 offence and defence were two to five years later (a guide, not a forecast). <b>Playoff race</b>: a short video of the team's division, playoff chances day by day since opening night, made in this browser. Team game, Game preview, Player card, Players like him and Playoff race also come as full-screen videos for Reels, and so do the daily Game spotlight, Game preview, Real or grey? and Weekly playoff movers cards above. Drawn by the same renderer as the nightly cards, and always with 90% ranges, whatever the colour key is set to here.</Text>
        </details>
      </div>
      {league}
      {/* wraps onto more lines on a phone (a segmented control this long made the whole page wider than the screen) */}
      <Group gap={6} role="radiogroup" aria-label="Card" onKeyDown={(e) => {
        // radio-group keys: arrows move the choice (and focus), one tab stop for the group
        const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
        if (!step) return;
        e.preventDefault();
        const radios = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]')];
        const at = radios.findIndex((b) => b.getAttribute("aria-checked") === "true");
        const next = radios[(at + step + radios.length) % radios.length];
        next.focus(); next.click();
      }}>
        {[{ value: "game", label: "Team game" }, { value: "breakdown", label: "Player breakdown" }, { value: "form", label: "10-game form" }, { value: "preview", label: "Game preview" }, { value: "shape", label: "Team shape by role" }, { value: "compare", label: "Player comparison" }, { value: "player", label: "Player card" }, { value: "goalies", label: "Team goalies" }, { value: "outlook", label: "Players like him" }, { value: "race", label: "Playoff race (video)" }].map((o) => (
          <Button key={o.value} size="xs" radius="xl" variant={kind === o.value ? "filled" : "default"} role="radio" aria-checked={kind === o.value}
            tabIndex={kind === o.value ? 0 : -1} onClick={() => setKind(o.value as typeof kind)}>{o.label}</Button>
        ))}
      </Group>
      {kind === "player" ? (
        <Group gap="sm" wrap="wrap">
          <Select label="Player" placeholder="Search a skater or goalie" searchable clearable limit={40} w={260} data={cardOptions} value={pa} onChange={setPa} nothingFoundMessage="No player by that name" />
          {!pickedGoalie && <>
          <Switch label="Deployment instead of game by game" checked={withDeploy} onChange={(e) => { setWithDeploy(e.currentTarget.checked); if (e.currentTarget.checked) setWithForm(false); }} mt={28} />
          <Switch label="Form graph instead of game by game" checked={withForm} onChange={(e) => { setWithForm(e.currentTarget.checked); if (e.currentTarget.checked) setWithDeploy(false); }} mt={28} />
          {withForm && <SegmentedControl size="xs" mt={24} value={formMetric} onChange={(v) => setFormMetric(v as FormMetric)} data={[{ value: "share", label: "xG share" }, { value: "ixg", label: "His xG/60" }]} />}
          </>}
        </Group>
      ) : kind === "outlook" ? (
        <Select label="Player" description={`Skaters who were ${AGES[0]} to ${AGES[1]} when the season started`} placeholder="Search a name" searchable clearable limit={40} w={300} data={youngOptions}
          value={youngOptions.some((p) => p.value === pa) ? pa : null} onChange={setPa} nothingFoundMessage="No skater that age by that name" />
      ) : kind === "compare" ? (
        <Group gap="sm" wrap="wrap">
          <Select label="First player" placeholder="Search a name" searchable clearable limit={40} w={260} data={cardOptions} value={pa} onChange={setPa} nothingFoundMessage="No player by that name" />
          <Select label="Second player" placeholder="Search a name" searchable clearable limit={40} w={260} data={secondOptions} value={pbOk} onChange={setPb} nothingFoundMessage={pickedGoalie ? "No goalie by that name" : "No player by that name"} />
          {!pickedGoalie && <Switch label="League shape (offence, defence, net)" description="Same position group only" checked={withShape} onChange={(e) => setWithShape(e.currentTarget.checked)} mt={28} />}
        </Group>
      ) : (
      <Group gap="sm" wrap="wrap">
        <Select label="Team" w={240} searchable allowDeselect={false} value={code} data={teamOptions}
          onChange={(v) => { setTeam(v); setGameId(null); }} />
        {kind === "form" || kind === "race" || kind === "goalies" ? null : kind === "preview" || kind === "shape"
          ? <Select label="Upcoming game" w={300} searchable allowDeselect={false} value={pid != null ? String(pid) : null}
              data={upcoming.map((g) => ({ value: String(g.game_id), label: `${niceDate(g.Date, false)} ${g.Home === teamName ? "vs" : "at"} ${codeName.get(g.Home === teamName ? g.Away : g.Home) ?? ""}` }))}
              onChange={setPreviewId} nothingFoundMessage="No upcoming games" />
          : <Select label="Game" w={300} searchable allowDeselect={false} value={gid != null ? String(gid) : null} data={gameOptions}
              onChange={setGameId} nothingFoundMessage="No games yet" />}
        {kind === "game" && <Switch label="Preliminary (game just finished)" checked={withPrelim} onChange={(e) => setWithPrelim(e.currentTarget.checked)} mt={28} />}
      </Group>
      )}
      {err && <Text size="sm" c="red">{err}</Text>}
      {kind === "race" ? <RaceVideos history={base.data.history} code={code} platform={platform} /> : kind !== "compare" && kind !== "player" && kind !== "outlook" && rows.error ? <LoadError message={rows.error} /> : kind === "outlook" && !post ? (like.error ? <LoadError message={like.error} /> : <Text size="sm" c="dimmed">{!pa || !youngOptions.some((p) => p.value === pa) ? "Pick a young skater."
        : like.data ? "Not enough to match him on yet: he needs 200 5v5 minutes this season or last, and enough past players his age." : "Finding the players most like him…"}</Text>) : kind === "player" && !post ? <Text size="sm" c="dimmed">{pickedRow && (pickedGoalie || !withDeploy) ? "Loading his games…" : !pa || !withDeploy ? "Pick a skater or goalie who has played this season."
        : ctx.error ? "The deployment data couldn't be loaded. Reload the page, or turn Deployment off."
        : !ctx.data || !cmp.data ? "Loading the deployment data…" : "Deployment isn't available for this player. Turn it off to make his card."}</Text> : kind === "compare" && !post ? <Text size="sm" c="dimmed">{pickedGoalie ? (!secondGoalie ? "Pick a second goalie." : pickedGames.error ? "Their games couldn't be loaded. Try again in a moment." : pickedGames.data ? "One of these goalies has no talent rating yet." : "Loading their games…") : withShape && pa && pbOk ? "The league shape needs two forwards or two defensemen with ratings this season. Turn it off to compare any two skaters." : "Pick two skaters or two goalies who have played this season."}</Text> : kind === "goalies" && !post && rows.data && cmp.data ? <Text size="sm" c="dimmed">{rows.data.length ? "No goalie has played for this team yet." : "This team's games couldn't be loaded, or it hasn't played yet."}</Text> : kind === "form" && !post && rows.data && roster.data ? <Text size="sm" c="dimmed">This team hasn't played ten games yet.</Text> : kind === "shape" && !post && (pid == null || pv.data) ? <Text size="sm" c="dimmed">{pid == null ? "This team has no upcoming games in the predictions." : "No rated lineup for this team yet."}</Text> : post ? (
        <div style={{ maxWidth: 760 }}>
          <PostCard title={post.title} badge={<Badge color="gray" variant="light">On demand</Badge>} src={png} width={post.size[0]} height={post.size[1]}
            alt={post.alt} caption={formatCaption(post.parts, platform)} parts={post.parts} platform={platform}
            download={`greyarea-${post.kind}-${post.format}.png`} />
          {kind === "game" && game && <GameReels d={game.d} b={game.b} teams={base.data.teams} parts={post.parts} platform={platform}
            spotlightParts={() => spotlightCaption(game.d, base.data!)} />}
          {made.reel && <Stack gap="xs" mt="md">
            <Title order={3}>Video for Reels</Title>
            <ReelMaker reel={made.reel} title={post.title} file={`greyarea-${post.kind}`} parts={post.parts} platform={platform} />
          </Stack>}
        </div>
      ) : <Loading />}
    </Stack>
  );
}

/** The spotlight card's caption for a game picked by hand. */
function spotlightCaption(d: TeamGame, data: { teams: EloTeam[]; games: EloGame[]; xg: TeamXgGame[]; play: RecordVsPlay[] }): CaptionParts | null {
  const g = data.games.find((x) => x.game_id === d.id), night = g && nightGame(g, data.xg, codeByName(data.teams));
  return night ? spotlight(d.date, night, data.play.find((p) => p.code === night.winner) ?? null, d.shots, "portrait").parts : null;
}

/** The full-screen videos a game can have: the team's side, and the neutral spotlight when the winner was outchanced. */
function GameReels({ d, b, teams, parts, spotlightParts, platform }: {
  d: TeamGame; b: Breakdown; teams: EloTeam[]; parts: CaptionParts; spotlightParts: () => CaptionParts | null; platform: Platform;
}) {
  const [kind, setKind] = useState<ReelKind>("team");
  const canSpot = d.verdict === "stole", which: ReelKind = canSpot ? kind : "team";
  return (
    <Stack gap="xs" mt="md">
      <Title order={3}>Video for Reels</Title>
      {canSpot && <SegmentedControl value={which} onChange={(v) => setKind(v as ReelKind)} aria-label="Which video" style={{ alignSelf: "flex-start" }}
        data={[{ value: "team", label: `${d.team}'s side` }, { value: "spotlight", label: "Game spotlight" }]} />}
      <GameReel d={d} b={b} kind={which} teams={teams} parts={(which === "spotlight" ? spotlightParts() : null) ?? parts} platform={platform} />
    </Stack>
  );
}

/** One game's video. */
function GameReel({ d, b, kind, teams, parts, platform }: { d: TeamGame; b: Breakdown | null; kind: ReelKind; teams: EloTeam[]; parts: CaptionParts; platform: Platform }) {
  const reel = useMemo(() => atLevel(POST_LEVEL, () => {
    const name = (c: string) => teams.find((t) => t.Abbrev === c)?.Team ?? c;
    return gameReel(d, kind, { team: name(d.team), opp: name(d.opp) }, b);
  }), [d, b, kind, teams]);
  if (!reel) return <Text size="sm" c="dimmed">No video for this game yet: its shot-by-shot data isn't published.</Text>;
  return <ReelMaker reel={reel} title={kind === "spotlight" ? "Game spotlight" : `${d.team} game`} file={`greyarea-${kind === "spotlight" ? "spotlight" : d.team}-${d.id}`} parts={parts} platform={platform} />;
}

/** Any full-screen video: its title frame and a button first; once made, the same card as any other post. */
function ReelMaker({ reel, title, file, parts, platform }: { reel: Reel; title: string; file: string; parts: CaptionParts; platform: Platform }) {
  const [still, setStill] = useState<string | null>(null);
  const [video, setVideo] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const run = useRef(0);   // bumped when the game changes or the page closes, which stops a video still being made
  useEffect(() => {
    setVideo(null); setProgress(null); setMsg(null); setStill(null);
    let live = true, url: string | null = null;
    getRenderer().then((r) => {
      if (!live) return;
      url = URL.createObjectURL(new Blob([r.render(reel.frame(0)) as BlobPart], { type: "image/png" }));
      setStill(url);
    }).catch((e: Error) => live && setMsg(`Couldn't draw the image: ${e.message}`));
    return () => { live = false; run.current++; if (url) URL.revokeObjectURL(url); };
  }, [reel]);
  useEffect(() => () => { if (video) URL.revokeObjectURL(video); }, [video]);
  if (video && still) return (
    <PostCard title={title} badge={<Badge color="gray" variant="light">Video</Badge>} src={video} poster={still} width={REEL_W} height={REEL_H} alt={reel.alt}
      caption={formatCaption(parts, platform)} parts={parts} platform={platform} download={`${file}.mp4`} />
  );
  const count = Math.round(reel.seconds * REEL_FPS);
  const make = () => {
    const mine = ++run.current, current = () => run.current === mine;
    setMsg(null); setProgress(0);
    makeVideo({ count, svg: (i) => reel.frame(i / REEL_FPS) }, REEL_W, REEL_H, REEL_FPS, (done) => { if (current()) setProgress(done); }, () => !current()).then(
      (blob) => { if (current()) { setVideo(URL.createObjectURL(blob)); setProgress(null); } },
      (e: Error) => { if (current()) { setProgress(null); setMsg(`Couldn't make the video: ${e.message}`); } });
  };
  return (
    <div className="panel" style={{ padding: 12 }}>
      <Group gap="md" wrap="nowrap" align="center">
        <div style={{ width: 108, flex: "none", aspectRatio: `${REEL_W} / ${REEL_H}` }}>
          {still && <img src={still} alt="The video's first frame" width={108} height={192} style={{ width: "100%", height: "auto", display: "block", border: "1px solid var(--mantine-color-default-border)", borderRadius: 4 }} />}
        </div>
        <div>
          <Text fw={600} ff="heading" size="lg">{title}</Text>
          <Text size="xs" c="dimmed" mb="sm">{REEL_W} × {REEL_H} · {Math.round(reel.seconds)} seconds, no sound</Text>
          <Button onClick={make} loading={progress != null} disabled={!canMakeVideo()}>Make video</Button>
          {progress != null && <Text size="xs" c="dimmed" mt={6} aria-live="polite">{Math.floor((progress / count) * 100)}% done. Keep this page open.</Text>}
          {!canMakeVideo() && <Text size="xs" c="dimmed" mt={6}>This browser can't make videos. Recent Chrome, Edge or Safari (iPhone included) can.</Text>}
          {msg && <Text size="xs" c="dimmed" mt={6}>{msg}</Text>}
        </div>
      </Group>
    </div>
  );
}

/** The scheduled spotlight's video. The card is drawn at build time, so the game's data is loaded here when asked for. */
function SpotlightReel({ gameId, parts, platform }: { gameId: number; parts: CaptionParts; platform: Platform }) {
  const data = useLoad(`spotlight-reel-${gameId}`, async () => {
    const season = (await loadJson<Meta>("meta.json")).current_season;
    const [teams, games, xg, shots, info] = await Promise.all([loadTeamElo(), loadCsv<EloGame>("elo_games.csv"), loadCsv<TeamXgGame>(`team_xg_${season}.csv`),
      loadCsv<ShotRow>(`games/${season}/${gameId}.csv`), loadCsv<PlayerInfo>("player_info.csv").catch(() => [] as PlayerInfo[])]);
    const g = games.find((x) => x.game_id === gameId);
    if (!g) return null;
    const code = codeByName(teams).get(g["Home Score"] > g["Away Score"] ? g.Home : g.Away) ?? "";
    return { teams, d: teamGame({ gameId, code, teams, games, xg, rows: [], play: [], history: [], shots, names: new Map(info.map((p) => [p.player_id, p.name ?? ""])) }) };
  });
  if (data.error) return <LoadError message={data.error} />;
  if (!data.data) return <Loading />;
  if (!data.data.d) return null;
  return <GameReel d={data.data.d} b={null} kind="spotlight" teams={data.data.teams} parts={parts} platform={platform} />;
}

/** The weekly Real or grey? video, from the same nightly files as its card. */
function RealOrGreyReel({ through, parts, platform }: { through: string; parts: CaptionParts; platform: Platform }) {
  const data = useLoad("real-or-grey-reel", async () => {
    const season = (await loadJson<Meta>("meta.json")).current_season;
    const [teams, xg] = await Promise.all([loadTeamElo(), loadCsv<TeamXgGame>(`team_xg_${season}.csv`)]);
    return { teams, xg };
  });
  const reel = useMemo(() => atLevel(POST_LEVEL, () => (data.data ? realOrGreyReel(through, realOrGrey(data.data.teams, data.data.xg).teams, getLevel()) : null)), [data.data, through]);
  if (data.error) return <LoadError message={data.error} />;
  if (!data.data) return <Loading />;
  return reel && <ReelMaker reel={reel} title="Real or grey?" file={`greyarea-real-or-grey-${through}`} parts={parts} platform={platform} />;
}

/** The weekly playoff movers video: the same ten teams as the card. */
function MoversReel({ through, parts, platform }: { through: string; parts: CaptionParts; platform: Platform }) {
  const data = useLoad("movers-reel", () => loadCsv<SimSnapshot>("elo_simulation_history.csv"));
  const reel = useMemo(() => {
    const history = (data.data ?? []).filter((h) => String(h.Date) <= through);
    return data.data ? moversReel(history, movers(history, 7, 5)) : null;
  }, [data.data, through]);
  if (data.error) return <LoadError message={data.error} />;
  if (!data.data) return <Loading />;
  return reel && <ReelMaker reel={reel} title="Weekly playoff movers" file={`greyarea-movers-${through}`} parts={parts} platform={platform} />;
}

/** The PWHL's scheduled spotlight and movers as videos. */
function PwhlDailyReel({ gameId, parts, platform }: { /** null = the weekly movers */ gameId: number | null; parts: CaptionParts; platform: Platform }) {
  const data = usePwhl(), detail = usePwhlGame(gameId ? String(gameId) : null), d = data.data;
  const f = useMemo(() => atLevel(POST_LEVEL, () => {
    if (!d) return null;
    if (gameId == null) return pwhlMoversFilm(d, parts);
    const g = d.games.find((x) => x.id === gameId);
    return g && detail.data?.id === gameId ? pwhlGameFilms(d, { rows: [], st: [], stp: [] }, detail.data, g, g.home, parts).find((x) => x.file.includes("spotlight")) ?? null : null;
  }), [d, detail.data, gameId, parts]);
  if (data.error || detail.error) return <LoadError message={(data.error ?? detail.error)!} />;
  return f ? <ReelMaker {...f} parts={parts} platform={platform} /> : !d || (gameId != null && !detail.data) ? <Loading /> : null;
}

/** The day's featured game as a video, found by its two teams and its day. */
function PregameReel({ teams: [away, home], date, parts, platform }: { teams: string[]; date: string; parts: CaptionParts; platform: Platform }) {
  const data = useLoad(`pregame-reel-${date}-${away}-${home}`, async () => {
    const season = (await loadJson<Meta>("meta.json")).current_season;
    const [teams, xg, preds, inputs] = await Promise.all([loadTeamElo(), loadCsv<TeamXgGame>(`team_xg_${season}.csv`), loadCsv<EloPrediction>("elo_predictions.csv"), loadPreviewInputs(season, [away, home])]);
    const code = codeByName(teams), p = preds.find((x) => x.Date === date && code.get(x.Away) === away && code.get(x.Home) === home);
    return { teams, xg, preds, inputs, id: p?.game_id ?? null };
  });
  const reel = useMemo(() => atLevel(POST_LEVEL, () => {
    const d = data.data;
    const g = d && d.id != null ? gamePreview({ gameId: d.id, pred: d.preds, teams: d.teams as never, play: realOrGrey(d.teams, d.xg).teams, teamGames: d.xg, ...d.inputs }) : null;
    return g && previewReel(g);
  }), [data.data]);
  if (data.error) return <LoadError message={data.error} />;
  if (!data.data) return <Loading />;
  if (!reel) return <Text size="sm" c="dimmed">No video: this game is no longer in the upcoming predictions.</Text>;
  return <ReelMaker reel={reel} title={`${away} at ${home} preview`} file={`greyarea-preview-${data.data.id}`} parts={parts} platform={platform} />;
}

/** The playoff race in the two shapes: full screen for Reels, 4:5 for a feed. Instagram starts on the first. */
function RaceVideos({ history, code, platform }: { history: RaceRow[]; code: string; platform: Platform }) {
  const [shape, setShape] = useState<"reel" | "feed" | null>(null);
  const which = shape ?? (platform === "instagram" ? "reel" : "feed");
  const race = useMemo(() => raceData(history, code), [history, code]);
  const reel = useMemo(() => (race ? raceReel(race) : null), [race]);
  return (
    <Stack gap="xs">
      <SegmentedControl value={which} onChange={(v) => setShape(v as "reel" | "feed")} aria-label="Video shape" style={{ alignSelf: "flex-start" }}
        data={[{ value: "reel", label: "Full screen (Reels)" }, { value: "feed", label: "4:5 (feed)" }]} />
      {which === "reel" && race && reel
        ? <div style={{ maxWidth: 760 }}><ReelMaker reel={reel} title={`${race.division} playoff race`} file={`greyarea-playoff-race-${code}`} parts={raceCaption(race).parts} platform={platform} /></div>
        : <RaceMaker history={history} code={code} platform={platform} />}
    </Stack>
  );
}

/** The playoff-race video for one team's division: a still of the last frame first, the video once asked for. */
function RaceMaker({ history, code, platform }: { history: RaceRow[]; code: string; platform: Platform }) {
  const race = useMemo(() => raceData(history, code), [history, code]);
  const [still, setStill] = useState<string | null>(null);
  const [video, setVideo] = useState<{ url: string; file: File } | null>(null);
  const [progress, setProgress] = useState<[number, number] | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const run = useRef(0);   // bumped when the team changes, so a video still being made for the old one is dropped
  useEffect(() => {
    run.current++;
    setVideo(null); setProgress(null); setMsg(null); setStill(null);
    if (!race) return;
    let live = true, url: string | null = null;
    getRenderer().then((r) => {
      if (!live) return;
      url = URL.createObjectURL(new Blob([r.render(raceFrame(race, race.dates.length - 1)) as BlobPart], { type: "image/png" }));
      setStill(url);
    }).catch((e: Error) => live && setMsg(`Couldn't draw the image: ${e.message}`));
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
  }, [race]);
  useEffect(() => () => { if (video) URL.revokeObjectURL(video.url); }, [video]);
  if (!race) return <Text size="sm" c="dimmed">No playoff-chance history for this team yet.</Text>;
  const { parts, alt } = raceCaption(race);
  const caption = formatCaption(parts, platform), info = platformInfo(platform), n = captionLength(caption, platform);
  const frames = raceFrames(race), name = `greyarea-playoff-race-${code}.mp4`;
  const make = () => {
    const mine = ++run.current, current = () => run.current === mine;
    setMsg(null); setProgress([0, frames.length]);
    makeVideo({ count: frames.length, svg: (i) => raceFrame(race, frames[i]) }, RACE_W, RACE_H, RACE_FPS, (d, t) => { if (current()) setProgress([d, t]); }).then((blob) => {
      if (!current()) return;
      setVideo({ url: URL.createObjectURL(blob), file: new File([blob], name, { type: "video/mp4" }) });
      setProgress(null);
    }, (e: Error) => { if (current()) { setProgress(null); setMsg(`Couldn't make the video: ${e.message}`); } });
  };
  const canShare = !!video && typeof navigator !== "undefined" && !!navigator.canShare?.({ files: [video.file] });
  const share = () => {
    if (!video) return;
    navigator.clipboard?.writeText(caption).catch(() => {});
    navigator.share({ files: [video.file], text: caption, title: `${race.division} playoff race` }).then(
      () => setMsg("Shared. The caption is also on your clipboard if the app left it out."),
      (e: Error) => { if (e.name !== "AbortError") setMsg(`Couldn't share: ${e.message}`); });
  };
  const secs = Math.round(frames.length / RACE_FPS);
  return (
    <div className="panel" style={{ padding: 12, maxWidth: 760 }}>
      <Group justify="space-between" mb={8} wrap="nowrap">
        <Text fw={600} ff="heading" size="lg">{race.division} playoff race</Text>
        <Badge color="gray" variant="light">On demand · video</Badge>
      </Group>
      {video ? <video src={video.url} controls playsInline muted loop autoPlay
          style={{ width: "100%", height: "auto", display: "block", border: "1px solid var(--mantine-color-default-border)", borderRadius: 4 }} />
        : still ? <img src={still} alt={alt} width={RACE_W} height={RACE_H} style={{ width: "100%", height: "auto", display: "block", border: "1px solid var(--mantine-color-default-border)", borderRadius: 4 }} />
        : <div style={{ aspectRatio: `${RACE_W} / ${RACE_H}` }}><Loading /></div>}
      <Text size="xs" c="dimmed" mt={4}>{RACE_W} × {RACE_H} · portrait · MP4, {secs} seconds{video ? "" : " · the still is the last frame"}</Text>
      <Textarea label={`Caption for ${info.label}`} value={caption} readOnly autosize minRows={3} mt="sm"
        description={<span style={{ color: n > info.limit ? "var(--mantine-color-red-7)" : undefined }}>{n} / {info.limit}{platform === "x" ? " (X's count)" : ""} · {info.note}</span>} />
      <Textarea label="Alt text" value={alt} readOnly autosize minRows={2} mt="xs" />
      <Group gap="xs" mt="sm">
        {!video && <Button size="xs" onClick={make} loading={!!progress} disabled={!canMakeVideo()}>Make video</Button>}
        {canShare && <Button size="xs" leftSection={<IconShare size={14} />} onClick={share}>Share to {info.label}…</Button>}
        {video && <Button component="a" href={video.url} download={name} size="xs" variant={canShare ? "light" : "filled"}>Download video</Button>}
        <CopyButton value={caption}>
          {({ copied, copy }) => <Button size="xs" variant="light" onClick={copy}>{copied ? "Caption copied" : "Copy caption"}</Button>}
        </CopyButton>
        <CopyButton value={alt}>
          {({ copied, copy }) => <Button size="xs" variant="light" onClick={copy}>{copied ? "Alt text copied" : "Copy alt text"}</Button>}
        </CopyButton>
      </Group>
      {progress && <Text size="xs" c="dimmed" mt={6}>Drawing frame {progress[0]} of {progress[1]}…</Text>}
      {!canMakeVideo() && <Text size="xs" c="dimmed" mt={6}>This browser can't make videos. Recent Chrome, Edge or Safari (iPhone included) can.</Text>}
      {msg && <Text size="xs" c="dimmed" mt={6}>{msg}</Text>}
    </div>
  );
}

/** Cards that explain one stat or idea each. Not tied to a night, never scheduled: posted by hand. Their videos are in the Videos section. */
function ExplainerCards({ platform }: { platform: Platform }) {
  const phone = usePhone();
  const [open, setOpen] = useState<string | null>(null);
  const [show, setShow] = useState(false);
  return (
    <details onToggle={(e) => setShow(e.currentTarget.open)}>
      <summary style={{ cursor: "pointer" }}><Title order={2} component="span">Explainer cards</Title> <Text span size="sm" c="dimmed">{EXPLAINERS_ALL.length} pictures</Text></summary>
      {show && (
        <Stack gap="sm" mt="xs">
          <Text size="sm" c="dimmed">{EXPLAINER_NOTE}</Text>
          <SimpleGrid cols={{ base: 1, lg: 2 }} spacing={phone ? "xs" : "lg"}>
            {EXPLAINERS_ALL.map((e) => {
              const caption = formatCaption(e.parts, platform);
              if (phone && open !== e.key) return <PostRow key={e.key} title={e.title} badge={null} src={explainerImage(e.key, "portrait").src} caption={caption} platform={platform} onOpen={() => setOpen(e.key)} />;
              return <PostCard key={e.key} title={e.title} badge={null} {...explainerImage(e.key, platformInfo(platform).format === "landscape" ? "landscape" : "portrait")} alt={e.alt}
                caption={caption} parts={e.parts} platform={platform} download={`greyarea-${e.key}.png`} onClose={phone ? () => setOpen(null) : undefined} />;
            })}
          </SimpleGrid>
        </Stack>
      )}
    </details>
  );
}
const EXPLAINERS_ALL = [INTRO_POST, ...EXPLAINER_POSTS];
const EXPLAINER_NOTE = "One stat or idea each, for any day. They are never on the schedule. In order, each builds on the ones before. Numbers run through Dec 22, 2026.";

/** One group of videos: a heading that folds. Nothing inside loads until it is open. */
function VideoGroup({ title, note, start = false, children }: { title: string; note: string; start?: boolean; children: () => React.ReactNode }) {
  const [show, setShow] = useState(start);
  const phone = usePhone();
  return (
    <details open={show} onToggle={(e) => setShow(e.currentTarget.open)}>
      <summary style={{ cursor: "pointer" }}><Title order={3} component="span">{title}</Title> <Text span size="sm" c="dimmed">{note}</Text></summary>
      {show && <SimpleGrid cols={{ base: 1, lg: 2 }} spacing={phone ? "xs" : "lg"} mt="xs">{children()}</SimpleGrid>}
    </details>
  );
}

/** Every video that can be shared from this page, except the ones for a game or team picked in Make a post. All posted by hand. */
function Videos({ platform, manifest }: { platform: Platform; manifest: Manifest | null | undefined }) {
  const phone = usePhone();
  const [open, setOpen] = useState<string | null>(null);
  const ready = REEL_POSTS.filter((r) => !isPast(r)), past = REEL_POSTS.filter((r) => isPast(r));
  const film = (r: ReelPost) => {
    const caption = formatCaption(r.parts, platform), video = reelVideo(r.key);
    const badge = r.when ? <Badge color="gray" variant="light" style={{ textTransform: "none" }}>{r.when}</Badge> : null;
    if (phone && open !== r.key) return <PostRow key={r.key} title={r.title} badge={badge} src={video.poster} caption={caption} platform={platform} onOpen={() => setOpen(r.key)} />;
    return (
      <Stack key={r.key} gap={6}>
        {r.check && <Text size="sm"><b>Check first:</b> {r.check}</Text>}
        <PostCard title={r.title} badge={phone ? null : badge} {...video} sound alt={`Video, ${Math.round(r.seconds)} seconds. ${r.alt}`} caption={caption} parts={r.parts}
          platform={platform} download={`greyarea-${r.key}.mp4`} onClose={phone ? () => setOpen(null) : undefined} />
      </Stack>
    );
  };
  const explainer = (e: (typeof EXPLAINERS_ALL)[number]) => {
    const caption = formatCaption(e.parts, platform), id = `explainer-${e.key}`;
    if (phone && open !== id) return <PostRow key={id} title={e.title} badge={null} src={explainerImage(e.key, "portrait").src} caption={caption} platform={platform} onOpen={() => setOpen(id)} />;
    return <PostCard key={id} title={e.title} badge={null} {...explainerVideo(e.key, platform === "instagram")} alt={videoAlt(e)} caption={caption} parts={e.parts}
      platform={platform} download={`greyarea-${e.key}.mp4`} onClose={phone ? () => setOpen(null) : undefined} />;
  };
  const daily = manifest ? manifest.items.map((p) => dailyVideo(p, manifest, platform)).filter((v) => v != null) : [];
  return (
    <Stack gap="md">
      <div>
        <Title order={2}>Videos</Title>
        {platform === "instagram" && (
          <Text size="sm" c="dimmed" mt={4}>
            In Instagram, choose <b>Reel</b>, then check the preview is the full tall picture before sharing. If it is square, pinch out or tap the expand arrows. Paste the caption: Instagram drops shared text.
          </Text>
        )}
      </div>
      {[...new Set(ready.map((r) => r.group))].map((name) => {
        const these = ready.filter((r) => r.group === name);
        return <VideoGroup key={name} title={name} note={`${these.length} ready, in posting order`} start>{() => these.map(film)}</VideoGroup>;
      })}
      {daily.length > 0 && <VideoGroup title="From the latest cards" note={`${daily.length} to make here, about 15 seconds each`}>{() => daily}</VideoGroup>}
      <VideoGroup title="Explainers" note={`${EXPLAINERS_ALL.length} ready, for any day`}>{() => EXPLAINERS_ALL.map(explainer)}</VideoGroup>
      {past.length > 0 && <VideoGroup title="Past their date" note={String(past.length)}>{() => past.map(film)}</VideoGroup>}
      <Text size="sm" c="dimmed">For a video of any other game, a player or the playoff race, <Anchor href="#make" size="sm">pick it in Make a post ↓</Anchor></Text>
    </Stack>
  );
}

/** The video that goes with one of the day's cards, or null if it has none. */
function dailyVideo(p: PostItem, m: Manifest, platform: Platform): React.ReactElement | null {
  if (!p.parts) return null;
  const spotId = p.kind === "spotlight" ? Number(/game\/(\d+)/.exec(p.parts.link ?? "")?.[1]) || null : null;
  const women = p.kind === "pwhl-spotlight" ? Number(/game\/(\d+)/.exec(p.parts.link ?? "")?.[1]) || null : null;
  return women || p.kind === "pwhl-movers" ? <PwhlDailyReel key={p.kind} gameId={women} parts={p.parts} platform={platform} />
    : spotId ? <SpotlightReel key={p.kind} gameId={spotId} parts={p.parts} platform={platform} />
    : p.kind === "real-or-grey" ? <RealOrGreyReel key={p.kind} through={m.through} parts={p.parts} platform={platform} />
    : p.kind === "movers" ? <MoversReel key={p.kind} through={m.through} parts={p.parts} platform={platform} />
    : p.kind === "pregame" && p.parts.teams?.length === 2 ? <PregameReel key={p.kind} teams={p.parts.teams} date={m.post_day} parts={p.parts} platform={platform} /> : null;
}

/** Not linked from the menu: the day's post cards for review, plus a maker for one-off posts. */
export default function Posts() {
  const [platform, setPlatform] = usePlatform();
  const phone = usePhone();
  const [openKind, setOpenKind] = useState<string | null>(null);   // phone: the one card that is open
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
          {data.data ? <>Built from games through {niceDate(data.data.through)}, to go out {niceDate(data.data.post_day)}. {data.data.items.length} cards, {data.data.items.filter((i) => i.due).length} due today. </> : null}
          <Anchor href="#make" size="sm">Make a post for any team's game ↓</Anchor>
        </Text>
        <details>
          <summary style={{ cursor: "pointer", fontSize: 14, fontWeight: 600 }}>How this works</summary>
          <Text size="sm" c="dimmed" mt={6}>
            Cards marked "Due today" are on the schedule for that day; the others are ready if you want them. Check each card,
            then download the image and copy the caption and alt text. Pick where you're posting: X, Bluesky, Threads and
            Instagram get 4:5 portrait images, Discord gets 16:9 landscape, and each caption is cut to fit that platform's limit
            (lowest-priority lines go first). "Your line" adds a line of your own that always stays, so a platform drops data lines to make room for it.
            On a phone, <b>Share</b> sends the image and caption straight to the X, Threads or Instagram app (posting by hand is free; Bluesky and X post automatically after you approve). This page isn't in the menu or search results.
          </Text>
        </details>
      </div>
      <div style={{ position: "sticky", top: 52, zIndex: 5, background: "var(--mantine-color-body)", padding: "6px 0" }}>
        <Group gap="sm" align="center" wrap="nowrap">
          <Text size="sm" fw={600} visibleFrom="sm">Posting to</Text>
          <SegmentedControl value={platform} onChange={(v) => setPlatform(v as Platform)} aria-label="Platform" fullWidth={phone} size={phone ? "sm" : "md"}
            style={phone ? { flex: 1 } : undefined} data={PLATFORMS.map((p) => ({ value: p.value, label: p.label }))} />
          <Text size="xs" c="dimmed" visibleFrom="sm">{platformInfo(platform).format === "portrait" ? "4:5 portrait images (1080 × 1350)" : "16:9 landscape images (1200 × 675)"}</Text>
        </Group>
      </div>
      <Videos platform={platform} manifest={data.data} />
      <Title order={2} mb="calc(-1 * var(--mantine-spacing-lg))">Cards</Title>
      {data.error ? <LoadError message={data.error} /> : !data.data ? <Loading /> : (() => {
        const items = [...data.data.items].sort((a, b) => Number(b.due) - Number(a.due));
        const card = (p: PostItem, asRow: boolean) => {
          const img = pick(p.images, platform);
          if (!img) return null;
          const src = `/posts/${img.file}?v=${encodeURIComponent(data.data!.built)}`;
          const badge = p.due ? <Badge variant="filled">Due today</Badge> : <Badge color="gray" variant="light">{p.why}</Badge>;
          if (asRow && openKind !== p.kind) return <PostRow key={p.kind} title={p.title} badge={p.due ? <Badge variant="filled" size="sm">Due</Badge> : null} src={src} caption={p.captions[platform]} platform={platform} onOpen={() => setOpenKind(p.kind)} />;
          return (
            <PostCard key={p.kind} title={p.title} src={src} width={img.width} height={img.height} alt={p.alt}
              caption={p.captions[platform]} parts={p.parts} platform={platform} onClose={asRow ? () => setOpenKind(null) : undefined}
              download={`greyarea-${img.file.replace(/\.png$/, "")}-${data.data!.post_day}.png`} badge={badge} />
          );
        };
        if (!phone) return <SimpleGrid cols={{ base: 1, lg: 2 }} spacing="lg">{items.map((p) => card(p, false))}</SimpleGrid>;
        const due = items.filter((p) => p.due), rest = items.filter((p) => !p.due);
        return (
          <Stack gap="xs">
            {due.length > 0 && <Text size="xs" fw={700} c="dimmed" ff="heading" style={{ letterSpacing: "0.08em" }}>DUE TODAY</Text>}
            {due.map((p) => card(p, true))}
            {rest.length > 0 && <Text size="xs" fw={700} c="dimmed" ff="heading" mt="xs" style={{ letterSpacing: "0.08em" }}>{due.length ? "READY IF YOU WANT THEM" : "READY"}</Text>}
            {rest.map((p) => card(p, true))}
          </Stack>
        );
      })()}
      <ExplainerCards platform={platform} />
      <Maker platform={platform} />
    </Stack>
  );
}
