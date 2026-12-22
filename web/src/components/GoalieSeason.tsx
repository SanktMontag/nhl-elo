import { Anchor, SimpleGrid, Stack, Table, Text, Title } from "@mantine/core";
import { useElementSize } from "@mantine/hooks";
import { useId, useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router";
import type { GameRow, GoalieRow } from "../data";
import { fmt, mmss, niceDate, pct } from "../format";
import { getLevel, strength, z } from "../lib/confidence";
import { HOME_UNKNOWN, useGames, useHomeSides } from "./GameStats";
import { TeamChip } from "./TeamStripe";
import { Strip } from "./GameStrip";
import type { GameLine } from "../lib/posts/playerCard";
import { StatTile } from "./StatTile";
import { ShotHeat } from "./ShotHeat";
import { Loading } from "./States";
import { Th } from "./HeadTip";
import { Answer, Glyph, KeyLine } from "./Answer";
import { useZoomPan } from "../lib/useZoomPan";
import { ZoomBar } from "./ZoomControls";
import { oneIn, rolling, runLuck, type RollingPoint } from "../lib/goalieForm";

const RUN = 10;   // games per run

const signed = (v: number, d = 1) => (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toFixed(d);
const n = (v: number | null | undefined) => (v == null || Number.isNaN(v) ? 0 : v);

/** good / bad / even for a GSAx total against the luck margin ±z·√xGA. */
function gsaxClass(gsax: number, xga: number): "good" | "bad" | "even" {
  if (xga <= 0 || Math.abs(gsax) <= z() * Math.sqrt(xga)) return "even";
  return gsax > 0 ? "good" : "bad";
}

/** Cumulative GSAx through the season, with the band luck alone usually stays inside (±z·√cumulative xGA). */
function GsaxChart({ games }: { games: GameRow[] }) {
  const { ref, width } = useElementSize();
  const [hover, setHover] = useState<number | null>(null);
  let cg = 0, cx = 0;
  const pts = [{ v: 0, band: 0, g: null as GameRow | null }, ...games.map((g) => {
    cg += n(g.gsax); cx += n(g.xga_faced);
    return { v: cg, band: z() * Math.sqrt(cx), g };
  })];
  const W = Math.max(width, 280), H = 200, padL = 36, padR = 10, padT = 10, padB = 22;
  const zoomId = useId().replace(/:/g, "");
  const pickI = (x: number) => setHover(Math.max(0, Math.min(pts.length - 1, Math.round(x))));
  const zp = useZoomPan({ domain: [0, Math.max(pts.length - 1, 1)], minSpan: 4, W, padL, padR, resetKey: games[0]?.game_id ?? 0, onHover: pickI, onTap: pickI });
  const [va, vb] = zp.view;
  const inView = (x: number) => x >= padL && x <= W - padR;
  const ext = Math.max(3, ...pts.map((p) => Math.max(Math.abs(p.v), p.band))) * 1.1;
  const X = (i: number) => padL + ((i - va) / Math.max(vb - va, 1e-6)) * (W - padL - padR);
  const Y = (v: number) => padT + (1 - (v + ext) / (2 * ext)) * (H - padT - padB);
  const step = [1, 2, 5, 10, 20].find((s) => (2 * ext) / s <= 6) ?? 20;
  const ticks: number[] = [];
  for (let v = -Math.floor(ext / step) * step; v <= ext; v += step) ticks.push(v);
  const band = pts.map((p, i) => `${i ? "L" : "M"}${X(i).toFixed(1)},${Y(p.band).toFixed(1)}`).join("")
    + [...pts].reverse().map((p, k) => `L${X(pts.length - 1 - k).toFixed(1)},${Y(-p.band).toFixed(1)}`).join("") + "Z";
  const h = hover != null ? pts[hover] : null;
  const last = pts[pts.length - 1];
  return (
    <div>
    <div ref={ref} className="panel" style={{ padding: 8, position: "relative" }}>
      <svg ref={zp.svgRef} width="100%" viewBox={`0 0 ${W} ${H}`} role="img" style={{ display: "block", touchAction: "pan-y", cursor: zp.dragging ? "grabbing" : "crosshair", userSelect: "none" }}
        aria-label={`Goals saved above expected through the season: ${signed(last.v)} after ${games.length} games`}
        {...zp.bind} onPointerLeave={(e) => { if (e.pointerType === "mouse") setHover(null); }}>
        <defs><clipPath id={zoomId}><rect x={padL} y={0} width={W - padL - padR} height={H} /></clipPath></defs>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={padL} x2={W - padR} y1={Y(t)} y2={Y(t)} stroke={t === 0 ? "var(--mantine-color-dimmed)" : "var(--mantine-color-default-border)"} strokeWidth={1} />
            <text x={padL - 6} y={Y(t) + 4} textAnchor="end" fontSize={11} fill="var(--mantine-color-dimmed)">{t > 0 ? `+${t}` : t}</text>
          </g>
        ))}
        <path d={band} fill="var(--mantine-color-text)" opacity={0.08} clipPath={`url(#${zoomId})`} />
        <path d={pts.map((p, i) => `${i ? "L" : "M"}${X(i).toFixed(1)},${Y(p.v).toFixed(1)}`).join("")} fill="none"
          stroke="var(--mantine-color-text)" strokeWidth={2} strokeLinejoin="round" clipPath={`url(#${zoomId})`} />
        <circle cx={X(pts.length - 1)} cy={Y(last.v)} r={4} fill="var(--mantine-color-text)" stroke="var(--mantine-color-body)" strokeWidth={2} clipPath={`url(#${zoomId})`} />
        {hover != null && inView(X(hover)) && <line x1={X(hover)} x2={X(hover)} y1={padT} y2={H - padB} stroke="var(--mantine-color-dimmed)" strokeWidth={1} pointerEvents="none" />}
      </svg>
      {h && hover != null && inView(X(hover)) && (
        <div className="chart-tip" style={{ left: `clamp(8px, ${(X(hover) / W) * 100}% - 70px, calc(100% - 158px))` }}>
          {h.g ? <>
            <Text fz={11} c="dimmed">{niceDate(h.g.date, false)} · vs {h.g.opp}</Text>
            <Text fz={12} fw={600} className="num">Season {signed(h.v)}</Text>
            <Text fz={11} c="dimmed" className="num">That game {signed(n(h.g.gsax))} ({n(h.g.ga)} GA on {fmt(h.g.xga_faced, 1)} xGA)</Text>
          </> : <Text fz={11} c="dimmed">Start of season</Text>}
        </div>
      )}
    </div>
    <ZoomBar zp={zp} />
    </div>
  );
}

