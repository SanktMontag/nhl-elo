import { ActionIcon, Anchor, Group, SegmentedControl, Select, Stack, Text, Title } from "@mantine/core";
import { IconX } from "@tabler/icons-react";
import { useMemo, useState, useSyncExternalStore } from "react";
import { Link } from "react-router";
import { FORWARD, loadCsv, seasonLabel, useLoad, useMeta, type HistoryRow, type Meta, type RatingRow, type SkaterRow } from "../data";
import { niceDate, z } from "../format";
import { getLevel } from "../lib/confidence";
import { codeByName, type EloPrediction, type EloTeam, type SimTeam, type TeamXgGame } from "../lib/teams";
import {
  CLEAR_WORDS, isUpset, lastNight, nightGame, movers, nextSlate, realOrGrey, scorecard, teamSnapshot,
  type CalibrationBin, type EloGame, type SeasonAccuracy, type SimSnapshot, type TeamGameRow,
} from "../lib/overview";
import { getTeam, setTeam, subscribeTeam } from "../lib/myTeam";
import { skaterPelo } from "../lib/pelo";
import { leagueRuns } from "../lib/goalieForm";
import { useUpcomingPreviews } from "../components/UpcomingGames";
import { FoldSections } from "../components/FoldSections";
import { TeamWaffle } from "../components/TeamWaffle";
import { LoadError, Loading } from "../components/States";
import { Answer, CLEAR_FAVOURITE, KeyLine, PlayerRows, RACE_CLEAR, RaceRows, ResultList, SlateList, TeamRows, type RaceTeam } from "../components/Answer";

const MIN_5V5 = 150;   // minutes before 5v5 Impact is listed among the leaders
const MIN_IXG = 4;     // expected goals on his own shots before a skater can run hot or cold



// ---------------------------------------------------------------- last night / tonight

/** The reader's calendar date, offset by days, as YYYY-MM-DD. */
function localDay(offset: number) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}


/** The next slate as cards like last night's, with projected-lineup win chances and a Preview button on each. */
function Tonight({ slate, preds, teams, xg, season, c }: {
  slate: ReturnType<typeof nextSlate>; preds: EloPrediction[]; teams: EloTeam[]; xg: TeamXgGame[]; season: Meta["current_season"]; c: (n: string) => string;
}) {
  const upcoming = useMemo(() => preds.filter((p) => p.Date === slate.date), [preds, slate.date]);
  const { previews, chance, failed } = useUpcomingPreviews({ upcoming, preds, teams, xgRows: xg, season, c });
  if (!slate.date || !upcoming.length) return null;
  const title = slate.date === localDay(0) ? "Tonight" : slate.date === localDay(1) ? "Tomorrow" : "Next up";
  const rows = upcoming.map((p) => ({ id: p.game_id, away: c(p.Away), home: c(p.Home), awayChance: chance(p, false) / 100, projected: previews.has(p.game_id) }));
  const closest = [...rows].sort((a, b) => Math.abs(a.awayChance - 0.5) - Math.abs(b.awayChance - 0.5))[0];
  const clear = rows.filter((r) => Math.abs(r.awayChance - 0.5) * 100 >= CLEAR_FAVOURITE - 50).length;
  return (
    <Stack gap={6}>
      <Answer kicker={`${title} · ${niceDate(slate.date, false)} · ${rows.length} ${rows.length === 1 ? "game" : "games"}`} to="/games" more="Schedule"
        title={clear === 0 ? "No clear favourite anywhere." : `${clear} of ${rows.length} ${rows.length === 1 ? "game has" : "games have"} a clear favourite.`}
        sub={`Closest: ${closest.away} at ${closest.home}, ${Math.round(closest.awayChance * 100)}–${100 - Math.round(closest.awayChance * 100)}. Tap a game for who's in and out.`} />
      <SlateList games={rows} />
      <KeyLine items={[["Win chance", "from projected lineups."], ["Ink:", `a clear favourite, ${CLEAR_FAVOURITE}% or more. Even then they lose about 1 in 3.`]]} />
      {failed && <Text size="xs" c="dimmed">Lineup news isn't available right now, so these are the model's own chances.</Text>}
    </Stack>
  );
}

// ---------------------------------------------------------------- real or grey


// ---------------------------------------------------------------- the race

