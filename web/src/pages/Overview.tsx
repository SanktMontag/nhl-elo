import { ActionIcon, Anchor, Group, Select, SimpleGrid, Stack, Table, Text, Title } from "@mantine/core";
import { IconX } from "@tabler/icons-react";
import { useSyncExternalStore } from "react";
import { Link, useSearchParams } from "react-router";
import type { ReactNode } from "react";
import { FORWARD, loadCsv, seasonLabel, useLoad, useMeta, type HistoryRow, type RatingRow, type SkaterRow } from "../data";
import { niceDate, Signed, z } from "../format";
import { resultWord } from "../lib/teams";
import { ColourKey, ConfidencePicker } from "../components/Guide";
import { getLevel } from "../lib/confidence";
import { codeByName, type EloPrediction, type EloTeam, type SimTeam, type TeamXgGame } from "../lib/teams";
import {
  bubble, DESERVED_GAP, isUpset, lastNight, movers, nextSlate, realOrGrey, scorecard, teamSnapshot, VERDICT_WORDS,
  type CalibrationBin, type EloGame, type Mover, type NightGame, type RecordVsPlay, type SeasonAccuracy, type SimSnapshot, type TeamGameRow,
} from "../lib/overview";
import { getTeam, setTeam, subscribeTeam } from "../lib/myTeam";
import { skaterPelo } from "../lib/pelo";
import { leagueRuns } from "../lib/goalieForm";
import { StatTile } from "../components/StatTile";
import { TeamStripe } from "../components/TeamStripe";
import { LoadError, Loading } from "../components/States";

const MIN_5V5 = 150;   // minutes before a 5v5 rating is listed among the leaders
const MIN_IXG = 4;     // expected goals on his own shots before a skater can run hot or cold

const odds = (p: number) => (p >= 0.995 ? ">99%" : p > 0 && p < 0.005 ? "<1%" : `${Math.round(p * 100)}%`);
const ordinal = (n: number) => `${n}${["th", "st", "nd", "rd"][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10 < 4 ? n % 10 : 0]}`;

function SectionHead({ title, to, more, children }: { title: string; to?: string; more?: string; children?: ReactNode }) {
  return (
    <div>
      <Group justify="space-between" align="baseline" wrap="nowrap" gap="sm">
        <Title order={2}>{title}</Title>
        {to && <Anchor component={Link} to={to} size="sm" style={{ whiteSpace: "nowrap" }}>{more ?? "See all"} →</Anchor>}
      </Group>
      {children && <Text size="sm" c="dimmed" className="prose">{children}</Text>}
    </div>
  );
}

// ---------------------------------------------------------------- last night / tonight

/** The reader's calendar date, offset by days, as YYYY-MM-DD. */
function localDay(offset: number) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function GameCard({ g }: { g: NightGame }) {
  const side = (code: string, goals: number, xg: number | null) => (
    <div className="gc-row">
      <Text fw={code === g.winner ? 700 : 500} ff="heading" size="lg" style={{ whiteSpace: "nowrap" }}><TeamStripe code={code} h={18} />{code}</Text>
      <Text fw={code === g.winner ? 700 : 500} ff="heading" size="lg" className="num">{goals}</Text>
      <Text size="xs" c="dimmed" className="num" ta="right">{xg == null ? "" : `${xg.toFixed(1)} xG`}</Text>
    </div>
  );
  const upset = isUpset(g.winnerChance);
  return (
    <Link to={`/game/${g.id}`} className="panel game-card" aria-label={`${g.awayName} ${g.awayGoals}, ${g.homeName} ${g.homeGoals}${g.extra ? ` (${g.extra})` : ""}: game page`}>
      {side(g.away, g.awayGoals, g.awayXg)}
      {side(g.home, g.homeGoals, g.homeXg)}
      <Text size="xs" c="dimmed">
        {g.extra ? `Final (${g.extra})` : "Final"}{g.verdict && <> · <Text span size="xs" fw={600} c="var(--mantine-color-text)">{VERDICT_WORDS[g.verdict]}</Text></>}
      </Text>
      <Text size="xs" c="dimmed">
        {upset ? `Upset: ${g.winner} had a ${odds(g.winnerChance)} chance` : `${g.winner} had a ${odds(g.winnerChance)} chance`}
      </Text>
    </Link>
  );
}