/** Rolling 10-game GSAx with the band luck alone keeps an average goalie inside over the same shots (±z·√xGA of the window). */
function RunsChart({ games, roll, best, worst }: { games: GameRow[]; roll: RollingPoint[]; best: RollingPoint; worst: RollingPoint }) {
  const { ref, width } = useElementSize();
  const [hover, setHover] = useState<number | null>(null);
  const pts = roll.map((p) => ({ ...p, band: z() * Math.sqrt(p.xga) }));
  const W = Math.max(width, 280), H = 180, padL = 36, padR = 10, padT = 10, padB = 22;
  const zoomId = useId().replace(/:/g, "");
  const pickI = (x: number) => setHover(Math.max(0, Math.min(pts.length - 1, Math.round(x))));
  const zp = useZoomPan({ domain: [0, Math.max(pts.length - 1, 1)], minSpan: 4, W, padL, padR, resetKey: games[0]?.game_id ?? 0, onHover: pickI, onTap: pickI });
  const [va, vb] = zp.view;
  const inView = (x: number) => x >= padL && x <= W - padR;
  const ext = Math.max(3, ...pts.map((p) => Math.max(Math.abs(p.gsax), p.band))) * 1.1;
  const X = (i: number) => padL + ((i - va) / Math.max(vb - va, 1e-6)) * (W - padL - padR);
  const Y = (v: number) => padT + (1 - (v + ext) / (2 * ext)) * (H - padT - padB);
  const step = [1, 2, 5, 10].find((s) => (2 * ext) / s <= 6) ?? 10;
  const ticks: number[] = [];
  for (let v = -Math.floor(ext / step) * step; v <= ext; v += step) ticks.push(v);
  const band = pts.map((p, i) => `${i ? "L" : "M"}${X(i).toFixed(1)},${Y(p.band).toFixed(1)}`).join("")
    + [...pts].reverse().map((p, k) => `L${X(pts.length - 1 - k).toFixed(1)},${Y(-p.band).toFixed(1)}`).join("") + "Z";
  const bi = pts.findIndex((p) => p.end === best.end), wi = pts.findIndex((p) => p.end === worst.end);
  const h = hover != null ? pts[hover] : null;
  const span = (p: RollingPoint) => `${niceDate(games[p.start].date, false)} – ${niceDate(games[p.end].date, false)}`;
  return (
    <div>
    <div ref={ref} className="panel" style={{ padding: 8, position: "relative" }}>
      <svg ref={zp.svgRef} width="100%" viewBox={`0 0 ${W} ${H}`} role="img" style={{ display: "block", touchAction: "pan-y", cursor: zp.dragging ? "grabbing" : "crosshair", userSelect: "none" }}
        aria-label={`Goals saved above expected over each 10-game run: best ${signed(best.gsax)}, worst ${signed(worst.gsax)}`}
        {...zp.bind} onPointerLeave={(e) => { if (e.pointerType === "mouse") setHover(null); }}>
        <defs><clipPath id={zoomId}><rect x={padL} y={0} width={W - padL - padR} height={H} /></clipPath></defs>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={padL} x2={W - padR} y1={Y(t)} y2={Y(t)} stroke={t === 0 ? "var(--mantine-color-dimmed)" : "var(--mantine-color-default-border)"} strokeWidth={1} />
            <text x={padL - 6} y={Y(t) + 4} textAnchor="end" fontSize={11} fill="var(--mantine-color-dimmed)">{t > 0 ? `+${t}` : t}</text>
          </g>
        ))}
        <path d={band} fill="var(--mantine-color-text)" opacity={0.08} clipPath={`url(#${zoomId})`} />
        <path d={pts.map((p, i) => `${i ? "L" : "M"}${X(i).toFixed(1)},${Y(p.gsax).toFixed(1)}`).join("")} fill="none"
          stroke="var(--mantine-color-text)" strokeWidth={2} strokeLinejoin="round" clipPath={`url(#${zoomId})`} />
        {bi >= 0 && <circle cx={X(bi)} cy={Y(best.gsax)} r={5} fill="var(--mantine-color-text)" stroke="var(--mantine-color-body)" strokeWidth={2} clipPath={`url(#${zoomId})`} />}
        {wi >= 0 && wi !== bi && <circle cx={X(wi)} cy={Y(worst.gsax)} r={5} fill="var(--mantine-color-body)" stroke="var(--mantine-color-text)" strokeWidth={2} clipPath={`url(#${zoomId})`} />}
        {hover != null && inView(X(hover)) && <line x1={X(hover)} x2={X(hover)} y1={padT} y2={H - padB} stroke="var(--mantine-color-dimmed)" strokeWidth={1} pointerEvents="none" />}
      </svg>
      {h && hover != null && inView(X(hover)) && (
        <div className="chart-tip" style={{ left: `clamp(8px, ${(X(hover) / W) * 100}% - 70px, calc(100% - 158px))` }}>
          <Text fz={11} c="dimmed">{span(h)}</Text>
          <Text fz={12} fw={600} className="num">10 games {signed(h.gsax)}</Text>
          <Text fz={11} c="dimmed" className="num">Luck band ±{h.band.toFixed(1)} on {fmt(h.xga, 1)} xGA</Text>
        </div>
      )}
    </div>
    <ZoomBar zp={zp} />
    </div>
  );
}