/** The playoff race for one conference at a time, ELO first, answer first. */
function Race({ sim, hist, initial }: { sim: Sim[]; hist: SimSnapshot[]; initial: string }) {
  const confs = [...new Set(sim.map((t) => t.Conference))].sort();
  const [conf, setConf] = useState(confs.includes(initial) ? initial : confs[0]);
  const wk = movers(hist, 7, 64);
  const change = new Map([...wk.up, ...wk.down].map((m) => [m.code, m.eloChange]));
  const of = (c: string): RaceTeam[] => sim.filter((t) => t.Conference === c).map((t) => ({
    code: t.Abbrev, elo: t.ELO, eloWeek: change.get(t.Abbrev) ?? null, proj: t["Proj PTS"], p10: t["PTS p10"], p90: t["PTS p90"], playoffs: t.Playoffs,
  }));
  const grey = (ts: RaceTeam[]) => ts.filter((t) => t.playoffs < RACE_CLEAR && t.playoffs > 1 - RACE_CLEAR).length;
  const short = (c: string) => c.replace(/ern$/, "");
  const parts = confs.map((c) => ({ c, ts: of(c) }));
  const total = parts.reduce((n, p) => n + grey(p.ts), 0);
  return (
    <Stack gap={6}>
      <Answer kicker="The playoff race · 10,000 simulated seasons" to="/outlook" more="Outlook"
        title={total === 0 ? "Every team's fate looks settled." : `${parts.map((p) => `${grey(p.ts)} of ${p.ts.length} ${short(p.c)}`).join(" and ")} teams are still in the grey area.`}
        sub={`Eight in each conference make it. Each season is played out from the teams' ELO ratings; ${RACE_CLEAR * 100}% or more counts as in, ${Math.round((1 - RACE_CLEAR) * 100)}% or less as out.`} />
      {/* phones: one conference at a time; wide screens: both side by side, no switch */}
      <SegmentedControl className="narrow-only" size="xs" value={conf} onChange={setConf} color="dark" data={confs.map((c) => ({ value: c, label: c }))} style={{ alignSelf: "flex-start" }} />
      <div className="race-pair">
        {parts.map((p) => (
          <div key={p.c} className={p.c === conf ? "" : "wide-only"}>
            <Text className="kicker wide-only-block" mb={4}>{p.c}</Text>
            <RaceRows teams={p.ts} />
          </div>
        ))}
      </div>
      <KeyLine items={[["Band:", "projected points in 8 of 10 simulated seasons; dot = the middle."], ["Dashed line:", "about where the last spot lands."], ["Solid dot:", "in or out is settled."]]} />
    </Stack>
  );
}

// ---------------------------------------------------------------- leaders

type Leader = { id: number; name: string; team: string; v: number; m?: number };



