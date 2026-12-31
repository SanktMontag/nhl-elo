import { Goals, TeamChip } from "../components/TeamStripe";
import { useZoomPan } from "../lib/useZoomPan";
import { ZoomBar } from "../components/ZoomControls";
import { Anchor, Group, SimpleGrid, Stack, Table, Text, Title } from "@mantine/core";
import { useElementSize } from "@mantine/hooks";
import { IconArrowLeft } from "@tabler/icons-react";
import { useId, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import { loadCsv, useLoad, useMeta, type GameRow, type PlayerInfo, type RatingRow } from "../data";
import { fmt, niceDate, useConfidence, z } from "../format";
import { NightKey, NightPanel } from "../components/NightPanel";
import { PowerPlayPanels, SpecialTeams } from "../components/SpecialTeams";
import { useBase, usePronoun } from "../components/League";
import type { StpRow, StRow } from "../lib/specialTeams";
import { breakdown, type Tuning } from "../lib/posts/breakdown";
import { PageTitle } from "../lib/usePageTitle";
import { LoadError, Loading } from "../components/States";
import { EloCard, hasParts } from "../components/EloParts";
import { Answer, KeyLine } from "../components/Answer";
import { CLEAR_WORDS, isUpset, nightGame } from "../lib/overview";
import { codeByName, type EloPrediction, type EloTeam, type TeamXgGame } from "../lib/teams";
import type { EloGame } from "./Games";
import UpcomingGame from "./UpcomingGame";
import { Th } from "../components/HeadTip";
import { GameShotMap } from "../components/GameShotMap";

export interface Shot { period: number; t: number; team: string; shooter: number | null; goalie: number | null; result: "G" | "S" | "M"; shot_type: string; x: number; y: number; state: string; xg: number; xg_flurry: number }

/** Whether the two sides' expected goals differ as shown; if not, the keys don't claim the strong colour means more. */
const xgDiffers = (shots: Shot[], A: string, H: string) => {
  const total = (tm: string) => shots.reduce((t, s) => (s.team === tm ? t + s.xg_flurry : t), 0).toFixed(1);
  return total(A) !== total(H);
};

/** Line and circle colours for one game: strong for the side with more expected goals, grey for the other. */
function gameColours(shots: Shot[], A: string, H: string): Record<string, string> {
  const total = (tm: string) => shots.reduce((t, s) => (s.team === tm ? t + s.xg_flurry : t), 0);
  // level totals as shown (one decimal): the away side takes grey only to tell the two apart, and the key says level
  const away = total(A), home = total(H), awayMore = away > home && away.toFixed(1) !== home.toFixed(1);
  return { [A]: awayMore ? "var(--chart-more)" : "var(--chart-less)", [H]: awayMore ? "var(--chart-less)" : "var(--chart-more)" };
}
const clock = (t: number) => {
  const p = Math.floor(t / 1200) + 1, s = t - (p - 1) * 1200;
  return `${p <= 3 ? `P${p}` : "OT"} ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

export default function Game() {
  const id = Number(useParams().id);
  const meta = useMeta();
  const level = useConfidence();
  const season = meta.data ? String(meta.data.current_season) : "";
  const data = useLoad(`game-${id}-${season}`, async () => {
    if (!season) return null;
    const [games, teamRatings, info] = await Promise.all([loadCsv<EloGame>("elo_games.csv"), loadCsv<EloTeam>("elo_ratings.csv"), loadCsv<PlayerInfo>("player_info.csv")]);
    const g = games.find((x) => x.game_id === id) ?? null;
    const code = codeByName(teamRatings);
    const upcoming = g ? null : (await loadCsv<EloPrediction>("elo_predictions.csv").catch(() => [] as EloPrediction[])).find((x) => x.game_id === id) ?? null;
    if (!g) return { g, upcoming, code, shots: [] as Shot[], rows: [] as GameRow[], all: [] as GameRow[], ratings: [] as RatingRow[], names: new Map<number, string>(), txg: [] as TeamXgGame[] };
    const [shots, a, h, ratings, txg] = await Promise.all([
      loadCsv<Shot>(`games/${season}/${id}.csv`).catch(() => [] as Shot[]),
      loadCsv<GameRow>(`games_${season}_${code.get(g.Away)}.csv`).catch(() => [] as GameRow[]),
      loadCsv<GameRow>(`games_${season}_${code.get(g.Home)}.csv`).catch(() => [] as GameRow[]),
      loadCsv<RatingRow>("ratings.csv").then((r) => r.filter((x) => String(x.season) === season)).catch(() => [] as RatingRow[]),
      loadCsv<TeamXgGame>(`team_xg_${season}.csv`).then((r) => r.filter((x) => x.game_id === id)).catch(() => [] as TeamXgGame[]),
    ]);
    return { g, upcoming: null as EloPrediction | null, code, shots, rows: [...a, ...h].filter((r) => r.game_id === id), all: [...a, ...h], ratings, names: new Map(info.map((p) => [p.player_id, p.name ?? String(p.player_id)])), txg };
  });
  if (meta.error || data.error) return <LoadError message={(meta.error ?? data.error)!} />;
  if (!meta.data || !data.data) return <Loading />;
  const { g, upcoming, code, shots, rows, all, ratings, names, txg } = data.data;
  if (!g && upcoming) return <UpcomingGame pred={upcoming} />;
  if (!g) return <Stack><PageTitle name="Game not found" /><Title order={1}>Game not found</Title><Text>No regular-season game {id} this season. <Anchor component={Link} to="/games">See all games</Anchor>.</Text></Stack>;
  const A = code.get(g.Away) ?? g.Away, H = code.get(g.Home) ?? g.Home;
  const homeWon = g["Home Score"] > g["Away Score"];
  const xg = (team: string, five = false) => shots.filter((s) => s.team === team && (!five || s.state === "EV")).reduce((t, s) => t + s.xg_flurry, 0);
  const chance = homeWon ? g["Home Win %"] : 100 - g["Home Win %"];

  return (
    <Stack gap="md">
      <Anchor component={Link} to={`/games?day=${g.Date}`} size="sm"><Group gap={4}><IconArrowLeft size={14} />Games</Group></Anchor>
      <div>
        <PageTitle name={`${A} ${g["Away Score"]}–${g["Home Score"]} ${H}, ${niceDate(g.Date)}`} />
        <Title order={1}>
          <TeamChip code={A} to />{" "}
          <span className="num"><Goals n={g["Away Score"]} won={!homeWon} />–<Goals n={g["Home Score"]} won={homeWon} /></span>{" "}
          <TeamChip code={H} home to />
          {(g.Outcome === "OT" || g.Outcome === "SO") && <Text span c="dimmed" fz="lg"> {g.Outcome}</Text>}
        </Title>
        <Text c="dimmed" size="sm">{g.Away} at {g.Home} · {niceDate(g.Date)}</Text>
      </div>
      {(() => {
        const ng = nightGame(g, txg, code);
        const winName = homeWon ? g.Home : g.Away;
        const ax = shots.length ? xg(A) : ng.awayXg, hx = shots.length ? xg(H) : ng.homeXg;
        const title = ng.verdict === "earned" ? `${winName} carried the play` : ng.verdict === "stole" ? `${winName} won against the play` : ng.verdict === "coin flip" ? "Close on the chances" : `${winName} won`;
        const winGain = Math.abs(g["Home Delta"]);
        return (
          <Answer title={`${title}${ax != null && hx != null ? `, ${fmt(homeWon ? hx : ax, 1)}–${fmt(homeWon ? ax : hx, 1)} in xG` : ""}.`}
            sub={`${isUpset(chance / 100) ? "An upset: " : ""}${homeWon ? H : A} had a ${Math.round(chance)}% chance going in. ELO ${homeWon ? H : A} +${winGain.toFixed(1)}, ${homeWon ? A : H} −${winGain.toFixed(1)}.${shots.length ? ` Shots ${shots.filter((s) => s.team === A && s.result !== "M").length}–${shots.filter((s) => s.team === H && s.result !== "M").length}; even-strength xG ${fmt(xg(A, true), 1)}–${fmt(xg(H, true), 1)}.` : ""}`}>
            <KeyLine items={[["Carried play", `the winner wins ${CLEAR_WORDS}+ replays of these chances`], ["Close", "neither side does"]]} />
          </Answer>
        );
      })()}
      <div>
        <Title order={3} mb={6}>What it did to ELO</Title>
        <EloCard team={H} after={g["Home ELO Post"]} chance={g["Home Win %"]}
          total={g["Home Delta"]} result={g["Home Result Delta"]} xg={g["Home xG Delta"]}
          resultSub={`${H} ${homeWon ? "won" : "lost"} ${g["Home Score"]}–${g["Away Score"]}${g.Outcome === "OT" || g.Outcome === "SO" ? ` (${g.Outcome})` : ""}`}
          chancesSub={shots.length ? `xG ${H} ${fmt(xg(H), 1)}, ${A} ${fmt(xg(A), 1)}` : "Expected goals"} />
        <Text size="xs" c="dimmed" mt={4}>
          {hasParts(g["Home Result Delta"], g["Home xG Delta"]) && "Each part against what was expected before the game. "}
          {A} (now {g["Away ELO Post"]}) gets the exact reverse.
        </Text>
      </div>
      {!shots.length ? <Text size="sm" c="dimmed">Shot data for this game isn't published yet; it arrives with the nightly update.</Text> : (
        <>
          <div>
            <Title order={3} mb={6}>How the chances added up</Title>
            <XgFlow shots={shots} A={A} H={H} names={names} />
          </div>
          <div>
            <Title order={3} mb={6}>Shot map</Title>
            <GameShotMap A={A} H={H} note="Locations are as recorded by the NHL."
              shots={shots.map((s) => ({ team: s.team, x: s.x, y: s.y, xg: s.xg, goal: s.result === "G", ev: s.state === "EV",
                label: `${clock(s.t)} · ${s.shooter ? names.get(s.shooter) ?? s.shooter : "–"} · ${s.shot_type}${s.state !== "EV" ? ` · ${s.state}` : ""}` }))} />
          </div>
        </>
      )}
      <SpecialTeams season={season} gameId={g.game_id} A={A} H={H} shots={shots} level={level}
        goals={{ a: g["Away Score"] - (g.Outcome === "SO" && !homeWon ? 1 : 0), h: g["Home Score"] - (g.Outcome === "SO" && homeWon ? 1 : 0) }} />
      {rows.length > 0 && <TopPlayers rows={rows} A={A} H={H} />}
      {rows.length > 0 && <Night g={g} A={A} H={H} all={all} ratings={ratings} level={level} season={season} />}
    </Stack>
  );
}

export function XgFlow({ shots, A, H, names, onGoal = false }: { shots: Shot[]; A: string; H: string; names: Map<number, string>; /** shots on goal only (PWHL) */ onGoal?: boolean }) {
  const { ref, width } = useElementSize();
  const [hover, setHover] = useState<number | null>(null);
  const live = useRef<[number, number]>([0, 1]);
  const end = Math.max(3600, ...shots.map((s) => s.t + 1));
  const colours = gameColours(shots, A, H);
  const series = [A, H].map((tm) => {
    let c = 0;
    const pts = [{ t: 0, v: 0, s: null as Shot | null }];
    for (const s of shots.filter((x) => x.team === tm)) { c += s.xg_flurry; pts.push({ t: s.t, v: c, s }); }
    pts.push({ t: end, v: c, s: null });
    return { tm, pts, color: colours[tm] };
  });
  const top = Math.max(1, ...series.map((s) => s.pts[s.pts.length - 1].v)) * 1.1;
  const W = Math.max(width, 280), H0 = 220, padL = 30, padR = 40, padT = 10, padB = 22;
  const zoomId = useId().replace(/:/g, "");
  const pickT = (t: number) => {
    let best = -1, bd = Infinity;
    shots.forEach((s, i) => { const d = Math.abs(s.t - t); if (d < bd) { bd = d; best = i; } });
    setHover(bd < (live.current[1] - live.current[0]) / 40 ? best : null);
  };
  const zp = useZoomPan({ domain: [0, end], minSpan: 120, W, padL, padR, resetKey: shots.length, onHover: pickT, onTap: pickT });
  const [va, vb] = zp.view;
  live.current = zp.view;
  const inView = (x: number) => x >= padL - 0.5 && x <= W - padR + 0.5;
  const X = (t: number) => padL + ((t - va) / Math.max(vb - va, 1e-6)) * (W - padL - padR);
  const Y = (v: number) => padT + (1 - v / top) * (H0 - padT - padB);
  const step = (pts: { t: number; v: number }[]) => pts.map((p, i) => i ? `H${X(p.t).toFixed(1)}V${Y(p.v).toFixed(1)}` : `M${X(p.t).toFixed(1)},${Y(p.v).toFixed(1)}`).join("");
  const goals = shots.filter((s) => s.result === "G");
  const hv = hover != null ? shots[hover] : null;
  const ends = series.map((s) => ({ tm: s.tm, y: Y(s.pts[s.pts.length - 1].v) + 4, color: s.color })).sort((a, b) => a.y - b.y);
  if (ends.length === 2 && ends[1].y - ends[0].y < 12) ends[1].y = ends[0].y + 12;
  const ticks = [0, 1, 2, 3, 4, 5, 6].filter((v) => v <= top);

  return (
    <div ref={ref} className="panel" style={{ padding: 8, position: "relative" }}>
      <svg ref={zp.svgRef} width="100%" viewBox={`0 0 ${W} ${H0}`} role="img" style={{ display: "block", touchAction: "pan-y", cursor: zp.dragging ? "grabbing" : "crosshair", userSelect: "none" }}
        aria-label={`Cumulative expected goals: ${A} ${series[0].pts[series[0].pts.length - 1].v.toFixed(1)}, ${H} ${series[1].pts[series[1].pts.length - 1].v.toFixed(1)}`}
        {...zp.bind} onPointerLeave={(e) => { if (e.pointerType === "mouse") setHover(null); }}>
        <defs><clipPath id={zoomId}><rect x={padL} y={0} width={W - padL - padR} height={H0} /></clipPath></defs>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={padL} x2={W - padR} y1={Y(v)} y2={Y(v)} stroke="var(--mantine-color-default-border)" strokeWidth={1} />
            <text x={padL - 6} y={Y(v) + 4} textAnchor="end" fontSize={11} fill="var(--mantine-color-dimmed)">{v}</text>
          </g>
        ))}
        {[1200, 2400, ...(end > 3600 ? [3600] : [])].filter((t) => inView(X(t))).map((t) => (
          <line key={t} x1={X(t)} x2={X(t)} y1={padT} y2={H0 - padB} stroke="var(--mantine-color-dimmed)" strokeWidth={1} />
        ))}
        {["1st", "2nd", "3rd", ...(end > 3600 ? ["OT"] : [])].map((p, i) => [p, i] as const).filter(([, i]) => inView(X(i * 1200 + Math.min(600, (end - i * 1200) / 2)))).map(([p, i]) => (
          <text key={p} x={X(i * 1200 + Math.min(600, (end - i * 1200) / 2))} y={H0 - 6} textAnchor="middle" fontSize={11} fill="var(--mantine-color-dimmed)">{p}</text>
        ))}
        {series.map((s) => <path key={s.tm} d={step(s.pts)} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" clipPath={`url(#${zoomId})`} />)}
        {goals.map((s, i) => {
          const sr = series.find((x) => x.tm === s.team)!;
          const p = sr.pts.find((q) => q.s === s)!;
          return <circle key={i} cx={X(s.t)} cy={Y(p.v)} r={5} fill={sr.color} stroke="var(--mantine-color-body)" strokeWidth={2} clipPath={`url(#${zoomId})`}><title>{`Goal ${s.team} ${clock(s.t)}`}</title></circle>;
        })}
        {ends.map((e) => <text key={e.tm} x={W - padR + 6} y={e.y} fontSize={12} fontWeight={600} fill="var(--mantine-color-text)">{e.tm}</text>)}
        {hv && inView(X(hv.t)) && <line x1={X(hv.t)} x2={X(hv.t)} y1={padT} y2={H0 - padB} stroke="var(--mantine-color-dimmed)" strokeWidth={1} pointerEvents="none" />}
      </svg>
      <Text size="xs" mih={18} lh={1.35} aria-live="polite">
        {hv && inView(X(hv.t))
          ? <><b>{clock(hv.t)}</b> · {hv.team} · {hv.result === "G" ? "Goal" : hv.result === "S" ? "Shot on goal" : "Missed"} ({hv.shot_type}{hv.state !== "EV" ? `, ${hv.state}` : ""}) · {hv.shooter ? names.get(hv.shooter) ?? hv.shooter : "–"} · <span className="num">xG {hv.xg.toFixed(2)}</span></>
          : <Text span size="xs" c="dimmed">Tap the chart to read a shot.</Text>}
      </Text>
      <KeyLine items={[["Step", `each ${onGoal ? "shot on goal" : "unblocked shot"}, by its xG`], ["Dot", "goal"], ...(xgDiffers(shots, A, H) ? [["Strong line", "more xG"] as [string, string]] : [])]} />
      <ZoomBar zp={zp} />
    </div>
  );
}

function TopPlayers({ rows, A, H }: { rows: GameRow[]; A: string; H: string }) {
  const sk = rows.filter((r) => r.pos !== "G" && r.toi > 0);
  const gk = rows.filter((r) => r.pos === "G" && r.toi > 0);
  const top = (t: string) => sk.filter((r) => r.team === t).sort((a, b) => (b.ixg ?? 0) - (a.ixg ?? 0)).slice(0, 4);
  return (
    <div>
      <Title order={3} mb={6}>Most chances</Title>
      <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md">
        {[A, H].map((t) => (
          <Table.ScrollContainer key={t} minWidth={300}>
            <Table striped fz="sm" verticalSpacing={4} withTableBorder>
              <Table.Thead><Table.Tr>
                <Table.Th><TeamChip code={t} home={t === H} /></Table.Th><Th ta="right">G</Th><Th ta="right">Shots</Th><Th ta="right">ixG</Th>
              </Table.Tr></Table.Thead>
              <Table.Tbody>
                {top(t).map((r) => (
                  <Table.Tr key={r.player_id}>
                    <Table.Td><Anchor component={Link} to={`/player/${r.player_id}`} size="sm">{r.name}</Anchor></Table.Td>
                    <Table.Td ta="right" className="num">{r.g ?? 0}</Table.Td>
                    <Table.Td ta="right" className="num">{r.isog ?? 0}</Table.Td><Table.Td ta="right" className="num">{fmt(r.ixg)}</Table.Td>
                  </Table.Tr>
                ))}
                {gk.filter((r) => r.team === t).map((r) => (
                  <Table.Tr key={r.player_id}>
                    <Table.Td><Anchor component={Link} to={`/player/${r.player_id}`} size="sm">{r.name}</Anchor> (G)</Table.Td>
                    <Table.Td colSpan={3} ta="right" className="num">{r.ga ?? 0} GA on {fmt(r.xga_faced, 1)} xG{r.g ? ` · ${r.g} G` : ""}</Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        ))}
      </SimpleGrid>
      <Text size="xs" c="dimmed" mt={4}>One game: what happened, not verdicts, so nothing is coloured.</Text>
    </div>
  );
}

/** "Anyone out of the ordinary?": each skater's 5v5 on-ice xG for minus against vs his own usual range, one panel per team (the same numbers
 *  and rules as the player breakdown post: fixed scales, goalies apart, picture key). */
export function Night({ g, A, H, all, ratings, level, season, given }: { g: Pick<EloGame, "game_id" | "Date" | "Outcome" | "Home Score" | "Away Score">; A: string; H: string; all: GameRow[]; ratings: RatingRow[]; level: number; season: string;
  /** special teams already loaded, and the league's settings (PWHL) */ given?: { st: StRow[]; stp: StpRow[]; tuning: Tuning } }) {
  const { his, he, His } = usePronoun(), base = useBase();
  // optional: without it (before the nightly has published it) the rows show all of a skater's points together
  const loaded = useLoad(given ? "special-teams-players-given" : `special-teams-players-${season}`, () => (given ? Promise.resolve([] as StpRow[]) : loadCsv<StpRow>(`special_teams_players_${season}.csv`).catch(() => [] as StpRow[]))).data ?? [];
  const stp = given?.stp ?? loaded;
  const extra = g.Outcome === "OT" || g.Outcome === "SO" ? g.Outcome : "";
  const make = (team: string, opp: string, home: boolean) => breakdown({
    gameId: g.game_id, team, opp, home, date: g.Date, gf: home ? g["Home Score"] : g["Away Score"], ga: home ? g["Away Score"] : g["Home Score"],
    extra, rows: all, ratings, z: z(), level, stp, tuning: given?.tuning,
  });
  const a = make(A, H, false), h = make(H, A, true);
  if (![a, h].some((b) => b.forwards.length + b.defence.length + b.goalies.length)) return null;
  return (
    <div>
      {(() => {
        const odd = [a, h].reduce((n, b) => n + [...b.forwards, ...b.defence].filter((x) => x.call === "above" || x.call === "below").length, 0);
        return <Answer small title={odd === 0 ? `At 5v5, nobody had a night unlike ${his} usual` : `At 5v5, ${odd} ${odd === 1 ? `skater had a night unlike ${his} usual` : "skaters had a night unlike their usual"}`}
          sub={<>{His} team's 5v5 xG for minus against while {he} is on, against {his} own usual nights. Raw on-ice: includes linemates and opponents (<Anchor component={Link} to={`${base}/model${given ? "" : "#usual"}`} size="sm">how it's built</Anchor>).{given && " The feed's shifts put the wrong player on the ice about one time in ten, so the ranges are drawn wide."}</>} />;
      })()}
      <div style={{ margin: "6px 0 8px" }}><NightKey level={level} wide={!!given} /></div>
      <SimpleGrid cols={{ base: 1, md: 2 }} spacing="sm"><NightPanel b={a} /><NightPanel b={h} home /></SimpleGrid>
      <Text size="xs" c="dimmed" mt={4}>
        {stp.some((r) => r.game_id === g.game_id) ? `Under each name: ${his} 5v5 time and points off the power play, then power-play time and points. ` : `Under each name: ${his} 5v5 time and all ${his} points. `}
        Usual range needs 5 other games with 3+ min at 5v5{given && ", and 3+ min that night"}.{!given && " High-danger: 15%+ chance to score."} Arrow: past the scale.
      </Text>
      <PowerPlayPanels season={season} gameId={g.game_id} A={A} H={H} rows={all} stp={stp} given={given?.st} />
    </div>
  );
}