function Runs({ games }: { games: GameRow[] }) {
  const fg = useMemo(() => games.map((g) => ({ date: g.date, ga: n(g.ga), xga: n(g.xga_faced) })), [games]);
  const luck = useMemo(() => runLuck(fg, RUN), [fg]);
  const roll = useMemo(() => rolling(fg, RUN), [fg]);
  if (!luck) return <Text size="sm" c="dimmed">Runs need {RUN} games in net; he has {games.length} so far.</Text>;
  const span = (p: RollingPoint) => `${niceDate(games[p.start].date, false)} – ${niceDate(games[p.end].date, false)}`;
  return (
    <>
      <Answer small title={`Best ${RUN}-game run ${signed(luck.best.gsax)}${luck.worst.end !== luck.best.end ? `, worst ${signed(luck.worst.gsax)}` : ""}`}
        sub={`Best ${span(luck.best)}: an average goalie on the same shots has one this good ${oneIn(luck.pBest)}.${luck.worst.end !== luck.best.end ? ` Worst ${span(luck.worst)}: this bad ${oneIn(luck.pWorst)}.` : ""} Runs don't predict his next game (tested).`} />
      <RunsChart games={games} roll={roll} best={luck.best} worst={luck.worst} />
      <KeyLine items={[[<Glyph kind="line" />, `last ${RUN} games`], [<Glyph kind="band" />, "luck range for one stretch"]]} />
    </>
  );
}