type GoalieGame = { game_id: number; date: string; player_id: number; name: string; team: string; ga: number; xga_faced: number };
const RUN = 10;   // games in a goalie's run, as on the goalie pages
/** "ordinary" when luck does it 1 time in 5 or more, else "about 1 in N" */
const rarity = (p: number) => (p >= 0.2 ? "ordinary" : `a 1-in-${p < 0.01 ? "100+" : Math.round(1 / p)} run`);
const signed1 = (v: number) => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(1)}`;

/** A leader box with two short lists (up and down). */


// ---------------------------------------------------------------- your team

function TeamPicker({ teams, value, size = "sm" }: { teams: EloTeam[]; value: string | null; size?: "xs" | "sm" }) {
  return (
    <Select aria-label="Your team" placeholder="Pick your team" size={size} w={220} searchable value={value}
      data={[...teams].sort((a, b) => a.Team.localeCompare(b.Team)).map((t) => ({ value: t.Abbrev, label: t.Team }))}
      onChange={(v) => setTeam(v)} comboboxProps={{ withinPortal: true }} />
  );
}

/** The followed team in the restyle's rows: its line from each section of the home page, answer first. */
function YourTeam({ snap, teams, sim, hist, games, xg, code }: {
  snap: NonNullable<ReturnType<typeof teamSnapshot>>; teams: EloTeam[]; sim: Sim[]; hist: SimSnapshot[];
  games: EloGame[]; xg: TeamXgGame[]; code: Map<string, string>;
}) {
  const [picking, setPicking] = useState(false);
  const { last, next, play } = snap;
  const conf = sim.find((t) => t.Abbrev === snap.code)?.Conference;
  const wk = movers(hist, 7, 64);
  const change = new Map([...wk.up, ...wk.down].map((m) => [m.code, m.eloChange]));
  const race: RaceTeam[] = sim.filter((t) => t.Conference === conf).map((t) => ({
    code: t.Abbrev, elo: t.ELO, eloWeek: change.get(t.Abbrev) ?? null, proj: t["Proj PTS"], p10: t["PTS p10"], p90: t["PTS p90"], playoffs: t.Playoffs,
  }));
  const lastGame = last ? games.find((g) => g.Date === last.date && (code.get(g.Home) === snap.code || code.get(g.Away) === snap.code)) : null;
  const p = snap.playoffs;
  const raceWord = p == null ? "" : p >= RACE_CLEAR ? "very likely in the playoffs" : p <= 1 - RACE_CLEAR ? "very likely out of the playoffs"
    : `${Math.round(p * 100)}% to make the playoffs`;
  const playWord = !play ? "" : play.verdict === "good" ? "5v5 chances clearly better than average" : play.verdict === "bad" ? "5v5 chances clearly worse than average"
    : "5v5 chances not yet clearly better or worse";
  const bothGrey = p != null && p < RACE_CLEAR && p > 1 - RACE_CLEAR && play?.verdict === "even";
  const nick = snap.name.split(" ").slice(-1)[0];
  return (
    <div className="panel your-team">
      <div style={{ padding: "10px 12px 6px" }}>
        <Group justify="space-between" align="baseline" wrap="nowrap" gap="xs">
          <Text className="kicker">Your team · <Anchor component={Link} to={`/teams/${snap.code}`} size="xs" fw={600}>{snap.name}</Anchor></Text>
          <Anchor component="button" size="xs" c="dimmed" onClick={() => setPicking((v) => !v)}>Change</Anchor>
        </Group>
        {picking && (
          <Group gap={6} mt={6} wrap="nowrap">
            <TeamPicker teams={teams} value={snap.code} size="xs" />
            <ActionIcon variant="subtle" color="gray" aria-label="Stop following this team" onClick={() => setTeam(null)}><IconX size={16} /></ActionIcon>
          </Group>
        )}
        <h2 className="answer-title" style={{ marginTop: 4 }}>
          {bothGrey ? `${nick}: in the grey area on both counts.` : `${nick}: ${raceWord}.`}
        </h2>
        <Text size="sm" c="dimmed" className="prose">
          {bothGrey ? `${raceWord[0].toUpperCase()}${raceWord.slice(1)}; ${playWord}.` : `${playWord[0]?.toUpperCase() ?? ""}${playWord.slice(1)}.`}
          {" "}{snap.record}, {snap.pts} points · ELO {snap.elo}, #{snap.rank}.
        </Text>
      </div>
      {race.length > 0 && <><div className="rows-group"><b>Playoff race</b> <span>projected points, 8 in 10 seasons</span></div><RaceRows teams={race} only={snap.code} bare /></>}
      {play && <><div className="rows-group"><b>Record vs 5v5 chances</b></div><TeamRows bare groups={[{ rows: [play], empty: "" }]} /></>}
      {lastGame && <><div className="rows-group"><b>Last game</b></div><ResultList bare games={[nightGame(lastGame, xg, code)]} /></>}
      {next && <><div className="rows-group"><b>Next game</b> <span>{niceDate(next.date, false)}</span></div>
        <SlateList bare games={[{ id: next.id, away: next.home ? next.opp : snap.code, home: next.home ? snap.code : next.opp,
          awayChance: next.home ? 1 - next.chance : next.chance, projected: false }]} /></>}
    </div>
  );
}


// ---------------------------------------------------------------- page

type Sim = SimTeam & { Conference: string };

/** The hero's opening line; the count jumps to the Real or grey section. */

export default function Overview() {
  const meta = useMeta();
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
      <div className="hero">
        <hr className="answer-rule" />
        <Text className="kicker">{seasonLabel(season!)} · through {niceDate(meta.data.last_game, false)}</Text>
        <Title order={1} className="hero-title">
          {rog.grey} of {rog.teams.length} teams are still in the grey area.
        </Title>
        <Text size="md" mt={4} className="prose">Blue or red when it's clear. Grey when it isn't.</Text>
        {rog.teams.length > 0 && <TeamWaffle rows={rog.teams} />}
        {!snap && (
          <Group gap="sm" mt="sm" wrap="nowrap">
            <Text size="sm" fw={500} style={{ whiteSpace: "nowrap" }}>Your team:</Text>
            <TeamPicker teams={teams} value={null} />
          </Group>
        )}
      </div>

      {snap && <YourTeam snap={snap} teams={teams} sim={sim} hist={hist} games={games} xg={xg} code={code} />}

      {(night.games.length > 0 || slate.games.length > 0) && (
        <div className="home-pair">
          {night.games.length > 0 && night.date && (() => {
            const n = night.games.length, carried = night.games.filter((g) => g.verdict === "earned").length;
            const against = night.games.filter((g) => g.verdict === "stole").length, close = n - carried - against;
            const upsets = night.games.filter((g) => isUpset(g.winnerChance)).length;
            const when = night.date === localDay(0) ? "Earlier today" : night.date === localDay(-1) ? "Last night" : "Latest games";
            return (
              <Stack gap={6}>
                <Answer kicker={`${when} · ${niceDate(night.date, false)} · ${n} ${n === 1 ? "game" : "games"}`} to="/games" more="All games"
                  title={close === n ? "Every game was close on the chances." : `${carried} of ${n} winners carried the play.`}
                  sub={[close && close < n ? `${close} ${close === 1 ? "was" : "were"} close` : "", against ? `${against} won against the play` : "",
                    upsets ? `${upsets} ${upsets === 1 ? "upset" : "upsets"} by the odds` : "every favourite won"].filter(Boolean).join(" · ") + "."} />
                <ResultList games={night.games} />
                <KeyLine items={[["xG:", "expected goals, the chances each side created."], ["Carried play:", `the winner wins ${CLEAR_WORDS} or more replays of those chances.`], ["Close:", "neither side does; most games are."]]} />
              </Stack>
            );
          })()}
          <Tonight slate={slate} preds={preds} teams={teams} xg={xg} season={meta.data.current_season} c={(n) => code.get(n) ?? n} />
        </div>
      )}

      <Race sim={sim} hist={hist} initial={myTeam ? sim.find((t) => t.Abbrev === myTeam)?.Conference ?? "Eastern" : "Eastern"} />

      <div className="home-pair wide2">
      <Stack gap="sm" id="real-or-grey" style={{ scrollMarginTop: 72 }}>
        {(() => {
          const odd = rog.better.length + rog.flattered.length;
          const clear = [...rog.better, ...rog.flattered].filter((r) => r.verdict !== "even").length;
          return (
            <Answer kicker="Real or grey? · records vs 5v5 chances" to="/teams" more="All teams"
              title={odd === 0 ? "Every record matches its play, so far." : `${odd} ${odd === 1 ? "team's record and play point" : "teams' records and play point"} opposite ways.`}
              sub={`${clear === 0 ? "None clearly yet: every one of their chance shares is still inside the grey band." : `${clear} of them clearly.`} A good record on losing chances tends to fade; a poor one on winning chances tends to turn.`} />
          );
        })()}
        <TeamRows groups={[
          { label: "Better than their record", note: "below-average points, winning the chances", rows: rog.better, empty: "No team's record is short of its play right now." },
          { label: "Record flatters them", note: "above-average points, losing the chances", rows: rog.flattered, empty: "No team's record is ahead of its play right now." },
        ]} />
        <KeyLine items={[["Bar:", "the team's share of 5v5 expected goals, from 50%."], ["Grey band:", `the ${getLevel()}% margin around 50%; blue or red only past it.`]]} />

      </Stack>

      {(() => {
        const top = sk.filter((x) => (byId.get(x.player_id)?.ev_toi ?? 0) >= MIN_5V5)
          .map((x) => ({ x, p: skaterPelo(x, byId.get(x.player_id)) })).filter((o) => o.p)
          .map(({ x, p }) => ({ id: x.player_id, name: x.name, team: x.team, v: p!.pelo, m: p!.se == null ? Infinity : z() * p!.se }))
          .sort((a, b) => b.v - a.v);
        const clear = top.filter((r) => r.v - r.m > 0).length;
        if (!top.length) return null;
        return (
          <Stack gap={6}>
            <Answer kicker={`Player leaders · pELO · ${getLevel()}% ranges`} to="/skaters?sort=pelo" more="All skaters"
              title={`${clear} ${clear === 1 ? "skater clearly adds" : "skaters clearly add"} to their team.`}
              sub={`pELO: the ELO points a skater adds per game. ${top[0].name} leads at ${top[0].v >= 0 ? "+" : "−"}${Math.abs(top[0].v).toFixed(0)}.`} />
            <PlayerRows unit="pELO: ELO points he adds per game" rows={top.slice(0, 5)} />
            <KeyLine items={[["Band:", `his ${getLevel()}% range; blue only when it's all above 0.`]]} />
          </Stack>
        );
      })()}

      </div>

      {sc.cur && (
        <Answer kicker={`The model · ${seasonLabel(season!)}`} to="/accuracy" more="Accuracy"
          title={`Favourites have won ${(sc.cur.pick_pct * 100).toFixed(1)}% of games.`}
          sub={[sc.margin != null ? `±${(sc.margin * 100).toFixed(1)} over ${sc.cur.games} games` : "",
            sc.longRun != null ? `${(sc.longRun * 100).toFixed(1)}% over ${sc.seasons} past seasons` : "",
            sc.typical ? `teams it gave about ${Math.round(sc.typical.predicted * 100)}% won ${Math.round(sc.typical.actual * 100)}%` : ""].filter(Boolean).join(" · ") + ". Hockey is close to a coin flip; the odds are honest."} />
      )}

      <FoldSections items={[
        { id: "leaders", title: "More leaders", hint: "5v5 Impact, hot and cold shooters, pELO movers, goalies", body: (() => {
          const fw = ev((p) => FORWARD.has(p)), df = ev((p) => p === "D");
          const last = (n: string) => n.split(" ").slice(-1)[0];
          const clearHot = hot.filter((x) => x.v - (x.m ?? Infinity) > 0).length, clearCold = cold.filter((x) => x.v + (x.m ?? Infinity) < 0).length;
          return (
            <div className="leader-grid">
              {fw.length > 0 && (
                <Stack gap={6}>
                  <Answer small kicker="5v5 Impact · net xG per 60 vs average" to="/skaters?view=impact" more="All"
                    title={`${last(fw[0].name)} leads the forwards, ${last(df[0]?.name ?? "")} the defence.`}
                    sub="Adjusted for linemates, opponents, score and zone starts." />
                  <PlayerRows unit="Net expected goals per 60 at 5v5" digits={2} groups={[{ label: "Forwards", rows: fw.map((x) => ({ ...x, m: x.m ?? Infinity })) }, { label: "Defence", rows: df.map((x) => ({ ...x, m: x.m ?? Infinity })) }]} />
                </Stack>
              )}
              {hot.length > 0 && (
                <Stack gap={6}>
                  <Answer small kicker="Finishing · goals minus expected, own shots" to="/skaters" more="All"
                    title={clearHot + clearCold === 0 ? "Nobody's hot or cold beyond luck yet." : `${clearHot} hot and ${clearCold} cold beyond luck.`}
                    sub={`Band: what luck alone gives on that many chances. ${MIN_IXG}+ expected goals to qualify.`} />
                  <PlayerRows unit="Goals minus expected goals" digits={1} groups={[{ label: "Above expected", rows: hot.map((x) => ({ ...x, m: x.m ?? Infinity })) }, { label: "Below expected", rows: cold.map((x) => ({ ...x, m: x.m ?? Infinity })) }]} />
                </Stack>
              )}
              {thenDate && risers.length > 0 && (
                <Stack gap={6}>
                  <Answer small kicker={`pELO movers · since ${niceDate(thenDate, false)}`} to="/skaters?sort=pelo" more="All"
                    title={`${last(risers[0].name)} up ${Math.round(risers[0].v)}, ${last(fallers[0].name)} down ${Math.round(-fallers[0].v)}.`}
                    sub="How far his ratings moved over two weeks, at this season's ice time. No range, so never coloured." />
                  <PlayerRows unit="Change in pELO (ELO points per game)" groups={[{ label: "Rising", rows: risers.map((x) => ({ ...x, m: Infinity, note: `${Math.round(x.from!)} → ${Math.round(x.to!)}` })) },
                    { label: "Falling", rows: fallers.map((x) => ({ ...x, m: Infinity, note: `${Math.round(x.from!)} → ${Math.round(x.to!)}` })) }]} />
                </Stack>
              )}
              {league && hotG.length > 0 && (
                <Stack gap={6}>
                  <Answer small kicker={`Goalies · saved above expected, last ${RUN} games`} to="/goalies" more="All"
                    title={`The best run is ${rarity(league.pBest)}; the worst is ${rarity(league.pWorst)}.`}
                    sub={`With ${runs.length} goalies, luck alone typically makes the best ${signed1(league.typicalBest)} and the worst ${signed1(league.typicalWorst)}.`} />
                  <PlayerRows unit="Goals saved above expected" digits={1} groups={[{ label: "Best", rows: hotG.map((x) => ({ ...x, m: Infinity, note: `on ${x.xga!.toFixed(1)} xGA` })) },
                    { label: "Worst", rows: coldG.map((x) => ({ ...x, m: Infinity, note: `on ${x.xga!.toFixed(1)} xGA` })) }]} />
                </Stack>
              )}
            </div>
          );
        })() },
      ]} />

    </Stack>
  );
}
