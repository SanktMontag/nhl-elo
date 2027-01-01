// PWHL team, player, game, compare and credits pages.
import { MISSES_NOTE } from "../lib/pwhlRate";
import { findUpcoming, matchup } from "../lib/pwhlTeams";
import { PwhlUpcoming } from "./PwhlUpcoming";
import { creation, type Creation } from "../lib/pwhlSkaters";
import { PwhlPlayerBlock as PlayerBlock } from "./PwhlPlayer";
import { IconArrowLeft } from "@tabler/icons-react";
import type { RatingRow } from "../data";
import { getLevel } from "../lib/confidence";
import { PWHL_TUNING } from "../lib/pwhlNights";
import { SpecialTeams } from "../components/SpecialTeams";
import { Night, XgFlow, type Shot } from "./Game";
import { FoldSections, type Fold } from "../components/FoldSections";
import { MiniBars, MiniLine, MiniRanges } from "../components/Minis";
import { TeamOdds } from "../components/TeamOdds";
import { PageTitle } from "../lib/usePageTitle";
import { Anchor, Group, Select, SimpleGrid, Table, Text, Title } from "@mantine/core";
import { Link, Navigate, useParams, useSearchParams } from "react-router";
import { Answer, OddsRows, PartRows, ResultList } from "../components/Answer";
import { isUpset } from "../lib/overview";
import { Loading, LoadError } from "../components/States";
import { GameShotMap } from "../components/GameShotMap";
import { Goals, TeamBand, TeamChip } from "../components/TeamStripe";
import { VerdictBar } from "../components/VerdictBar";
import { niceDate, pct, Signed, z } from "../format";
import { call, rate, season, shareCall, teamMargin, usePwhlGame, usePwhlNights, type Pwhl } from "../lib/pwhl";
import { GameKey, Head, Note, Page, pwhlNight, SlateKey, UpcomingRows } from "./Pwhl";

const Missing = ({ what }: { what: string }) => <Text>No {what} with that address. <Anchor component={Link} to="/pwhl">Back to PWHL</Anchor></Text>;
const PlayerLink = ({ id, name }: { id: number; name: string }) => <Anchor component={Link} to={`/pwhl/player/${id}`} size="sm">{name}</Anchor>;

function Rating({ r }: { r: { rating: number; se: number } | undefined }) {
  if (!r) return <span className="num">–</span>;
  return <VerdictBar v={r.rating} margin={z() * r.se} span={10} cls={call(r.rating, r.se)}
    text={<Signed v={r.rating} digits={1} margin={z() * r.se} />} label={`talent ${r.rating.toFixed(1)} against average`} />;
}

/** ixG/60 against the average for her position. */
function MadeBar({ c }: { c: Creation | undefined }) {
  if (!c) return <span className="num">–</span>;
  const d = c.v - c.avg, cls = Math.abs(d) <= c.m ? "even" : d > 0 ? "good" : "bad";
  return <VerdictBar v={d} margin={c.m} span={0.8} cls={cls} text={<span className={`num ${cls}`}>{c.v.toFixed(2)}</span>} label={`ixG per 60 ${c.v.toFixed(2)}, average ${c.avg.toFixed(2)}`} />;
}

