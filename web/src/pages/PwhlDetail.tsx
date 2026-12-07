// PWHL team, player, game, compare and credits pages.
import { Anchor, Group, Select, SimpleGrid, Table, Text, Title } from "@mantine/core";
import { Link, useParams, useSearchParams } from "react-router";
import { ColourKey, ConfidencePicker } from "../components/Guide";
import { PwhlGameCard, PwhlUpcomingCard } from "../components/PwhlGameCard";
import { Loading, LoadError } from "../components/States";
import { StatTile } from "../components/StatTile";
import { TeamChip } from "../components/TeamStripe";
import { VerdictBar } from "../components/VerdictBar";
import { niceDate, pct, Signed, z } from "../format";
import { call, rate, season, usePwhlGame, type Pwhl, type PwhlDetail } from "../lib/pwhl";
import { Head, Note, Page } from "./Pwhl";

const Missing = ({ what }: { what: string }) => <Text>No {what} with that address. <Anchor component={Link} to="/pwhl">Back to PWHL</Anchor></Text>;
const PlayerLink = ({ id, name }: { id: number; name: string }) => <Anchor component={Link} to={`/pwhl/player/${id}`} size="sm">{name}</Anchor>;

function Rating({ r, goalie }: { r: { rating: number; se: number } | undefined; goalie: boolean }) {
  if (!r) return <span className="num">–</span>;
  return <VerdictBar v={r.rating} margin={z() * r.se} span={goalie ? 2.5 : 5} cls={call(r.rating, r.se)}
    text={<Signed v={r.rating} digits={1} margin={z() * r.se} />} label={`rating ${r.rating.toFixed(1)} against average`} />;
}

function ShareBar({ share, se }: { share: number; se: number | null }) {
  if (se == null) return <span className="num">{pct(share)}</span>;
  const cls = call(share - 0.5, se);
  return <VerdictBar v={share - 0.5} margin={z() * se} span={0.12} cls={cls} text={<span className={`num ${cls}`}>{pct(share)}</span>} label={`xG share ${pct(share)}`} />;
}

/** ELO after every game; the dashed line is 1500. */
function EloLine({ history }: { history: [string, number][] }) {
  const v = history.map((h) => h[1]);
  const lo = Math.min(1480, ...v), hi = Math.max(1520, ...v);
  const x = (i: number) => (v.length > 1 ? (i / (v.length - 1)) * 340 : 340), y = (e: number) => 96 - ((e - lo) / (hi - lo)) * 92;
  return (
    <div className="panel" style={{ padding: "10px 12px" }}>
      <Text fw={600} ff="heading">Rating over time</Text>
      <svg viewBox="-4 0 348 100" width="100%" role="img" aria-label={`ELO from ${v[0]} to ${v[v.length - 1]} over ${v.length} games`}>
        <line x1="0" x2="340" y1={y(1500)} y2={y(1500)} stroke="var(--chart-less)" strokeDasharray="4 4" />
        <polyline fill="none" stroke="var(--chart-more)" strokeWidth="1.8" points={v.map((e, i) => `${x(i)},${y(e)}`).join(" ")} />
        {v.length === 1 && <circle cx={x(0)} cy={y(v[0])} r="3" fill="var(--chart-more)" />}
      </svg>
      <Group justify="space-between"><Text size="xs" c="dimmed">{niceDate(history[0][0])}</Text><Text size="xs" c="dimmed">{niceDate(history[history.length - 1][0])}</Text></Group>
    </div>
  );
}