/** This season's four headline numbers. */
export function GoalieSeason({ row }: { row: GoalieRow }) {
  const level = getLevel();
  const margin = z() * Math.sqrt(Math.max(row.xga_faced, 0));
  const cls = gsaxClass(row.gsax, row.xga_faced);
  return (
    <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="xs">
      <StatTile label="Goals saved above expected" value={signed(row.gsax)} cls={cls}
        sub={cls === "even" ? `Within what luck alone produces (±${margin.toFixed(1)} at ${level}%)` : `${strength()} ${cls === "good" ? "better" : "worse"} than average`}
        note={`This season, ${row.gp} GP`}
        help="Expected goals of the unblocked shots he faced minus the goals he allowed. +5 = five fewer goals than an average goalie would have allowed on the same shots. Blue or red only when it's bigger than luck alone usually produces (± z × √xGA). This season only, luck included: his talent rating above pools every season since 2021-22, so the two can point different ways." />
      <StatTile label="Save %" value={pct(row.sv_pct)} sub={`Expected ${pct(row.xsv_pct)}`}
        help="Saves divided by shots on goal, penalty shots included. Expected: what it would be if he had allowed exactly his expected goals on those shots." />
      <StatTile label="Goals vs expected" value={`${row.ga} / ${fmt(row.xga_faced, 1)}`} sub={`GSAx per 100 xGA: ${row.gsax_per100 == null ? "–" : signed(row.gsax_per100)}`}
        help="Goals allowed and the expected goals of the shots he faced, leaving out penalty shots, which have no expected goals. Per 100 xGA puts goalies with different workloads on one scale." />
      <StatTile label="Workload" value={`${row.sog_faced + n(row.ps_faced)}`} sub={`shots on goal, ${mmss(row.toi / Math.max(row.gp, 1))} a game`}
        help="Shots on goal faced this season and average time in net per game." />
    </SimpleGrid>
  );
}

type Who = { id: number; name: string; teams: string; season: string };

/** His games in net this season, oldest first; renders `children` once they're loaded. */
function Starts({ id, name, teams, season, children }: Who & { children: (mine: GameRow[]) => ReactNode }) {
  const games = useGames(season, [{ id, name, teams }]);
  if (!games.data) return games.error ? <Text size="sm" c="dimmed">Game-by-game numbers aren't published yet.</Text> : <Loading />;
  const mine = (games.data.get(id) ?? []).filter((g) => g.toi > 0).sort((a, b) => a.date.localeCompare(b.date) || a.game_id - b.game_id);
  return mine.length ? <>{children(mine)}</> : <Text size="sm" c="dimmed">No games in net yet.</Text>;
}

