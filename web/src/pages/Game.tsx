import { Goals, TeamChip } from "../components/TeamStripe";
import { useZoomPan } from "../lib/useZoomPan";
import { useZoomPan2D } from "../lib/useZoomPan2D";
import { ZoomBar } from "../components/ZoomControls";
import { Anchor, Group, SegmentedControl, SimpleGrid, Stack, Table, Text, Title } from "@mantine/core";
import { useElementSize } from "@mantine/hooks";
import { IconArrowLeft } from "@tabler/icons-react";
import { useId, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import { loadCsv, useLoad, useMeta, type GameRow, type PlayerInfo, type RatingRow } from "../data";
import { fmt, mmss, niceDate, useConfidence, z } from "../format";
import { ConfidencePicker } from "../components/Guide";
import { NightPanel } from "../components/NightPanel";
import { breakdown } from "../lib/posts/breakdown";
import { PageTitle } from "../lib/usePageTitle";
import { LoadError, Loading } from "../components/States";
import { EloCard, hasParts } from "../components/EloParts";
import { StatTile } from "../components/StatTile";
import { codeByName, type EloPrediction, type EloTeam } from "../lib/teams";
import type { EloGame } from "./Games";
import UpcomingGame from "./UpcomingGame";
import { Th } from "../components/HeadTip";

interface Shot { period: number; t: number; team: string; shooter: number | null; goalie: number | null; result: "G" | "S" | "M"; shot_type: string; x: number; y: number; state: string; xg: number; xg_flurry: number }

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
    if (!g) return { g, upcoming, code, shots: [] as Shot[], rows: [] as GameRow[], all: [] as GameRow[], ratings: [] as RatingRow[], names: new Map<number, string>() };
    const [shots, a, h, ratings] = await Promise.all([
      loadCsv<Shot>(`games/${season}/${id}.csv`).catch(() => [] as Shot[]),
      loadCsv<GameRow>(`games_${season}_${code.get(g.Away)}.csv`).catch(() => [] as GameRow[]),
      loadCsv<GameRow>(`games_${season}_${code.get(g.Home)}.csv`).catch(() => [] as GameRow[]),
      loadCsv<RatingRow>("ratings.csv").then((r) => r.filter((x) => String(x.season) === season)).catch(() => [] as RatingRow[]),
    ]);
    return { g, upcoming: null as EloPrediction | null, code, shots, rows: [...a, ...h].filter((r) => r.game_id === id), all: [...a, ...h], ratings, names: new Map(info.map((p) => [p.player_id, p.name ?? String(p.player_id)])) };
  });
  if (meta.error || data.error) return <LoadError message={(meta.error ?? data.error)!} />;
  if (!meta.data || !data.data) return <Loading />;
  const { g, upcoming, code, shots, rows, all, ratings, names } = data.data;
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
      <div>
        <Title order={2} mb={6}>What it did to ELO</Title>
        <EloCard team={H} after={g["Home ELO Post"]} chance={g["Home Win %"]}
          total={g["Home Delta"]} result={g["Home Result Delta"]} xg={g["Home xG Delta"]}
          resultSub={`${H} ${homeWon ? "won" : "lost"} ${g["Home Score"]}–${g["Away Score"]}${g.Outcome === "OT" || g.Outcome === "SO" ? ` (${g.Outcome})` : ""}`}
          chancesSub={shots.length ? `xG ${H} ${fmt(xg(H), 1)}, ${A} ${fmt(xg(A), 1)}` : "Expected goals"} />
        <Text size="xs" c="dimmed" mt={4}>
          {hasParts(g["Home Result Delta"], g["Home xG Delta"]) && "Each part is measured against what was expected before the game. "}
          {A} (now {g["Away ELO Post"]}) gets the exact reverse.
        </Text>
      </div>
      <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="xs">
        <StatTile label="Expected goals" value={shots.length ? `${fmt(xg(A), 1)}–${fmt(xg(H), 1)}` : "–"} sub={`${A}–${H}, all situations`}
          help="Sum of the flurry-adjusted xG of each team's unblocked shots: how many goals an average shooter would score from those chances (rebounds in one sequence count at most one goal)." />
        <StatTile label="Even-strength xG" value={shots.length ? `${fmt(xg(A, true), 1)}–${fmt(xg(H, true), 1)}` : "–"} sub="Even strength only"
          help="The same at even strength (5-on-5, 4-on-4, 3-on-3), leaving out power plays and empty nets." />
        <StatTile label="Shots" value={shots.length ? `${shots.filter((s) => s.team === A && s.result !== "M").length}–${shots.filter((s) => s.team === H && s.result !== "M").length}` : "–"}
          sub={`Unblocked attempts ${shots.filter((s) => s.team === A).length}–${shots.filter((s) => s.team === H).length}`}
          help="Shots on goal (including goals), and all unblocked attempts (adding misses)." />
        <StatTile label="Model's view" value={`${Math.round(chance)}%`} sub={`${homeWon ? H : A}'s pre-game win chance`}
          help="The winner's win chance before the game, from the two teams' ratings, home ice and lineups." />
      </SimpleGrid>
      {!shots.length ? <Text size="sm" c="dimmed">Shot data for this game isn't published yet; it arrives with the nightly update.</Text> : (
        <>
          <div>
            <Title order={2} mb={6}>How the chances added up</Title>
            <XgFlow shots={shots} A={A} H={H} names={names} />
          </div>
          <div>
            <Title order={2} mb={6}>Shot map</Title>
            <ShotMap shots={shots} A={A} H={H} names={names} />
          </div>
        </>
      )}
      {rows.length > 0 && <TopPlayers rows={rows} A={A} H={H} />}
      {rows.length > 0 && <Night g={g} A={A} H={H} all={all} ratings={ratings} level={level} />}
    </Stack>
  );
}