export function PwhlTeamPage() {
  const code = useParams().code?.toUpperCase();
  return <Page>{(d) => {
    const t = d.teams.find((x) => x.code === code);
    if (!t) return <Missing what="team" />;
    const years = Object.keys(t.seasons).map(Number).sort((a, b) => b - a);
    const now = t.seasons[d.current_season];
    const games = d.games.filter((g) => g.home === t.code || g.away === t.code);
    const coming = d.schedule.filter((g) => g.home === t.code || g.away === t.code);
    const next = coming[0];
    const played = new Set(games.map((g) => g.id));
    const roster = (kind: "skaters" | "goalies") => {
      const rated = new Map(rate(d, kind, null).map((r) => [r.id, r]));
      return d[kind].filter((p) => p.team === t.code && p.log.some((l) => played.has(l[0])))
        .map((p) => ({ p, r: rated.get(p.id) })).sort((a, b) => (b.r?.rating ?? -99) - (a.r?.rating ?? -99));
    };
    return (
      <>
        <Group gap="sm" wrap="nowrap"><TeamChip pwhl home code={t.code} /><Title order={1}>{t.name}</Title></Group>
        <Note />
        <SimpleGrid cols={{ base: 2, sm: 3 }} spacing="sm">
          <StatTile label="Rating" value={t.elo} sub={`#${1 + d.teams.filter((x) => x.elo > t.elo).length} of ${d.teams.length}`} help="ELO strength rating. 1500 is the starting mark. Roster moves aren't counted." />
          <StatTile label="Record" value={now ? now.record.join("-") : "0-0-0-0"} sub={season(d.current_season)} help="Regulation wins, overtime or shootout wins, overtime or shootout losses, regulation losses." />
          {next && <StatTile label="Next game" value={next.home === t.code ? `vs ${next.away}` : `at ${next.home}`}
            sub={`${Math.round((next.home === t.code ? next.home_chance : 1 - next.home_chance) * 100)}% to win · ${niceDate(next.date, false)}`} help="From ELO and home ice only." />}
        </SimpleGrid>
        {d.odds && <Text size="sm">Makes the playoffs: <b className="num">{Math.round((d.odds.rows.find((r) => r.code === t.code)?.playoffs ?? 0) * 100)}%</b> <Anchor component={Link} to="/pwhl/outlook" size="sm">Season outlook →</Anchor></Text>}
        <EloLine history={t.history} />
        <Title order={2}>Season by season</Title>
        <ConfidencePicker />
        <Table fz="sm" withTableBorder>
          <Table.Thead><Table.Tr><Table.Th>Season</Table.Th><Table.Th ta="right">xG share</Table.Th><Table.Th ta="right">Record</Table.Th><Table.Th ta="right">Goals</Table.Th></Table.Tr></Table.Thead>
          <Table.Tbody>{years.map((y) => { const s = t.seasons[y]; return (
            <Table.Tr key={y}><Table.Td>{season(y)}</Table.Td><Table.Td ta="right"><ShareBar share={s.share} se={s.se} /></Table.Td>
              <Table.Td ta="right" className="num">{s.record.join("-")}</Table.Td><Table.Td ta="right" className="num">{s.gf}–{s.ga}</Table.Td></Table.Tr>); })}</Table.Tbody>
        </Table>
        <Title order={2}>Who has played this season</Title>
        <Text size="sm" c="dimmed" mt={-8}>Ratings use all seasons, including games for other teams. Anyone yet to play isn't listed.</Text>
        {(["skaters", "goalies"] as const).map((kind) => (
          <Table key={kind} fz="sm" withTableBorder>
            <Table.Thead><Table.Tr><Table.Th>{kind === "skaters" ? "Skater" : "Goalie"}</Table.Th><Table.Th ta="right">Rating</Table.Th><Table.Th ta="right">{kind === "skaters" ? "Shots" : "Faced"}</Table.Th></Table.Tr></Table.Thead>
            <Table.Tbody>{roster(kind).map(({ p, r }) => (
              <Table.Tr key={p.id}><Table.Td><PlayerLink id={p.id} name={p.name} /></Table.Td><Table.Td ta="right"><Rating r={r} goalie={kind === "goalies"} /></Table.Td>
                <Table.Td ta="right" className="num">{r?.shots ?? 0}</Table.Td></Table.Tr>))}</Table.Tbody>
          </Table>
        ))}
        <ColourKey />
        {coming.length > 0 && <><Title order={2}>Coming up</Title><div className="night-games">{coming.slice(0, 4).map((g) => <PwhlUpcomingCard key={g.date} g={g} />)}</div></>}
        {games.length > 0 && <><Title order={2}>Games</Title><div className="night-games">{games.map((g) => <PwhlGameCard key={g.id} g={g} />)}</div></>}
      </>
    );
  }}</Page>;
}

/** Every player with a shot, skaters and goalies. */
const everyone = (d: Pwhl) => [...d.skaters, ...d.goalies];