/** Season GSAx line, 10-game runs and (after a trade) the split by team. */
export function GoalieTrend(who: Who) {
  const level = getLevel();
  return (
    <Starts {...who}>{(mine) => {
      const byTeam = [...new Set(mine.map((g) => g.team))].map((t) => {
        const g = mine.filter((x) => x.team === t);
        const xga = g.reduce((s, x) => s + n(x.xga_faced), 0), ga = g.reduce((s, x) => s + n(x.ga), 0), sa = g.reduce((s, x) => s + n(x.sog_faced), 0);
        return { t, gp: g.length, xga, ga, sa, gsax: xga - ga, first: g[0].date, last: g[g.length - 1].date };
      });
      const tx = mine.reduce((t, x) => t + n(x.xga_faced), 0), tg = mine.reduce((t, x) => t + n(x.gsax), 0), cls = gsaxClass(tg, tx);
      return (
        <>
          <div>
            <Answer small title={<><span className={cls === "even" ? "" : cls}>{signed(tg)}</span> saved above expected in {mine.length} games: {cls === "good" ? "outside the luck band" : cls === "bad" ? "below the luck band" : "inside the luck band"}</>}
              sub={`Luck alone moves an average goalie ±${(z() * Math.sqrt(tx)).toFixed(1)} on these ${fmt(tx, 1)} expected goals (${level}% of the time).`} />
            <GsaxChart games={mine} />
            <KeyLine items={[[<Glyph kind="line" />, "season total"], [<Glyph kind="band" />, "luck range"]]} />
          </div>
          <div>
            <Runs games={mine} />
          </div>
          {byTeam.length > 1 && (
            <div>
              <Title order={3} mb={6}>This season, by team</Title>
              <Table striped fz="sm" verticalSpacing={4} withTableBorder>
                <Table.Thead><Table.Tr><Table.Th>Team</Table.Th><Table.Th>Dates</Table.Th><Th ta="right">GP</Th><Th ta="right">GA</Th><Th ta="right">xGA</Th><Th ta="right">GSAx</Th></Table.Tr></Table.Thead>
                <Table.Tbody>
                  {byTeam.map((b) => (
                    <Table.Tr key={b.t}>
                      <Table.Td><Anchor component={Link} to={`/teams/${b.t}`} size="sm">{b.t}</Anchor></Table.Td>
                      <Table.Td className="num">{niceDate(b.first, false)} – {niceDate(b.last, false)}</Table.Td>
                      <Table.Td ta="right" className="num">{b.gp}</Table.Td><Table.Td ta="right" className="num">{b.ga}</Table.Td>
                      <Table.Td ta="right" className="num">{fmt(b.xga, 1)}</Table.Td>
                      <Table.Td ta="right" className={`num ${gsaxClass(b.gsax, b.xga)}`}>{signed(b.gsax)}</Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </div>
          )}
        </>
      );
    }}</Starts>
  );
}

/** Where the shots came from: the banded heat map, goals as rings (it replaced the dot map, which was hard to read). */
export function GoalieShotMaps(who: Who) {
  const { id, season } = who;
  return (
    <Starts {...who}>{(mine) => (
          <div>
            <Title order={3} mb={6}>Where the shots came from</Title>
            <ShotHeat goalie id={id} season={season} gameIds={mine.map((g) => g.game_id)} />
          </div>
    )}</Starts>
  );
}

const BAR_EXT = 4.4, BAR_MAX = 4;   // goals: one fixed scale for every goalie

/** Every game as a bar of goals saved above expected, against what luck alone gives on that night's shots. */
function Bars({ games, season }: { games: GameRow[]; season: string }) {
  const level = getLevel();
  const { home, failed } = useHomeSides(season);
  const [picked, setPicked] = useState<number | null>(null);
  const log: GameLine[] = games.map((g) => {
    const net = n(g.gsax), band = z() * Math.sqrt(Math.max(n(g.xga_faced), 0));
    return { id: g.game_id, date: g.date, opp: g.opp, team: g.team, net, lo: -band, hi: band,
      call: net > band ? "above" : net < -band ? "below" : "usual" };
  });
  const sel = log.find((l) => l.id === picked) ?? log[log.length - 1];
  const g = games.find((x) => x.game_id === sel.id)!;
  const above = log.filter((l) => l.call === "above").length, below = log.filter((l) => l.call === "below").length;
  const summary = `${log.length} games: ${above} better than luck usually allows, ${below} worse, ${log.length - above - below} within it.`;
  const where = failed || !home.size ? "against" : home.has(`${sel.id}:${sel.team}`) ? "vs" : "at";
  return (
    <div className="panel" style={{ padding: "10px 12px" }}>
      <Stack gap={6}>
        <Text size="sm">{summary}</Text>
        <Strip log={log} slots={log.length} ext={BAR_EXT} max={BAR_MAX} h={150} label={summary} picked={sel.id} onPick={setPicked}
          scroller={() => {}} onScroll={() => {}} />
        <Text size="sm" aria-live="polite" style={{ fontVariantNumeric: "tabular-nums" }}>
          <b>{niceDate(sel.date, false)} {where} {sel.opp}:</b>{" "}
          <b className={sel.call === "above" ? "good" : sel.call === "below" ? "bad" : ""}>{signed(sel.net, 2)}</b>
          {" "}· {n(g.ga)} GA on {fmt(g.xga_faced, 1)} xGA · <Anchor component={Link} to={`/game/${sel.id}`} size="sm">game page</Anchor>
        </Text>
        <Text size="xs" c="dimmed" className="prose">
          Each bar is one game: goals saved above expected. Grey band: what luck alone gives on that night's shots ({level}%
          of the time); blue is above it, red below. Tap a bar for the game.
        </Text>
      </Stack>
    </div>
  );
}

export function GoalieByGame(who: Who) {
  return <Starts {...who}>{(mine) => <Bars games={mine} season={who.season} />}</Starts>;
}

export function GoalieLast10(who: Who) {
  const { home, failed } = useHomeSides(who.season);
  return (
    <Starts {...who}>{(mine) => (
          <div>
            {(() => {
              const l = [...mine].reverse().slice(0, 10), xg = l.reduce((t, x) => t + n(x.xga_faced), 0), gs = l.reduce((t, x) => t + n(x.gsax), 0), cls = gsaxClass(gs, xg);
              return <Answer small title={<>Last {l.length}: <span className={cls === "even" ? "" : cls}>{signed(gs)}</span> saved above expected, {cls === "even" ? "within normal luck" : cls === "good" ? "more than luck usually gives" : "worse than luck usually explains"}</>}
                sub={`${l.reduce((t, x) => t + n(x.ga), 0)} goals on ${fmt(xg, 1)} expected.`} />;
            })()}
            {failed && <Text size="xs" c="dimmed">{HOME_UNKNOWN}</Text>}
            <Table.ScrollContainer minWidth={520}>
              <Table striped fz="sm" verticalSpacing={4} withTableBorder>
                <Table.Thead><Table.Tr>
                  <Table.Th>Date</Table.Th><Table.Th>Team</Table.Th><Table.Th>Opp</Table.Th><Th ta="right">TOI</Th><Th ta="right">Shots faced</Th>
                  <Th ta="right">GA</Th><Th ta="right">xGA</Th><Th ta="right">GSAx</Th>
                </Table.Tr></Table.Thead>
                <Table.Tbody>
                  {[...mine].reverse().slice(0, 10).map((g) => (
                    <Table.Tr key={g.game_id}>
                      <Table.Td className="num">{niceDate(g.date, false)}</Table.Td>
                      <Table.Td><TeamChip code={g.team} home={home.has(`${g.game_id}:${g.team}`)} to /></Table.Td>
                      <Table.Td><TeamChip code={g.opp} home={home.has(`${g.game_id}:${g.opp}`)} to /></Table.Td>
                      <Table.Td ta="right" className="num">{mmss(g.toi)}</Table.Td>
                      <Table.Td ta="right" className="num">{n(g.sog_faced) + n(g.ps_faced)}</Table.Td>
                      <Table.Td ta="right" className="num">{n(g.ga) + n(g.ps_ga)}</Table.Td>
                      <Table.Td ta="right" className="num">{fmt(g.xga_faced, 2)}</Table.Td>
                      <Table.Td ta="right" className="num">{signed(n(g.gsax), 2)}</Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </Table.ScrollContainer>
            <Text size="xs" c="dimmed" mt={4}>Shots faced: shots on goal. A single game is mostly luck, so these aren't coloured.</Text>
          </div>
    )}</Starts>
  );
}