function XgFlow({ shots, A, H, names }: { shots: Shot[]; A: string; H: string; names: Map<number, string> }) {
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
      {hv && inView(X(hv.t)) && (
        <div className="chart-tip" style={{ left: `clamp(8px, ${(X(hv.t) / W) * 100}% - 70px, calc(100% - 158px))` }}>
          <Text fz={11} c="dimmed">{clock(hv.t)} · {hv.team} · {hv.state}</Text>
          <Text fz={12} fw={600}>{hv.result === "G" ? "Goal" : hv.result === "S" ? "Shot on goal" : "Missed"} ({hv.shot_type})</Text>
          <Text fz={11} className="num">{hv.shooter ? names.get(hv.shooter) ?? hv.shooter : "–"} · xG {hv.xg.toFixed(2)}</Text>
        </div>
      )}
      <Group gap="md" mt={4} aria-hidden>
        <Text fz={12}><span style={{ color: colours[A] }}>●</span> <TeamChip code={A} /></Text>
        <Text fz={12}><span style={{ color: colours[H] }}>●</span> <TeamChip code={H} home /></Text>
        <Text fz={12} c="dimmed">Dots: goals · {xgDiffers(shots, A, H) ? "strong colour: more xG" : "xG level"}</Text>
      </Group>
      <Text size="xs" c="dimmed" mt={4}>Each step is an unblocked shot, rising by its flurry-adjusted xG. Hover or tap for the shot.</Text>
      <ZoomBar zp={zp} />
    </div>
  );
}