function PlayerBlock({ d, id }: { d: Pwhl; id: number }) {
  const p = everyone(d).find((x) => x.id === id);
  if (!p) return <Missing what="player" />;
  const goalie = p.pos === "G", kind = goalie ? "goalies" : "skaters";
  const pooled = rate(d, kind, null).find((r) => r.id === id)!;
  const years = Object.keys(p.box).map(Number).sort((a, b) => b - a);
  const cls = call(pooled.rating, pooled.se);
  return (
    <>
      <div>
        <Group gap="sm"><TeamChip pwhl to home code={p.team} /><Title order={2}>{p.name}</Title></Group>
        <Text size="sm" c="dimmed">{goalie ? "Goalie" : p.pos === "D" ? "Defence" : "Forward"}{p.former && ` · formerly ${p.former}`}</Text>
      </div>
      <div className="panel" style={{ padding: "10px 12px" }}>
        <Text size="sm">{goalie ? "Saving" : "Shooting"}, all seasons: {cls === "even" ? "can't tell her from average yet" : cls === "good" ? "clearly above average" : "clearly below average"}</Text>
        <div style={{ width: "fit-content", marginTop: 4 }}><Rating r={pooled} goalie={goalie} /></div>
        <Text size="xs" c="dimmed">{pooled.shots} shots · {Math.round(pooled.own * 100)}% her own record, the rest the average</Text>
      </div>
      <Table fz="sm" withTableBorder>
        <Table.Thead><Table.Tr><Table.Th>Season</Table.Th><Table.Th ta="right">Rating</Table.Th><Table.Th ta="right">GP</Table.Th>
          <Table.Th ta="right">{goalie ? "GA / xGA" : "G-A"}</Table.Th><Table.Th ta="right">{goalie ? "Faced" : "xG"}</Table.Th></Table.Tr></Table.Thead>
        <Table.Tbody>{years.map((y) => {
          const r = rate(d, kind, y).find((x) => x.id === id), b = p.box[y];
          return (
            <Table.Tr key={y}><Table.Td>{season(y)}</Table.Td><Table.Td ta="right"><Rating r={r} goalie={goalie} /></Table.Td><Table.Td ta="right" className="num">{b[0]}</Table.Td>
              <Table.Td ta="right" className="num">{goalie ? `${r?.goals ?? 0} / ${(r?.xg ?? 0).toFixed(1)}` : `${b[1]}-${b[2]}`}</Table.Td>
              <Table.Td ta="right" className="num">{goalie ? r?.shots ?? 0 : (r?.xg ?? 0).toFixed(1)}</Table.Td></Table.Tr>);
        })}</Table.Tbody>
      </Table>
    </>
  );
}

export function PwhlPlayerPage() {
  const id = Number(useParams().id);
  return <Page>{(d) => {
    const p = everyone(d).find((x) => x.id === id);
    const games = new Map(d.games.map((g) => [g.id, g]));
    return (
      <>
        <PlayerBlock d={d} id={id} />
        {p && p.log.length > 0 && <>
          <Title order={2}>This season, game by game</Title>
          <Table fz="sm" withTableBorder>
            <Table.Thead><Table.Tr><Table.Th>Game</Table.Th><Table.Th ta="right">{p.pos === "G" ? "Faced" : "G-A"}</Table.Th><Table.Th ta="right">{p.pos === "G" ? "xGA" : "Shots"}</Table.Th><Table.Th ta="right">{p.pos === "G" ? "Min" : "xG"}</Table.Th></Table.Tr></Table.Thead>
            <Table.Tbody>{[...p.log].reverse().map(([gid, g, a, min, shots, xg]) => { const game = games.get(gid)!; return (
              <Table.Tr key={gid}><Table.Td><Anchor component={Link} to={`/pwhl/game/${gid}`} size="sm">{niceDate(game.date, false)} · {game.away} at {game.home}</Anchor></Table.Td>
                <Table.Td ta="right" className="num">{p.pos === "G" ? shots : `${g}-${a}`}</Table.Td><Table.Td ta="right" className="num">{p.pos === "G" ? xg.toFixed(1) : shots}</Table.Td>
                <Table.Td ta="right" className="num">{p.pos === "G" ? Math.round(min) : xg.toFixed(2)}</Table.Td></Table.Tr>); })}</Table.Tbody>
          </Table>
        </>}
        {p && <Anchor component={Link} to={`/pwhl/compare?a=${p.id}`} size="sm">Compare with another player →</Anchor>}
        <ConfidencePicker />
        <Note />
      </>
    );
  }}</Page>;
}

export function PwhlCompare() {
  const [params, setParams] = useSearchParams();
  return <Page>{(d) => {
    const data = everyone(d).map((p) => ({ value: String(p.id), label: `${p.name} (${p.team})` })).sort((a, b) => a.label.localeCompare(b.label));
    const pick = (key: "a" | "b") => (
      <Select aria-label={key === "a" ? "First player" : "Second player"} placeholder="Pick a player" searchable clearable data={data} value={params.get(key)}
        onChange={(v) => setParams((p) => { if (v) p.set(key, v); else p.delete(key); return p; }, { replace: true })} />
    );
    return (
      <>
        <Head title="Compare">Two players side by side. If both are grey, we can't separate them from average, let alone from each other.</Head>
        <Note />
        <ConfidencePicker />
        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="lg">
          {(["a", "b"] as const).map((k) => <div key={k} style={{ display: "grid", gap: 10, alignContent: "start" }}>{pick(k)}{params.get(k) && <PlayerBlock d={d} id={Number(params.get(k))} />}</div>)}
        </SimpleGrid>
      </>
    );
  }}</Page>;
}