function ShareBar({ share, se, gp }: { share: number; se: number | null; gp: number }) {
  if (se == null) return <span className="num">{pct(share)}</span>;
  const cls = shareCall(share, se, gp);
  return <VerdictBar v={share - 0.5} margin={teamMargin(se, gp)} span={0.12} cls={cls} text={<span className={`num ${cls}`}>{pct(share)}</span>} label={`xG share ${pct(share)}`} />;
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
    const made = creation(d);
    const roster = (kind: "skaters" | "goalies") => {
      const rated = new Map(rate(d, kind, null).map((r) => [r.id, r]));
      return d[kind].filter((p) => p.team === t.code && p.log.some((l) => played.has(l[0])))
        .map((p) => ({ p, r: rated.get(p.id), c: made.get(p.id) }))
        .sort((a, b) => kind === "skaters" ? (b.c ? b.c.v - b.c.avg : -99) - (a.c ? a.c.v - a.c.avg : -99) : (b.r?.rating ?? -99) - (a.r?.rating ?? -99));
    };
    const thisYear = `This season, ${season(d.current_season)}`, over = "Over the years";
    const conference = d.odds?.rows.find((r) => r.code === t.code)?.conference;
    const past = (d.odds_history ?? []).map((h) => h.odds[t.code]).filter((p) => p != null);
    const table = (kind: "skaters" | "goalies") => (
          <Table fz="sm" withTableBorder>
            <Table.Thead><Table.Tr><Table.Th>{kind === "skaters" ? "Skater" : "Goalie"}</Table.Th>{kind === "skaters" ? <><Table.Th ta="right">ixG/60</Table.Th><Table.Th ta="right">Finishing</Table.Th></> : <><Table.Th ta="right">Talent</Table.Th><Table.Th ta="right">Faced</Table.Th></>}</Table.Tr></Table.Thead>
            <Table.Tbody>{roster(kind).map(({ p, r, c }) => (
              <Table.Tr key={p.id}><Table.Td><PlayerLink id={p.id} name={p.name} /></Table.Td>
                {kind === "skaters" ? <><Table.Td ta="right"><MadeBar c={c} /></Table.Td><Table.Td ta="right">{r ? <Signed v={r.rating} digits={1} margin={z() * r.se} /> : "–"}</Table.Td></>
                  : <><Table.Td ta="right"><Rating r={r} /></Table.Td><Table.Td ta="right" className="num">{r?.shots ?? 0}</Table.Td></>}</Table.Tr>))}</Table.Tbody>
          </Table>
    );
    const skaters = roster("skaters").flatMap((x) => (x.c ? [x.c] : [])), nets = roster("goalies").flatMap((x) => (x.r ? [{ v: x.r.rating, m: z() * x.r.se }] : []));
    const small = (x: string) => <Text size="xs" c="dimmed" className="prose">{x}</Text>;
    const folds: Fold[] = [
      ...(past.length > 1 ? [{ id: "odds", group: thisYear, title: "Playoff odds over time", hint: "The chance of finishing in the top four of six", aside: <MiniLine v={past} range={[0, 1]} at={2 / 3} />, body: <TeamOdds pwhl code={t.code} /> }] : []),
      { id: "skaters", group: thisYear, title: "Skaters", hint: "Who creates the most, and who finishes", aside: <MiniBars v={skaters.map((c) => c.v - c.avg)} strong={skaters.map((c) => Math.abs(c.v - c.avg) > c.m)} />,
        body: <>{table("skaters")}{small("ixG/60: the chances she creates this season, against an average forward or defender. Finishing uses all seasons, including games for other teams.")}</> },
      { id: "goalies", group: thisYear, title: "Goalies", hint: "Who's in net, and how much luck is in the numbers", aside: <MiniRanges rows={nets} />,
        body: <>{table("goalies")}{small(`Talent: goals saved per 100 expected, every season, including games for other teams. ${MISSES_NOTE}`)}</> },
      ...(coming.length ? [{ id: "next", group: thisYear, title: "Coming up", hint: `${coming.length} games left`, body: <><UpcomingRows games={coming.slice(0, 6)} /><SlateKey /></> }] : []),
      ...(games.length ? [{ id: "games", group: thisYear, title: "Games", hint: "Every result, and who had the better chances", body: <><ResultList pwhl games={games.map(pwhlNight)} /><GameKey /></> }] : []),
      { id: "elo", group: over, title: "ELO", hint: "After every game since the league began", aside: <MiniLine v={t.history.map((h) => h[1])} at={1500} />, body: <EloLine history={t.history} /> },
      { id: "seasons", group: over, title: "Season by season", hint: "xG share, record and goals", body: (
        <Table fz="sm" withTableBorder>
          <Table.Thead><Table.Tr><Table.Th>Season</Table.Th><Table.Th ta="right">xG share</Table.Th><Table.Th ta="right">Record</Table.Th><Table.Th ta="right">Goals</Table.Th></Table.Tr></Table.Thead>
          <Table.Tbody>{years.map((y) => { const s = t.seasons[y]; return (
            <Table.Tr key={y}><Table.Td>{season(y)}</Table.Td><Table.Td ta="right"><ShareBar share={s.share} se={s.se} gp={s.gp} /></Table.Td>
              <Table.Td ta="right" className="num">{s.record.join("-")}</Table.Td><Table.Td ta="right" className="num">{s.gf}–{s.ga}</Table.Td></Table.Tr>); })}</Table.Tbody>
        </Table> ) },
    ];
    return (
      <>
        <Anchor component={Link} to="/pwhl/teams" size="sm"><Group gap={4}><IconArrowLeft size={14} />Teams</Group></Anchor>
        <TeamBand pwhl code={t.code} />
        <div className="prose">
          <PageTitle name={t.name} />
          <Title order={1}>{t.name}</Title>
          <Text c="dimmed" size="sm">{conference ? `${conference} Conference · ` : ""}{season(d.current_season)} regular season, through {niceDate(d.through)}</Text>
        </div>
        <Answer kicker={`Where they stand · ${season(d.current_season)}`} to={d.odds ? "/pwhl/outlook" : undefined} more="Outlook"
          title={`#${1 + d.teams.filter((x) => x.elo > t.elo).length} of ${d.teams.length} at ELO ${t.elo}${d.odds ? `; playoffs ${Math.round((d.odds.rows.find((r) => r.code === t.code)?.playoffs ?? 0) * 100)}%` : ""}.`}
          sub={`Record ${now ? now.record.join("-") : "0-0-0-0"} (regulation W, OT W, OT L, regulation L).${next ? ` Next: ${next.home === t.code ? `vs ${next.away}` : `at ${next.home}`}, ${niceDate(next.date, false)}, ${Math.round((next.home === t.code ? next.home_chance : 1 - next.home_chance) * 100)}% to win.` : ""}${d.odds ? " 67% playoffs = no information." : ""}`} />
        {t.share != null && d.xg_season === d.current_season && (
          <PartRows groups={[{ label: "This season", rows: [
            { label: "Share of chances", v: t.share, m: teamMargin(t.se!, t.gp), avg: 0.5, ownScale: true, fmt: (x) => pct(x), note: `xG share, ${t.gp} GP` },
            ...matchup(d, t.code).map((r) => ({ label: `${r.label} a game`, v: r.v, m: r.m, avg: r.league, better: r.better, ownScale: true, fmt: (x: number) => Math.max(0, x).toFixed(1), note: `league ${r.league.toFixed(1)}` }))] }]} />
        )}
        <Note />
        <FoldSections key={t.code} items={folds} />
      </>
    );
  }}</Page>;
}