function ShotMap({ shots, A, H, names }: { shots: Shot[]; A: string; H: string; names: Map<number, string> }) {
  const [which, setWhich] = useState("all");
  const [hover, setHover] = useState<number | null>(null);
  const zp = useZoomPan2D({ W: 204, H: 89, resetKey: shots.length });
  const shown = shots.map((s, i) => ({ s, i })).filter(({ s }) => which === "all" || (which === "ev" ? s.state === "EV" : s.result === "G"));
  // rink: 200 × 85 ft; home attacks the right net, away the left (coordinates are in the shooter's frame: +x = net)
  const W = 200, Hh = 85, pad = 2;
  const px = (s: Shot) => (s.team === H ? s.x : -s.x), py = (s: Shot) => (s.team === H ? s.y : -s.y);
  const X = (x: number) => pad + x + 100, Y = (y: number) => pad + 42.5 - y;
  const sc = 1 / zp.k;   // circles keep their screen size when zoomed
  const r = (xg: number) => (1.1 + Math.sqrt(xg) * 4.2) * sc;
  const hv = hover != null ? shots[hover] : null;
  const colours = gameColours(shots, A, H);
  return (
    <div className="panel" style={{ padding: 8, position: "relative" }}>
      <SegmentedControl size="xs" mb={6} value={which} onChange={setWhich}
        data={[{ value: "all", label: "All shots" }, { value: "ev", label: "Even strength" }, { value: "goals", label: "Goals" }]} />
      <svg ref={zp.svgRef} width="100%" viewBox={zp.viewBox} role="img" {...zp.bind}
        style={{ display: "block", maxWidth: 1100, touchAction: zp.touchAction, cursor: zp.cursor, userSelect: "none" }}
        aria-label={`Shot map: ${A} shooting at the left net, ${H} at the right`}
        onPointerLeave={(e) => { setHover(null); zp.bind.onPointerCancel(e); }}>
        <rect x={pad} y={pad} width={W} height={Hh} rx={28} fill="none" stroke="var(--mantine-color-default-border)" strokeWidth={0.6} />
        {[-89, 89].map((x) => <line key={x} x1={X(x)} x2={X(x)} y1={Y(40)} y2={Y(-40)} stroke="var(--bad)" strokeWidth={0.4} opacity={0.5} />)}
        {[-25, 25].map((x) => <line key={x} x1={X(x)} x2={X(x)} y1={pad} y2={pad + Hh} stroke="var(--good)" strokeWidth={0.8} opacity={0.4} />)}
        <line x1={X(0)} x2={X(0)} y1={pad} y2={pad + Hh} stroke="var(--bad)" strokeWidth={0.8} opacity={0.35} />
        {[[-69, 22], [-69, -22], [69, 22], [69, -22], [0, 0]].map(([x, y]) => <circle key={`${x},${y}`} cx={X(x)} cy={Y(y)} r={15} fill="none" stroke="var(--mantine-color-default-border)" strokeWidth={0.4} />)}
        {[-89, 89].map((x) => <rect key={x} x={X(x) + (x > 0 ? 0 : -2)} y={Y(3)} width={2} height={6} fill="var(--mantine-color-dimmed)" />)}
        <text x={X(-60)} y={pad + 7} textAnchor="middle" fontSize={4} fill="var(--mantine-color-dimmed)">{A} shoot ←</text>
        <text x={X(60)} y={pad + 7} textAnchor="middle" fontSize={4} fill="var(--mantine-color-dimmed)">→ {H} shoot</text>
        {shown.map(({ s, i }) => {
          const c = colours[s.team] ?? colours[H];
          return (
            <circle key={i} cx={X(px(s))} cy={Y(py(s))} r={r(s.xg)} fill={s.result === "G" ? c : "transparent"} stroke={c}
              strokeWidth={(s.result === "G" ? 0.8 : 0.6) * sc} opacity={hover === i ? 1 : 0.85} onPointerEnter={() => setHover(i)} />
          );
        })}
      </svg>
      <ZoomBar zp={zp} hint="Scroll or pinch to zoom, drag to pan, double-click to reset. Hover or tap a circle for the shot." />
      {hv && (
        <div className="chart-tip" style={{ top: 40, left: 8 }}>
          <Text fz={11} c="dimmed">{clock(hv.t)} · {hv.team} · {hv.state}</Text>
          <Text fz={12} fw={600}>{hv.result === "G" ? "Goal" : hv.result === "S" ? "Shot on goal" : "Missed"} ({hv.shot_type})</Text>
          <Text fz={11} className="num">{hv.shooter ? names.get(hv.shooter) ?? hv.shooter : "–"} · xG {hv.xg.toFixed(2)}</Text>
        </div>
      )}
      <Text size="xs" c="dimmed" mt={4}>
        Circle size: the shot's xG. Filled: goal; open: saved or missed. <span style={{ color: colours[A] }}>●</span> {A} shoot at the left net,{" "}
        <span style={{ color: colours[H] }}>●</span> {H} at the right. {xgDiffers(shots, A, H) ? "Strong colour: more xG. " : "xG was level. "}Locations are as recorded by the NHL.
      </Text>
    </div>
  );
}