/** Half rink, goal at the top. Filled = goal; bigger = better chance. */
function ShotMap({ shots, code }: { shots: PwhlDetail["shots"]; code: string }) {
  const mine = shots.filter((s) => s.team === code);
  return (
    <div className="panel" style={{ padding: 8 }}>
      <Group gap={6}><TeamChip pwhl code={code} /><Text size="xs" c="dimmed">{mine.length} shots, {mine.reduce((t, s) => t + s.xg, 0).toFixed(1)} xG</Text></Group>
      <svg viewBox="-43.5 -1 87 91" width="100%" role="img" aria-label={`${code} shot map`}>
        <path d="M-42.5,89 V28 Q-42.5,0 -14,0 H14 Q42.5,0 42.5,28 V89" fill="none" stroke="var(--chart-less)" strokeWidth=".5" />
        <line x1="-42" x2="42" y1="11" y2="11" stroke="var(--chart-less)" strokeWidth=".4" />
        <line x1="-42.5" x2="42.5" y1="64" y2="64" stroke="var(--chart-less)" strokeWidth="1" />
        <rect x="-3" y="7.5" width="6" height="3.5" fill="none" stroke="var(--chart-less)" strokeWidth=".5" />
        {mine.map((s, i) => <circle key={i} cx={s.y} cy={Math.min(88, 100 - s.x)} r={1 + Math.sqrt(s.xg) * 4}
          fill={s.goal ? "var(--chart-more)" : "none"} stroke="var(--chart-more)" strokeWidth=".5" opacity={s.goal ? 1 : 0.65}>
          <title>{`${s.name}: ${s.xg.toFixed(2)} xG${s.goal ? ", goal" : ""}`}</title></circle>)}
      </svg>
    </div>
  );
}

export function PwhlGamePage() {
  const id = useParams().id ?? "";
  const detail = usePwhlGame(id);
  return <Page>{(d) => {
    const g = d.games.find((x) => String(x.id) === id);
    if (!g) return <Missing what="game this season" />;
    if (detail.error) return <LoadError message={detail.error} />;
    const x = detail.data;
    if (!x || String(x.id) !== id) return <Loading />;
    return (
      <>
        <div>
          <Title order={1}>{g.away} at {g.home}</Title>
          <Text size="sm" c="dimmed">{niceDate(g.date)} · {x.venue}</Text>
        </div>
        <div className="night-games"><PwhlGameCard g={g} details={false} /></div>
        <Title order={2}>Where the shots came from</Title>
        <SimpleGrid cols={2} spacing="xs"><ShotMap shots={x.shots} code={g.away} /><ShotMap shots={x.shots} code={g.home} /></SimpleGrid>
        <Text size="xs" c="dimmed" mt={-8}>Filled = goal. Bigger circle = better chance. Shots on goal only, empty net left out.</Text>
        <Title order={2}>Goals</Title>
        <Table fz="sm" withTableBorder><Table.Tbody>{x.goals.map((s, i) => (
          <Table.Tr key={i}><Table.Td className="num">{s.period} {s.time}</Table.Td><Table.Td><TeamChip pwhl code={s.team} home={s.team === g.home} /></Table.Td>
            <Table.Td><PlayerLink id={s.scorer} name={s.name} />{s.tag && ` (${s.tag})`}<Text size="xs" c="dimmed">{s.assists.join(", ") || "Unassisted"}</Text></Table.Td></Table.Tr>))}</Table.Tbody></Table>
        <Title order={2}>Goalies</Title>
        <Table fz="sm" withTableBorder>
          <Table.Thead><Table.Tr><Table.Th>Goalie</Table.Th><Table.Th ta="right">Faced</Table.Th><Table.Th ta="right">GA</Table.Th><Table.Th ta="right">xGA</Table.Th></Table.Tr></Table.Thead>
          <Table.Tbody>{x.goalies.map((p) => <Table.Tr key={p.id}><Table.Td><PlayerLink id={p.id} name={p.name} /> <Text span size="xs" c="dimmed">{p.team}</Text></Table.Td>
            <Table.Td ta="right" className="num">{p.faced}</Table.Td><Table.Td ta="right" className="num">{p.ga}</Table.Td><Table.Td ta="right" className="num">{p.xg.toFixed(1)}</Table.Td></Table.Tr>)}</Table.Tbody>
        </Table>
        {[g.away, g.home].map((code) => (
          <div key={code}>
            <Group gap={6} mb={4}><TeamChip pwhl code={code} home={code === g.home} /><Text fw={600} ff="heading">Skaters</Text></Group>
            <Table fz="sm" withTableBorder>
              <Table.Thead><Table.Tr><Table.Th>Skater</Table.Th><Table.Th ta="right">Min</Table.Th><Table.Th ta="right">G-A</Table.Th><Table.Th ta="right">Shots</Table.Th><Table.Th ta="right">xG</Table.Th></Table.Tr></Table.Thead>
              <Table.Tbody>{x.skaters.filter((p) => p.team === code).sort((a, b) => b.xg - a.xg).map((p) => <Table.Tr key={p.id}><Table.Td><PlayerLink id={p.id} name={p.name} /></Table.Td>
                <Table.Td ta="right" className="num">{Math.round(p.min)}</Table.Td><Table.Td ta="right" className="num">{p.g}-{p.a}</Table.Td><Table.Td ta="right" className="num">{p.shots}</Table.Td><Table.Td ta="right" className="num">{p.xg.toFixed(2)}</Table.Td></Table.Tr>)}</Table.Tbody>
            </Table>
          </div>
        ))}
        <Note />
      </>
    );
  }}</Page>;
}

