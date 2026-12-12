import { Stack, Text } from "@mantine/core";
import { loadCsv, useLoad } from "../data";
import { niceDate } from "../format";
import { getLevel } from "../lib/confidence";
import { movers, nightGame, realOrGrey, type EloGame, type SimSnapshot } from "../lib/overview";
import { codeByName } from "../lib/teams";
import { Answer, KeyLine, RACE_CLEAR, RaceRows, ResultList, SlateList, TeamRows, type RaceTeam } from "./Answer";
import { LoadError, Loading } from "./States";
import { useTeamElo } from "./TeamOverview";

// The top of a team page in the restyle: the answer first (playoff chance and 5v5 chances, in plain words), then the
// team's row from each home-page section (playoff race, record vs chances), its last five results and next games,
// all with the same rows as the home page. The detail (charts, rosters, history) stays in the folds below.

const pc = (p: number) => (p >= 0.995 ? ">99%" : p < 0.005 ? "<1%" : `${Math.round(p * 100)}%`);

export function TeamTop({ code, season }: { code: string; season: number }) {
  const d = useTeamElo(season);
  const extra = useLoad(`team-top-extra-${season}`, async () => {
    const [games, hist] = await Promise.all([
      loadCsv<EloGame>("elo_games.csv"), loadCsv<SimSnapshot>("elo_simulation_history.csv").catch(() => [] as SimSnapshot[]),
    ]);
    return { games, hist };
  });
  if (d.error) return <LoadError message={d.error} />;
  if (!d.data || !extra.data) return extra.error ? <LoadError message={extra.error} /> : <Loading />;
  const { ratings, sim, preds, xg } = d.data;
  const t = ratings.find((r) => r.Abbrev === code);
  if (!t) return <Text size="sm" c="dimmed">No ELO rating for {code} this season yet.</Text>;
  const code_ = codeByName(ratings);
  const c = (n: string) => code_.get(n) ?? n;

  const rog = realOrGrey(ratings, xg);
  const play = rog.teams.find((r) => r.code === code) ?? null;
  const s = sim.find((r) => r.Abbrev === code);
  const conf = t.Conference;
  const wk = movers(extra.data.hist, 7, 64);
  const change = new Map([...wk.up, ...wk.down].map((m) => [m.code, m.eloChange]));
  const race: RaceTeam[] = sim.filter((x) => ratings.find((r) => r.Abbrev === x.Abbrev)?.Conference === conf).map((x) => ({
    code: x.Abbrev, elo: x.ELO, eloWeek: change.get(x.Abbrev) ?? null, proj: x["Proj PTS"], p10: x["PTS p10"], p90: x["PTS p90"], playoffs: x.Playoffs,
  }));

  const played = extra.data.games.filter((g) => (g.Home === t.Team || g.Away === t.Team) && g["Home Score"] != null && g["Away Score"] != null)
    .sort((a, b) => b.Date.localeCompare(a.Date) || b.game_id - a.game_id).slice(0, 5).map((g) => nightGame(g, xg, code_));
  const next = preds.filter((p) => p.Home === t.Team || p.Away === t.Team).sort((a, b) => a.Date.localeCompare(b.Date)).slice(0, 5)
    .map((p) => ({ id: p.game_id, away: c(p.Away), home: c(p.Home), awayChance: p["Away Win %"] / 100, projected: false, date: p.Date }));

  const p = s?.Playoffs ?? null;
  const raceWord = p == null ? "" : p >= RACE_CLEAR ? "Very likely in the playoffs" : p <= 1 - RACE_CLEAR ? "Very likely out of the playoffs" : `${pc(p)} to make the playoffs`;
  const playWord = !play ? "" : play.verdict === "good" ? "5v5 chances clearly better than average" : play.verdict === "bad" ? "5v5 chances clearly worse than average"
    : "5v5 chances not yet clearly better or worse";
  const record = `${t.W}–${t.L}–${t.OTL}`;

  return (
    <Stack gap="lg">
      <Answer kicker="Where they stand"
        title={`${raceWord}. ${playWord}.`}
        sub={`${record}, ${t.PTS} points · ELO ${t.ELO}, #${t.Rank} in the NHL${s ? ` · projected ${Math.round(s["Proj PTS"])} points (8 in 10 seasons: ${s["PTS p10"]}–${s["PTS p90"]})` : ""}${s ? ` · Cup ${pc(s["Stanley Cup"])}` : ""}.`} />
      <div className="home-pair wide2">
        {race.length > 0 && <div className="panel"><div className="rows-group"><b>Playoff race</b> <span>projected points, 8 in 10 simulated seasons</span></div><RaceRows teams={race} only={code} bare /></div>}
        {play && <div className="panel"><div className="rows-group"><b>Record vs 5v5 chances</b> <span>share of 5v5 expected goals, {getLevel()}% band</span></div><TeamRows bare groups={[{ rows: [play], empty: "" }]} /></div>}
      </div>
      <div className="home-pair">
        {played.length > 0 && (
          <Stack gap={6}>
            <Answer small kicker="Last five games" to="/games" more="All games"
              title={(() => {
                const w = played.filter((g) => g.winner === code).length;
                const carried = played.filter((g) => (g.verdict === "earned" && g.winner === code) || (g.verdict === "stole" && g.loser === code)).length;
                const outplayed = played.filter((g) => (g.verdict === "earned" && g.loser === code) || (g.verdict === "stole" && g.winner === code)).length;
                return `${w} ${w === 1 ? "win" : "wins"} in ${played.length}. Carried the play in ${carried}, outplayed in ${outplayed}.`;
              })()} />
            <ResultList games={played} />
            <KeyLine items={[["xG:", "expected goals, the chances each side created."], ["Carried play / Close:", "who'd win 3 in 4 replays of those chances, if anyone."]]} />
          </Stack>
        )}
        {next.length > 0 && (
          <Stack gap={6}>
            <Answer small kicker="Next games" to="/games" more="Schedule"
              title={`Next: ${next[0].home === code ? `vs ${next[0].away}` : `at ${next[0].home}`}, ${niceDate(next[0].date, false)}, ${pc(next[0].home === code ? 1 - next[0].awayChance : next[0].awayChance)} to win.`} />
            <SlateList games={next} />
          </Stack>
        )}
      </div>
    </Stack>
  );
}