function TopPlayers({ rows, A, H }: { rows: GameRow[]; A: string; H: string }) {
  const sk = rows.filter((r) => r.pos !== "G" && r.toi > 0);
  const gk = rows.filter((r) => r.pos === "G" && r.toi > 0);
  const top = (t: string) => sk.filter((r) => r.team === t).sort((a, b) => (b.ixg ?? 0) - (a.ixg ?? 0)).slice(0, 4);
  return (
    <div>
      <Title order={2} mb={6}>Players</Title>
      <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md">
        {[A, H].map((t) => (
          <Table.ScrollContainer key={t} minWidth={380}>
            <Table striped fz="sm" verticalSpacing={4} withTableBorder>
              <Table.Thead><Table.Tr>
                <Table.Th><TeamChip code={t} home={t === H} /> most chances</Table.Th><Th ta="right">TOI</Th><Th ta="right">G</Th><Th ta="right">Shots</Th><Th ta="right">ixG</Th>
              </Table.Tr></Table.Thead>
              <Table.Tbody>
                {top(t).map((r) => (
                  <Table.Tr key={r.player_id}>
                    <Table.Td><Anchor component={Link} to={`/player/${r.player_id}`} size="sm">{r.name}</Anchor></Table.Td>
                    <Table.Td ta="right" className="num">{mmss(r.toi)}</Table.Td><Table.Td ta="right" className="num">{r.g ?? 0}</Table.Td>
                    <Table.Td ta="right" className="num">{r.isog ?? 0}</Table.Td><Table.Td ta="right" className="num">{fmt(r.ixg)}</Table.Td>
                  </Table.Tr>
                ))}
                {gk.filter((r) => r.team === t).map((r) => (
                  <Table.Tr key={r.player_id}>
                    <Table.Td><Anchor component={Link} to={`/player/${r.player_id}`} size="sm">{r.name}</Anchor> (G)</Table.Td>
                    <Table.Td ta="right" className="num">{mmss(r.toi)}</Table.Td>
                    <Table.Td colSpan={3} ta="right" className="num">{r.ga ?? 0} GA on {fmt(r.xga_faced, 1)} xGA ({(r.gsax ?? 0) >= 0 ? "+" : "−"}{Math.abs(r.gsax ?? 0).toFixed(1)} GSAx)</Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        ))}
      </SimpleGrid>
      <Text size="xs" c="dimmed" mt={4}>One game is a tiny sample: these are what happened, not verdicts, so nothing here is coloured.</Text>
    </div>
  );
}

/** "Whose night was real?": each skater's 5v5 on-ice xG for minus against vs his own usual range, one panel per team (the same numbers as the team-game post). */
function Night({ g, A, H, all, ratings, level }: { g: EloGame; A: string; H: string; all: GameRow[]; ratings: RatingRow[]; level: number }) {
  const extra = g.Outcome === "OT" || g.Outcome === "SO" ? g.Outcome : "";
  const make = (team: string, opp: string, home: boolean) => breakdown({
    gameId: g.game_id, team, opp, home, date: g.Date, gf: home ? g["Home Score"] : g["Away Score"], ga: home ? g["Away Score"] : g["Home Score"],
    extra, rows: all, ratings, z: z(), level,
  });
  const a = make(A, H, false), h = make(H, A, true);
  const both = [a, h];
  const sk = both.flatMap((b) => [...b.forwards, ...b.defence]);
  const ext = Math.max(0.8, ...sk.flatMap((l) => [Math.abs(l.net), Math.abs(l.lo ?? 0), Math.abs(l.hi ?? 0)])) * 1.08;
  const gExt = Math.max(2, ...both.flatMap((b) => b.goalies.flatMap((x) => [Math.abs(x.gsax), Math.abs(x.lo), Math.abs(x.hi)]))) * 1.08;
  if (!sk.length) return null;
  return (
    <div>
      <Title order={2} mb={2}>Whose night was real?</Title>
      <Text size="sm" c="dimmed" mb={6} className="prose">
        For each skater: the bar is his team's expected goals for minus against while he was on the ice at 5-on-5. The grey band is his usual range at this ice
        time ({level}% of the time), the tick his typical night. The tick comes from his own other games this season; the band's width blends how much he swings with how much skaters
        usually do (<Anchor component={Link} to="/model#usual" size="sm">how it's built</Anchor>). Blue or red only when the night was outside that range; one game is mostly noise, so most
        players stay grey. Goalies: goals saved above expected, against where an average goalie would land on the same shots ({level}% of the time), with a tick at what his talent rating expects. High-danger shots are those with a 15% or better chance to score.
      </Text>
      <Group mb={6}><ConfidencePicker /></Group>
      <SimpleGrid cols={{ base: 1, md: 2 }} spacing="sm"><NightPanel b={a} ext={ext} gExt={gExt} /><NightPanel b={h} ext={ext} gExt={gExt} home /></SimpleGrid>
      <Text size="xs" c="dimmed" mt={4}>
        Raw on-ice numbers include linemates and opponents, so they say how the team did with him out there, not how he played. A player needs 5 other games with 3+ minutes
        at 5-on-5 for a usual range ("few games" otherwise).
      </Text>
    </div>
  );
}