export const PwhlCredits = () => <Page>{() => (
  <>
    <Head title="Credits & sources">Where the PWHL numbers come from.</Head>
    <Text className="prose">Game data: <Anchor href="https://github.com/sportsdataverse/fastRhockey-pwhl-raw" target="_blank" rel="noreferrer">SportsDataverse's fastRhockey PWHL files</Anchor>, a copy of the HockeyTech feed behind the league's website. Expected goals, ratings and ELO are our own work on that data.</Text>
    <Text className="prose">Team colours are our own approximations. No logos or photos. Unofficial, and not affiliated with or endorsed by the PWHL or its teams.</Text>
    <Note />
  </>
)}</Page>;

export const PwhlOutlook = () => <Page>{(d) => {
  const odds = d.odds;
  if (!odds) return <><Head title="Season outlook">Playoff chances need the schedule for the rest of the season.</Head><Note /></>;
  return (
    <>
      <Head title="Season outlook">
        Top four of six in each conference make the playoffs, so with nothing to go on every team would be at 67%. Odds near that mean we can't tell yet.
      </Head>
      <Note />
      <Text size="sm" className="prose"><b>Very early.</b> Ratings come mostly from past seasons, and rosters have changed a lot. They don't count who moved.</Text>
      <Text size="sm" className="prose">Tested on the three past seasons, pre-season and early odds were barely better than giving every team the same chance. They only became useful around halfway.</Text>
      {["East", "West"].map((conf) => (
        <div key={conf}>
          <Title order={2} mb={6}>{conf}</Title>
          <Table fz="sm" withTableBorder>
            <Table.Thead><Table.Tr><Table.Th>Team</Table.Th><Table.Th ta="right">Playoffs</Table.Th><Table.Th ta="right">Now</Table.Th><Table.Th ta="right">Likely points</Table.Th></Table.Tr></Table.Thead>
            <Table.Tbody>{odds.rows.filter((r) => r.conference === conf).sort((a, b) => b.playoffs - a.playoffs).map((r) => (
              <Table.Tr key={r.code}>
                <Table.Td><TeamChip pwhl to home code={r.code} /></Table.Td>
                <Table.Td ta="right">
                  <span className="num">{Math.round(r.playoffs * 100)}%</span>
                  <div className="pbar-track" style={{ height: 4, width: 72, marginLeft: "auto" }} aria-hidden><div className="pbar-fill even" style={{ width: `${r.playoffs * 100}%` }} /></div>
                </Table.Td>
                <Table.Td ta="right" className="num">{r.points}</Table.Td>
                <Table.Td ta="right" className="num">{r.low}–{r.high}</Table.Td>
              </Table.Tr>))}</Table.Tbody>
          </Table>
        </div>
      ))}
      <Text size="xs" c="dimmed" className="prose">
        {odds.sims.toLocaleString("en-US")} simulated seasons from ELO and home ice, each starting with a nudge to every team's strength. Points: 3 for a regulation win, 2 for an overtime or shootout win, 1 for an overtime or shootout loss. Ties go to regulation wins, then a coin flip. "Likely points" covers 8 runs in 10.
      </Text>
    </>
  );
}}</Page>;