function Tonight({ date, games }: ReturnType<typeof nextSlate>) {
  if (!date || !games.length) return null;
  return (
    <div className="panel">
      <Group justify="space-between" px="sm" pt="xs">
        <Text fw={600} ff="heading">{date === localDay(0) ? "Tonight" : date === localDay(1) ? "Tomorrow" : "Next up"} · {niceDate(date, false)}</Text>
        <Anchor component={Link} to="/games" size="xs">Schedule →</Anchor>
      </Group>
      <Table verticalSpacing={3} fz="sm">
        <Table.Tbody>
          {games.map((g) => (
            <Table.Tr key={g.id}>
              <Table.Td><TeamStripe code={g.away} /><Anchor component={Link} to={`/teams/${g.away}`} size="sm">{g.away}</Anchor> at <TeamStripe code={g.home} /><Anchor component={Link} to={`/teams/${g.home}`} size="sm">{g.home}</Anchor></Table.Td>
              <Table.Td ta="right" className="num">{odds(g.awayChance)} – {odds(g.homeChance)}</Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      <Text size="xs" c="dimmed" px="sm" pb="xs">Win chances, away – home.</Text>
    </div>
  );
}

// ---------------------------------------------------------------- real or grey

const AXIS: [number, number] = [0.38, 0.62];
const at = (v: number) => `${Math.min(100, Math.max(0, ((v - AXIS[0]) / (AXIS[1] - AXIS[0])) * 100))}%`;

/** The 5v5 xG share as a dot, its range as a band, 50% as the centre line. Coloured only when the band clears 50%. */
function RangeBar({ r }: { r: RecordVsPlay }) {
  const s = r.xg.share;
  if (s == null) return null;
  return (
    <div className={`rbar ${r.verdict}`} role="img"
      aria-label={`5v5 xG share ${(s * 100).toFixed(1)}%${r.lo != null ? `, range ${(r.lo * 100).toFixed(1)} to ${(r.hi! * 100).toFixed(1)}%` : ""}`}>
      <div className="rbar-axis" />
      <div className="rbar-mid" style={{ left: "50%" }} />
      {r.lo != null && <div className="rbar-band" style={{ left: at(r.lo), width: `calc(${at(r.hi!)} - ${at(r.lo)})` }} />}
      <div className="rbar-dot" style={{ left: at(s) }} />
    </div>
  );
}

function verdictLine(r: RecordVsPlay) {
  if (r.verdict === "even") return "can't tell yet: within the range of even";
  return r.verdict === "good" ? "clearly above even" : "clearly below even";
}

/** Every team, best 5v5 play first: the site version of the weekly "Real or grey?" card. */
function AllTeams({ rows }: { rows: RecordVsPlay[] }) {
  const sorted = [...rows].filter((r) => r.xg.share != null).sort((a, b) => b.xg.share! - a.xg.share!);
  const flagged = new Set(sorted.filter((r) => r.verdict !== "even" && r.recordAbove !== (r.xg.share! > 0.5)).map((r) => r.code));
  return (
    <div className="panel rog-all">
      <div className="rog-all-row rog-all-head" aria-hidden>
        <span />
        <div className="rog-all-axis">
          {[0.4, 0.5, 0.6].map((v) => <span key={v} style={{ left: at(v) }} className={v === 0.5 ? "mid" : ""}>{v * 100}%</span>)}
        </div>
        <span className="num">xG share</span>
        <span className="num">Record</span>
      </div>
      {sorted.map((r) => (
        <div key={r.code} className="rog-all-row">
          <Anchor component={Link} to={`/teams/${r.code}`} size="sm" fw={600} ff="heading" style={{ whiteSpace: "nowrap" }}>
            <TeamStripe code={r.code} h={14} />{r.code}
          </Anchor>
          <RangeBar r={r} />
          <Text span size="sm" fw={600} className={`num ${r.verdict}`} ta="right">{((r.xg.share ?? 0) * 100).toFixed(1)}%</Text>
          <Text span size="xs" c="dimmed" className="num" ta="right">{r.record}{flagged.has(r.code) ? " *" : ""}</Text>
        </div>
      ))}
      <Text size="xs" c="dimmed" mt={6}>
        {flagged.size
          ? <>* Record and 5v5 play point opposite ways: {[...flagged].join(", ")}.</>
          : "No team's record clearly disagrees with its 5v5 play right now."}
      </Text>
    </div>
  );
}

function RecordRows({ rows, empty }: { rows: RecordVsPlay[]; empty: string }) {
  if (!rows.length) return <Text size="sm" c="dimmed">{empty}</Text>;
  return (
    <Stack gap={10}>
      {rows.map((r) => (
        <div key={r.code} className="rog-row">
          <Group justify="space-between" align="baseline" wrap="nowrap" gap="xs">
            <span><TeamStripe code={r.code} /><Anchor component={Link} to={`/teams/${r.code}`} size="sm" fw={600}>{r.name}</Anchor></span>
            <Text span className={`num ${r.verdict}`} fw={700} ff="heading">{((r.xg.share ?? 0) * 100).toFixed(1)}%</Text>
          </Group>
          <RangeBar r={r} />
          <Text size="xs" c="dimmed">{r.record} · {ordinal(r.ptsRank)} in points % · xG share {verdictLine(r)}</Text>
        </div>
      ))}
    </Stack>
  );
}

// ---------------------------------------------------------------- the race

function MoverRow({ m }: { m: Mover }) {
  const pts = Math.round(m.change * 100);
  return (
    <Table.Tr>
      <Table.Td><TeamStripe code={m.code} /><Anchor component={Link} to={`/teams/${m.code}`} size="sm">{m.name}</Anchor></Table.Td>
      <Table.Td ta="right" className="num">{odds(m.before)} → {odds(m.after)}</Table.Td>
      <Table.Td ta="right" className="num" fw={600}>{pts > 0 ? `▲ ${pts}` : `▼ ${-pts}`}</Table.Td>
    </Table.Tr>
  );
}

function Meter({ p }: { p: number }) {
  return (
    <div className="pbar-track" style={{ height: 4, width: 72 }} aria-hidden>
      <div className="pbar-fill even" style={{ width: `${p * 100}%` }} />
    </div>
  );
}

// ---------------------------------------------------------------- leaders

type Leader = { id: number; name: string; team: string; v: number; m?: number };

function Leaders({ title, note, rows, value, to }: { title: string; note: string; rows: Leader[]; value: (v: number, m?: number) => ReactNode; to: string }) {
  return (
    <div className="panel">
      <Group justify="space-between" px="sm" pt="xs" wrap="nowrap">
        <Text fw={600} ff="heading">{title}</Text>
        <Anchor component={Link} to={to} size="xs" style={{ whiteSpace: "nowrap" }}>See all →</Anchor>
      </Group>
      <Text size="xs" c="dimmed" px="sm">{note}</Text>
      <Table verticalSpacing={4} fz="sm">
        <Table.Tbody>
          {rows.map((r, i) => (
            <Table.Tr key={r.id}>
              <Table.Td w={28} c="dimmed" className="num">{i + 1}</Table.Td>
              <Table.Td><Anchor component={Link} to={`/player/${r.id}`} size="sm">{r.name}</Anchor></Table.Td>
              <Table.Td c="dimmed">{r.team}</Table.Td>
              <Table.Td ta="right">{value(r.v, r.m)}</Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </div>
  );
}


type Mv = Leader & { g?: number; ixg?: number; from?: number; to?: number; xga?: number };
type GoalieGame = { game_id: number; date: string; player_id: number; name: string; team: string; ga: number; xga_faced: number };
const RUN = 10;   // games in a goalie's run, as on the goalie pages
/** "ordinary" when luck does it 1 time in 5 or more, else "about 1 in N" */
const rarity = (p: number) => (p >= 0.2 ? "ordinary" : `a 1-in-${p < 0.01 ? "100+" : Math.round(1 / p)} run`);
const signed1 = (v: number) => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(1)}`;
const fmtP = (v: number) => { const r = Math.round(v); return r === 0 ? "0" : `${r > 0 ? "+" : "−"}${Math.abs(r)}`; };

/** A leader box with two short lists (up and down). */
function UpDown({ title, note, groups, value, to }: { title: string; note: string; groups: [string, Mv[]][]; value: (x: Mv) => ReactNode; to: string }) {
  return (
    <div className="panel">
      <Group justify="space-between" px="sm" pt="xs" wrap="nowrap">
        <Text fw={600} ff="heading">{title}</Text>
        <Anchor component={Link} to={to} size="xs" style={{ whiteSpace: "nowrap" }}>See all →</Anchor>
      </Group>
      <Text size="xs" c="dimmed" px="sm">{note}</Text>
      <Table verticalSpacing={3} fz="sm">
        <Table.Tbody>
          {groups.flatMap(([label, rows]) => [
            <Table.Tr key={label}><Table.Td colSpan={3} pt={6} pb={0}><Text size="xs" fw={600} c="dimmed" tt="uppercase">{label}</Text></Table.Td></Table.Tr>,
            ...rows.map((x) => (
              <Table.Tr key={`${label}-${x.id}`}>
                <Table.Td><Anchor component={Link} to={`/player/${x.id}`} size="sm">{x.name}</Anchor></Table.Td>
                <Table.Td c="dimmed">{x.team}</Table.Td>
                <Table.Td ta="right">{value(x)}</Table.Td>
              </Table.Tr>
            )),
          ])}
        </Table.Tbody>
      </Table>
    </div>
  );
}


// ---------------------------------------------------------------- your team

function TeamPicker({ teams, value, size = "sm" }: { teams: EloTeam[]; value: string | null; size?: "xs" | "sm" }) {
  return (
    <Select aria-label="Your team" placeholder="Pick your team" size={size} w={220} searchable value={value}
      data={[...teams].sort((a, b) => a.Team.localeCompare(b.Team)).map((t) => ({ value: t.Abbrev, label: t.Team }))}
      onChange={(v) => setTeam(v)} comboboxProps={{ withinPortal: true }} />
  );
}

function YourTeam({ snap, teams }: { snap: NonNullable<ReturnType<typeof teamSnapshot>>; teams: EloTeam[] }) {
  const { last, next, play, move } = snap;
  const where = (home: boolean, opp: string) => `${home ? "vs" : "at"} ${opp}`;
  return (
    <div className="panel your-team">
      <Group justify="space-between" wrap="wrap" gap="xs">
        <Group gap={8} align="baseline" wrap="nowrap">
          <Text size="xs" c="dimmed" tt="uppercase" fw={600} style={{ letterSpacing: "0.06em" }}>Your team</Text>
          <span><TeamStripe code={snap.code} h={22} /><Anchor component={Link} to={`/teams/${snap.code}`} fw={700} ff="heading" size="lg">{snap.name}</Anchor></span>
        </Group>
        <Group gap={6} wrap="nowrap">
          <TeamPicker teams={teams} value={snap.code} size="xs" />
          <ActionIcon variant="subtle" color="gray" aria-label="Stop following this team" onClick={() => setTeam(null)}><IconX size={16} /></ActionIcon>
        </Group>
      </Group>
      <SimpleGrid cols={{ base: 2, sm: 3, lg: 5 }} spacing="sm" mt="sm">
        <StatTile label="Rating" value={snap.elo} sub={`#${snap.rank} in the league`}
          help="ELO strength rating. 1500 is average; a 100-point edge makes a team about a 64% favourite on neutral ice." />
        <StatTile label="Record" value={snap.record} sub={`${snap.pts} points in ${snap.gp} games`}
          help="Wins, regulation losses, overtime or shootout losses, and standings points." />
        {last && <StatTile label="Last game" value={`${resultWord(last.result)} ${last.gf}–${last.ga}`}
          sub={`${where(last.home, last.opp)} · ${niceDate(last.date, false)}`} note={`Had a ${odds(last.chance)} chance`}
          help="The latest result, and the model's chance of winning before the game." />}
        {next && <StatTile label="Next game" value={where(next.home, next.opp)} sub={`${odds(next.chance)} to win · ${niceDate(next.date, false)}`}
          help="The next scheduled game and the model's win chance, including home ice." />}
        {snap.playoffs != null && <StatTile label="Makes the playoffs" value={odds(snap.playoffs)}
          sub={move ? `${move.change >= 0 ? "▲" : "▼"} ${Math.abs(Math.round(move.change * 100))} since ${niceDate(move.since, false)}` : undefined}
          help="Share of 10,000 simulated seasons in which the team makes the playoffs, and the change in percentage points over about a week." />}
      </SimpleGrid>
      {play && play.xg.share != null && (
        <div style={{ marginTop: 12 }}>
          <Group justify="space-between" align="baseline" wrap="nowrap">
            <Text size="sm">5v5 expected-goal share: {verdictLine(play)}</Text>
            <Text span className={`num ${play.verdict}`} fw={700} ff="heading">{(play.xg.share * 100).toFixed(1)}%</Text>
          </Group>
          <RangeBar r={play} />
          <Text size="xs" c="dimmed">{play.recordAbove ? "Above" : "Below"}-average points % ({ordinal(play.ptsRank)}), {play.recordAbove === (play.xg.share > 0.5) ? "in line with" : "pointing the other way from"} its 5v5 play.</Text>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- model scorecard

function Scorecard({ sc }: { sc: ReturnType<typeof scorecard> }) {
  if (!sc.cur) return null;
  const pc = (v: number) => `${(v * 100).toFixed(1)}%`;
  return (
    <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="md">
      <StatTile label="Favourite won, this season" value={pc(sc.cur.pick_pct)}
        sub={`±${(sc.margin! * 100).toFixed(1)} · ${sc.cur.games} games`}
        help={`Share of games won by the team the model favoured before the game. ± is the range at ${getLevel()}% confidence: a few hundred games is still a small sample.`} />
      {sc.longRun != null && <StatTile label="Favourite won, long run" value={pc(sc.longRun)}
        sub={`${sc.seasons} seasons, ${sc.games.toLocaleString()} games`}
        help="The same share over every finished season since 2005-06. Hockey is close to a coin flip: even the best model gets about 4 in 10 wrong." />}
      {sc.typical && <StatTile label="Are its odds honest?" value={pc(sc.typical.actual)}
        sub={`won when it said ${pc(sc.typical.predicted)}`} note={`Every band with 1,000+ games within ${(sc.worst * 100).toFixed(1)} points`}
        help="Calibration: games grouped by the favourite's pre-game chance. Teams given about 62% won about that often, so the percentages mean what they say." />}
    </SimpleGrid>
  );
}

// ---------------------------------------------------------------- page

type Sim = SimTeam & { Conference: string };

/** The hero's opening line. Three wordings for review (TEMP: pick one, then drop the others and ?intro). */
function Intro({ grey, n, v }: { grey: number; n: number; v: string }) {
  const count = (k: number) => <a href="#real-or-grey" className="num hero-count">{k} of {n}</a>;
  if (v === "b") return <>{count(grey)} teams are too close to call: their share of 5v5 expected goals could still be
    above or below 50%.</>;
  if (v === "c") return <>Only {count(n - grey)} teams are clearly better or worse than average at 5v5 so far. The other{" "}
    <span className="num">{grey}</span> are still in the grey area.</>;
  return <>{count(grey)} teams are still in the grey area: on 5v5 expected goals, we can't yet tell whether
    they're better or worse than an average team.</>;
}

export default function Overview() {
  const meta = useMeta();
  const [params] = useSearchParams();
  const season = meta.data?.current_season;
  const data = useLoad(`overview-${season}`, async () => {
    if (!season) return null;
    const [r, sk, teams, games, preds, xg, sim, hist, acc, cal, tg, then, gg] = await Promise.all([
      loadCsv<RatingRow>("ratings.csv"), loadCsv<SkaterRow>(`skaters_${season}.csv`),
      loadCsv<EloTeam>("elo_ratings.csv"), loadCsv<EloGame>("elo_games.csv"), loadCsv<EloPrediction>("elo_predictions.csv"),
      loadCsv<TeamXgGame>(`team_xg_${season}.csv`), loadCsv<Sim>("elo_simulation.csv"), loadCsv<SimSnapshot>("elo_simulation_history.csv"),
      loadCsv<SeasonAccuracy>("elo_accuracy.csv").catch(() => [] as SeasonAccuracy[]),
      loadCsv<CalibrationBin>("elo_calibration.csv").catch(() => [] as CalibrationBin[]),
      loadCsv<TeamGameRow>("elo_team_games.csv"),
      loadCsv<HistoryRow>("ratings_then.csv").catch(() => [] as HistoryRow[]),
      loadCsv<GoalieGame>("goalie_games.csv").catch(() => [] as GoalieGame[]),
    ]);
    return { r, sk, teams, games, preds, xg, sim, hist, acc, cal, tg, then, gg };
  });
  const myTeam = useSyncExternalStore(subscribeTeam, getTeam, () => null);

  if (meta.error) return <LoadError message={meta.error} />;
  if (!meta.data || !data.data) return data.error ? <LoadError message={data.error} /> : <Loading />;

  const { r, sk, teams, games, preds, xg, sim, hist, acc, cal, tg, then, gg } = data.data;
  const code = codeByName(teams);
  const night = lastNight(games, xg, code);
  const slate = nextSlate(preds, code);
  const rog = realOrGrey(teams, xg);
  const intro = params.get("intro") ?? "a";   // TEMP (review): ?intro=a|b|c switches the hero wording; remove once one is chosen
  const race = movers(hist);
  const bub = bubble(sim);
  const sc = scorecard(acc, cal, season!);
  const snap = myTeam ? teamSnapshot(myTeam, teams, tg, preds, rog, sim, hist) : null;

  const info = new Map(sk.map((s) => [s.player_id, s]));
  const byId = new Map(r.map((x) => [x.player_id, x]));
  const top = (pick: (x: RatingRow) => number | null, margin: (x: RatingRow) => number, keep: (x: RatingRow) => boolean, n = 3): Leader[] =>
    r.filter((x) => keep(x) && pick(x) != null && info.has(x.player_id))
      .sort((a, b) => pick(b)! - pick(a)!).slice(0, n)
      .map((x) => ({ id: x.player_id, name: info.get(x.player_id)!.name, team: info.get(x.player_id)!.team, v: pick(x)!, m: margin(x) }));
  const ev = (pos: (p: string) => boolean) => top((x) => x.ev_net, (x) => z() * (x.ev_net_se ?? Infinity),
    (x) => (x.ev_toi ?? 0) >= MIN_5V5 && pos(info.get(x.player_id)?.pos ?? ""));
  const withRange = (v: number, m?: number, digits = 2) => (
    <span><Signed v={v} digits={digits} margin={m} />{m != null && Number.isFinite(m) && <Text span size="xs" c="dimmed"> ±{m.toFixed(digits)}</Text>}</span>
  );
  const cov = meta.data.seasons[String(season)];
  // Running hot / cold: goals minus expected goals this season; the range is Poisson luck on his expected goals
  const shooters = sk.filter((x) => x.ixg >= MIN_IXG).map((x) => ({ id: x.player_id, name: x.name, team: x.team, v: x.g - x.ixg, m: z() * Math.sqrt(x.ixg), g: x.g, ixg: x.ixg }));
  const hot = [...shooters].sort((a, b) => b.v - a.v).slice(0, 3), cold = [...shooters].sort((a, b) => a.v - b.v).slice(0, 3);
  // pELO risers / fallers: the same season's ice time, rated with today's ratings vs the snapshot two-plus weeks back
  const thenBy = new Map(then.map((x) => [x.player_id, x]));
  const thenDate = then[0]?.date ?? null;
  const moves = sk.filter((x) => (byId.get(x.player_id)?.ev_toi ?? 0) >= MIN_5V5 && thenBy.has(x.player_id)).flatMap((x) => {
    const now = byId.get(x.player_id)!, t = thenBy.get(x.player_id)!;
    const a = skaterPelo(x, now), b = skaterPelo(x, { ...now, ev_net: t.ev_net, ev_net_se: t.ev_net_se ?? null, pp: t.pp, pp_se: t.pp_se ?? null, pk: t.pk, pk_se: t.pk_se ?? null, fin: t.fin, fin_sd: t.fin_sd ?? null });
    return a && b ? [{ id: x.player_id, name: x.name, team: x.team, v: a.pelo - b.pelo, from: b.pelo, to: a.pelo }] : [];
  });
  // Hot goalie, or just luck? Each goalie's last RUN games in net; checked against a league of average goalies
  const byGoalie = new Map<number, GoalieGame[]>();
  for (const g of gg) byGoalie.set(g.player_id, [...(byGoalie.get(g.player_id) ?? []), g]);
  const runs = [...byGoalie.values()].filter((gs) => gs.length >= RUN).map((gs) => {
    const last = [...gs].sort((a, b) => a.date.localeCompare(b.date) || a.game_id - b.game_id).slice(-RUN);
    const xga = last.reduce((t, g) => t + g.xga_faced, 0), ga = last.reduce((t, g) => t + g.ga, 0);
    return { id: last[0].player_id, name: last[0].name, team: last[RUN - 1].team, v: xga - ga, xga };
  });
  const hotG = [...runs].sort((a, b) => b.v - a.v).slice(0, 3), coldG = [...runs].sort((a, b) => a.v - b.v).slice(0, 3);
  const league = hotG.length ? leagueRuns(runs, hotG[0].v, coldG[0].v) : null;
  const risers = [...moves].sort((a, b) => b.v - a.v).slice(0, 3), fallers = [...moves].sort((a, b) => a.v - b.v).slice(0, 3);

  return (
    <Stack gap="xl">
      <div className="prose hero">
        <Title order={1} className="hero-title">Is your team actually good, or just in the grey area?</Title>
        <Text size="lg" mt={6}>
          <Intro grey={rog.grey} n={rog.teams.length} v={intro} />{" "}
          Every number here comes with its range, and gets colour only when the range is clear.
        </Text>
        <Text size="xs" c="dimmed" mt={6}>
          {seasonLabel(season!)} regular season · {cov.games} games through {niceDate(meta.data.last_game)} · updated every night
        </Text>
        {!snap && (
          <Group gap="sm" mt="md" wrap="wrap">
            <Text size="sm" fw={500}>Follow your team:</Text>
            <TeamPicker teams={teams} value={null} />
            <Text size="xs" c="dimmed">Pins its card to the top of this page, on this device.</Text>
          </Group>
        )}
      </div>

      {snap && <YourTeam snap={snap} teams={teams} />}

      {(night.games.length > 0 || slate.games.length > 0) && (
        <Stack gap="sm">
          <SectionHead title={night.date ? `${night.date === localDay(0) ? "Earlier today" : night.date === localDay(-1) ? "Last night" : "Latest games"} · ${niceDate(night.date, false)}` : "Games"} to="/games" more="All games">
            Score, expected goals for each side, and whether the winner earned it (ahead by {DESERVED_GAP} xG or more),
            stole one (behind by that much) or won a coin flip. One game is mostly luck, so none of this is coloured.
          </SectionHead>
          <div className="night">
            {night.games.length > 0 && (
              <div className="night-games">{night.games.map((g) => <GameCard key={g.id} g={g} />)}</div>
            )}
            <div className="night-next"><Tonight {...slate} /></div>
          </div>
        </Stack>
      )}

      <Stack gap="sm" id="real-or-grey" style={{ scrollMarginTop: 72 }}>
        <SectionHead title="Real or grey?" to="/teams" more="All teams">
          Teams whose record and 5v5 play point opposite ways. The dot is the team's share of 5v5 expected goals, the band
          its range at {getLevel()}% confidence, the line 50%. Blue or red only when the band clears 50%.
        </SectionHead>
        <ConfidencePicker />
        <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md">
          <div className="panel" style={{ padding: "10px 12px" }}>
            <Text fw={600} ff="heading" mb={2}>Better than their record</Text>
            <Text size="xs" c="dimmed" mb="sm">Below-average points %, but winning the 5v5 chances.</Text>
            <RecordRows rows={rog.better.slice(0, 3)} empty="No team's record is short of its play right now." />
          </div>
          <div className="panel" style={{ padding: "10px 12px" }}>
            <Text fw={600} ff="heading" mb={2}>Record flatters them</Text>
            <Text size="xs" c="dimmed" mb="sm">Above-average points %, but losing the 5v5 chances.</Text>
            <RecordRows rows={rog.flattered.slice(0, 3)} empty="No team's record is ahead of its play right now." />
          </div>
        </SimpleGrid>
        <Text fw={600} ff="heading" mt="xs">All {rog.teams.length} teams, best 5v5 play first</Text>
        <AllTeams rows={rog.teams} />
      </Stack>

      <Stack gap="sm">
        <SectionHead title="The playoff race" to="/outlook" more="Season outlook">
          From 10,000 simulated seasons, rerun every night.
        </SectionHead>
        <SimpleGrid cols={{ base: 1, md: 2, xl: 3 }} spacing="md">
          {race.since && (
            <div className="panel">
              <Text fw={600} ff="heading" px="sm" pt="xs">Biggest movers since {niceDate(race.since, false)}</Text>
              <Text size="xs" c="dimmed" px="sm">Playoff chance then → now, in percentage points.</Text>
              <Table verticalSpacing={3} fz="sm">
                <Table.Tbody>
                  {race.up.map((m) => <MoverRow key={m.code} m={m} />)}
                  {race.down.map((m) => <MoverRow key={m.code} m={m} />)}
                </Table.Tbody>
              </Table>
            </div>
          )}
          {[...bub].map(([conf, ts]) => (
            <div className="panel" key={conf}>
              <Text fw={600} ff="heading" px="sm" pt="xs">On the bubble: {conf}</Text>
              <Text size="xs" c="dimmed" px="sm">Teams with a 25–75% playoff chance.</Text>
              <Table verticalSpacing={3} fz="sm">
                <Table.Tbody>
                  {ts.map((t) => (
                    <Table.Tr key={t.Abbrev}>
                      <Table.Td><TeamStripe code={t.Abbrev} /><Anchor component={Link} to={`/teams/${t.Abbrev}`} size="sm">{t.Team}</Anchor></Table.Td>
                      <Table.Td w={84}><Meter p={t.Playoffs} /></Table.Td>
                      <Table.Td ta="right" className="num" w={48}>{odds(t.Playoffs)}</Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </div>
          ))}
        </SimpleGrid>
      </Stack>

      {sc.cur && (
        <Stack gap="sm">
          <SectionHead title="How the model is doing" to="/accuracy" more="Model accuracy">
            Before every game the model gives each side a win chance. Here's how those calls have held up.
          </SectionHead>
          <Scorecard sc={sc} />
        </Stack>
      )}

      <Stack gap="sm">
        <SectionHead title="Player leaders">
          Adjusted for teammates, opponents, score and zone starts. ± is the range at {getLevel()}% confidence.
        </SectionHead>
        <SimpleGrid cols={{ base: 1, md: 2, lg: 3 }} spacing="md">
          <Leaders title="pELO, skaters" to="/skaters?view=ratings" note="ELO points he adds to his team per game (team ratings are centred at 1500)."
            value={(v, m) => withRange(v, m, 0)}
            rows={sk.filter((x) => (byId.get(x.player_id)?.ev_toi ?? 0) >= MIN_5V5)
              .map((x) => ({ x, p: skaterPelo(x, byId.get(x.player_id)) })).filter((o) => o.p)
              .sort((a, b) => b.p!.pelo - a.p!.pelo).slice(0, 3)
              .map(({ x, p }) => ({ id: x.player_id, name: x.name, team: x.team, v: p!.pelo, m: p!.se == null ? Infinity : z() * p!.se }))} />
          <Leaders title="5v5 forwards" rows={ev((p) => FORWARD.has(p))} value={withRange} to="/skaters?view=ratings&pos=F"
            note="Net expected goals per 60 at 5-on-5, vs average." />
          <Leaders title="5v5 defence" rows={ev((p) => p === "D")} value={withRange} to="/skaters?view=ratings&pos=D"
            note="Net expected goals per 60 at 5-on-5, vs average." />
          <UpDown title="Running hot, running cold" to="/skaters"
            note="Goals minus expected goals on his own shots this season. ± is what luck alone gives on that many chances."
            groups={[["Hot", hot], ["Cold", cold]]}
            value={(x) => <span title={`${x.g} goals on ${x.ixg!.toFixed(1)} expected`}>{withRange(x.v, x.m, 1)}</span>} />
          {thenDate && (
            <UpDown title="pELO risers and fallers" to="/skaters?view=ratings"
              note={`Change in pELO since ${niceDate(thenDate, false)} as his ratings moved, at this season's ice time. Not coloured: no range for a two-week move.`}
              groups={[["Rising", risers], ["Falling", fallers]]}
              value={(x) => <span className="num" title={`${Math.round(x.from!)} to ${Math.round(x.to!)}`}>{fmtP(x.v)}<Text span size="xs" c="dimmed"> {fmtP(x.from!)} → {fmtP(x.to!)}</Text></span>} />
          )}
          {league && (
            <UpDown title="Hot goalie, or just luck?" to="/goalies"
              note={`Goals saved above expected, last ${RUN} games. With ${runs.length} goalies, luck alone would typically make the best ${signed1(league.typicalBest)} and the worst ${signed1(league.typicalWorst)}: so today's best (${signed1(hotG[0].v)}) is ${rarity(league.pBest)} and the worst (${signed1(coldG[0].v)}) ${rarity(league.pWorst)}.`}
              groups={[["Hottest", hotG], ["Coldest", coldG]]}
              value={(x) => <span className="num" title={`last ${RUN} games: ${x.v >= 0 ? "+" : "−"}${Math.abs(x.v).toFixed(1)} on ${x.xga!.toFixed(1)} expected goals against`}>{signed1(x.v)}<Text span size="xs" c="dimmed"> on {x.xga!.toFixed(1)} xGA</Text></span>} />
          )}
        </SimpleGrid>
      </Stack>

      <ColourKey />
      <Text size="xs" c="dimmed" className="prose">
        Leaders need {MIN_5V5}+ 5v5 minutes this season ({MIN_IXG}+ expected goals for running hot or cold).
        <Anchor component={Link} to="/about" size="xs"> How the numbers work</Anchor>.
      </Text>
    </Stack>
  );
}