/** Every player with a shot, skaters and goalies. */
const everyone = (d: Pwhl) => [...d.skaters, ...d.goalies];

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
        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="lg">
          {(["a", "b"] as const).map((k) => <div key={k} style={{ display: "grid", gap: 10, alignContent: "start" }}>{pick(k)}{params.get(k) && <PlayerBlock d={d} id={Number(params.get(k))} />}</div>)}
        </SimpleGrid>
      </>
    );
  }}</Page>;
}

export function PwhlGamePage() {
  const id = useParams().id ?? "";
  const nights = usePwhlNights();
  const detail = usePwhlGame(/^\d+$/.test(id) ? id : null);
  return <Page>{(d) => {
    const { next, played } = findUpcoming(d, id);
    if (played) return <Navigate replace to={`/pwhl/game/${played.id}`} />;   // an old preview link, now that the game is over
    if (next) return <PwhlUpcoming d={d} g={next} />;
    const g = d.games.find((x) => String(x.id) === id);
    if (!g) return <Missing what="game this season" />;
    if (detail.error) return <LoadError message={detail.error} />;
    const x = detail.data;
    if (!x || String(x.id) !== id) return <Loading />;
    // the NHL panels' shot shape; the feed has shots on goal only
    const flow: Shot[] = x.shots.map((q) => ({ period: Math.floor(q.t / 1200) + 1, t: q.t, team: q.team, shooter: q.id, goalie: q.goalie, result: q.goal ? "G" as const : "S" as const, shot_type: "shot", x: q.x, y: q.y, state: q.st ?? "EV", xg: q.xg, xg_flurry: q.xg })).sort((a, b) => a.t - b.t);
    const name = (c: string) => d.teams.find((t) => t.code === c)?.name ?? c;
    const emptyNet = x.goals.filter((q) => q.tag === "EN").map((q) => ({ team: q.team, state: "EN", result: "G", xg_flurry: 0 }));
    return (
      <>
        <Anchor component={Link} to={`/pwhl/games?day=${g.date}`} size="sm"><Group gap={4}><IconArrowLeft size={14} />Games</Group></Anchor>
        <div>
          <PageTitle name={`${g.away} ${g.away_goals}–${g.home_goals} ${g.home}, ${niceDate(g.date)}`} />
          <Title order={1}>
            <TeamChip pwhl code={g.away} to />{" "}
            <span className="num"><Goals n={g.away_goals} won={g.away_goals > g.home_goals} />–<Goals n={g.home_goals} won={g.home_goals > g.away_goals} /></span>{" "}
            <TeamChip pwhl code={g.home} home to />
            {g.extra && <Text span c="dimmed" fz="lg"> {g.extra}</Text>}
          </Title>
          <Text c="dimmed" size="sm">{name(g.away)} at {name(g.home)} · {niceDate(g.date)} · {x.venue}</Text>
        </div>
        {(() => {
          const n = pwhlNight(g), ax = g.away_xg, hx = g.home_xg, homeWon = g.home_goals > g.away_goals;
          const title = n.verdict === "earned" ? `${name(n.winner)} carried the play` : n.verdict === "stole" ? `${name(n.winner)} won against the play` : "Close on the chances";
          return (
            <Answer title={`${title}, ${(homeWon ? hx : ax).toFixed(1)}–${(homeWon ? ax : hx).toFixed(1)} in xG.`}
              sub={`${isUpset(n.winnerChance) ? "An upset: " : ""}${n.winner} had a ${Math.round(n.winnerChance * 100)}% chance going in.`}>
              <GameKey />
            </Answer>
          );
        })()}
        <Title order={3}>How the chances added up</Title>
        <XgFlow onGoal A={g.away} H={g.home} names={new Map(x.shots.map((q) => [q.id, q.name]))} shots={flow} />
        <Title order={3}>Where the shots came from</Title>
        <GameShotMap pwhl A={g.away} H={g.home} note="Shots on goal only; empty net left out."
          shots={x.shots.map((s) => ({ team: s.team, x: s.x, y: s.y, xg: s.xg, goal: !!s.goal, label: s.name }))} />
        <Title order={3}>Goals</Title>
        <Table fz="sm" withTableBorder><Table.Tbody>{x.goals.map((s, i) => (
          <Table.Tr key={i}><Table.Td className="num">{s.period} {s.time}</Table.Td><Table.Td><TeamChip pwhl code={s.team} home={s.team === g.home} /></Table.Td>
            <Table.Td><PlayerLink id={s.scorer} name={s.name} />{s.tag && ` (${s.tag})`}<Text size="xs" c="dimmed">{s.assists.join(", ") || "Unassisted"}</Text></Table.Td></Table.Tr>))}</Table.Tbody></Table>
        {nights.data && nights.data.st.some((r) => r.game_id === g.id) && (
          <SpecialTeams season="pwhl" gameId={g.id} A={g.away} H={g.home} level={getLevel()} given={nights.data.st} shots={[...flow, ...emptyNet]}
            goals={{ a: g.away_goals - (g.extra === "SO" && g.away_goals > g.home_goals ? 1 : 0), h: g.home_goals - (g.extra === "SO" && g.home_goals > g.away_goals ? 1 : 0) }} />
        )}
        <Title order={3}>Goalies</Title>
        <Table fz="sm" withTableBorder>
          <Table.Thead><Table.Tr><Table.Th>Goalie</Table.Th><Table.Th ta="right">Faced</Table.Th><Table.Th ta="right">GA</Table.Th><Table.Th ta="right">xGA</Table.Th></Table.Tr></Table.Thead>
          <Table.Tbody>{x.goalies.map((p) => <Table.Tr key={p.id}><Table.Td><PlayerLink id={p.id} name={p.name} /> <Text span size="xs" c="dimmed">{p.team}</Text></Table.Td>
            <Table.Td ta="right" className="num">{p.faced}</Table.Td><Table.Td ta="right" className="num">{p.ga}</Table.Td><Table.Td ta="right" className="num">{p.xg.toFixed(1)}</Table.Td></Table.Tr>)}</Table.Tbody>
        </Table>
        {[g.away, g.home].map((code) => (
          <div key={code}>
            <Group gap={6} mb={4}><TeamChip pwhl code={code} home={code === g.home} /><Text fw={600} ff="heading">Skaters with a shot or a point</Text></Group>
            <Table fz="sm" withTableBorder>
              <Table.Thead><Table.Tr><Table.Th>Skater</Table.Th><Table.Th ta="right">Min</Table.Th><Table.Th ta="right">G-A</Table.Th><Table.Th ta="right">Shots</Table.Th><Table.Th ta="right">xG</Table.Th></Table.Tr></Table.Thead>
              <Table.Tbody>{x.skaters.filter((p) => p.team === code && (p.shots > 0 || p.g + p.a > 0)).sort((a, b) => b.xg - a.xg).map((p) => <Table.Tr key={p.id}><Table.Td><PlayerLink id={p.id} name={p.name} /></Table.Td>
                <Table.Td ta="right" className="num">{Math.round(p.min)}</Table.Td><Table.Td ta="right" className="num">{p.g}-{p.a}</Table.Td><Table.Td ta="right" className="num">{p.shots}</Table.Td><Table.Td ta="right" className="num">{p.xg.toFixed(2)}</Table.Td></Table.Tr>)}</Table.Tbody>
            </Table>
          </div>
        ))}
        {nights.data && nights.data.rows.some((r) => r.game_id === g.id) && (
          <Night A={g.away} H={g.home} level={getLevel()} season="pwhl" all={nights.data.rows.filter((r) => r.team === g.away || r.team === g.home)}
            ratings={rate(d, "goalies", null).map((r) => ({ player_id: r.id, gk_saved_per100: r.rating }) as RatingRow)}
            g={{ game_id: g.id, Date: g.date, Outcome: g.extra ?? "REG", "Home Score": g.home_goals, "Away Score": g.away_goals }}
            given={{ st: nights.data.st, stp: nights.data.stp, tuning: PWHL_TUNING }} />
        )}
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
      <Head title="Season outlook">Top four of six in each conference make the playoffs, so with nothing to go on every team would be at 67%.</Head>
      <Note />
      {(() => {
        const top = [...odds.rows].sort((a, b) => b.playoffs - a.playoffs);
        const near = odds.rows.filter((r) => Math.abs(r.playoffs - 2 / 3) < 0.1).length;
        return <Answer kicker="Playoff chances" title={`${near} of ${odds.rows.length} teams are within 10 points of 67%: too early to tell.`}
          sub={`Highest: ${top[0].code} ${Math.round(top[0].playoffs * 100)}%; lowest: ${top[top.length - 1].code} ${Math.round(top[top.length - 1].playoffs * 100)}%. Ratings come mostly from past seasons and don't count who moved; on past seasons, odds only became useful around halfway.`} />;
      })()}
      <div className="race-pair">
      {["East", "West"].map((conf) => (
        <div key={conf}>
          <Text className="kicker" mb={4}>{conf}</Text>
          <OddsRows pwhl rows={odds.rows.filter((r) => r.conference === conf).sort((a, b) => b.playoffs - a.playoffs)
            .map((r) => ({ code: r.code, p: r.playoffs, note: `${r.points} pts · likely ${r.low}–${r.high}` }))} />
        </div>
      ))}
      </div>
      <Text size="xs" c="dimmed" className="prose">
        Bar: playoff chance. {odds.sims.toLocaleString("en-US")} simulated seasons from ELO and home ice. "Likely" points cover 8 runs in 10.
      </Text>
    </>
  );
}}</Page>;
