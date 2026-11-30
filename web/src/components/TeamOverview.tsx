import { Anchor, SimpleGrid, Stack, Table, Text, Title } from "@mantine/core";
import { Link } from "react-router";
import { loadCsv, loadJson, useLoad } from "../data";
import { fmt, niceDate, pct } from "../format";
import { getLevel, strength, z } from "../lib/confidence";
import {
  codeByName, isWin, resultWord, shareVerdict, xgShare,
  type EloPrediction, type EloTeam, type EloTeamGame, type SimTeam, type TeamXgGame,
} from "../lib/teams";
import { EloChart } from "./EloChart";
import { StatTile } from "./StatTile";
import { LoadError, Loading } from "./States";

const signed = (v: number, d = 0) => (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toFixed(d);
const odds = (p: number | undefined) => (p == null ? "–" : p >= 0.995 ? ">99%" : p > 0 && p < 0.005 ? "<1%" : `${Math.round(p * 100)}%`);

/** Loads every team file once (they're small) and keeps one team's rows. */
export function useTeamElo(season: number | undefined) {
  return useLoad(`team-elo-${season}`, async () => {
    if (!season) return null;
    const [ratings, games, sim, preds] = await Promise.all([
      loadCsv<EloTeam>("elo_ratings.csv"), loadCsv<EloTeamGame>("elo_team_games.csv"),
      loadCsv<SimTeam>("elo_simulation.csv").catch(() => [] as SimTeam[]),
      loadCsv<EloPrediction>("elo_predictions.csv").catch(() => [] as EloPrediction[]),
    ]);
    const xg = await loadCsv<TeamXgGame>(`team_xg_${season}.csv`).catch(() => [] as TeamXgGame[]);
    const simMeta = await loadJson<{ through: string; sims: number }>("elo_simulation_meta.json").catch(() => null);
    return { ratings, games, sim, preds, xg, simMeta };
  });
}

export function TeamOverview({ code, season }: { code: string; season: number }) {
  const d = useTeamElo(season);
  if (d.error) return <LoadError message={d.error} />;
  if (!d.data) return <Loading />;
  const { ratings, games, sim, preds, xg, simMeta } = d.data;
  const t = ratings.find((r) => r.Abbrev === code);
  if (!t) return <Text size="sm" c="dimmed">No ELO rating for {code} this season yet.</Text>;
  const name = codeByName(ratings);
  const code_ = (n: string) => name.get(n) ?? n;
  const mine = games.filter((g) => g.Team === t.Team && g["Game Type"] === "REG").sort((a, b) => a.Date.localeCompare(b.Date) || a.game_id - b.game_id);
  const s = sim.find((r) => r.Abbrev === code);
  const tx = xg.filter((r) => r.team === code);
  const x5 = xgShare(tx, true), xa = xgShare(tx, false);
  const v5 = shareVerdict(x5);
  const xgByGame = new Map(tx.map((r) => [r.game_id, r]));
  const next = preds.filter((p) => p.Home === t.Team || p.Away === t.Team).sort((a, b) => a.Date.localeCompare(b.Date)).slice(0, 5);
  const recent = [...mine].reverse().slice(0, 10);
  const confRank = ratings.filter((r) => r.Conference === t.Conference).sort((a, b) => b.ELO - a.ELO).findIndex((r) => r.Abbrev === code) + 1;
  const level = getLevel();

  return (
    <Stack gap="md">
      <SimpleGrid cols={{ base: 2, sm: 3, lg: 6 }} spacing="xs">
        <StatTile label="ELO rating" value={t.ELO} sub={`#${t.Rank} in the NHL, #${confRank} in the ${t.Conference}`}
          note={`${signed(t["Season +/-"])} this season (started at ${t["Start ELO"]})`}
          help="The team's strength rating after its latest game. 1500 is average; a 100-point edge makes a team about a 64% favourite on neutral ice. It moves after every game by how surprising the result was, using goals, expected goals and the lineups that played." />
        <StatTile label="Record" value={`${t.W}–${t.L}–${t.OTL}`} sub={`${t.PTS} points in ${t.GP} games`}
          note={`Goals ${t.GF}–${t.GA}`}
          help="Wins, regulation losses and overtime or shootout losses, regular season. Two points for a win, one for an overtime or shootout loss." />
        <StatTile label="Projected points" value={s ? Math.round(s["Proj PTS"]) : "–"}
          sub={s ? `80% range ${s["PTS p10"]}–${s["PTS p90"]}` : undefined}
          note={simMeta ? `${simMeta.sims.toLocaleString()} simulated seasons` : undefined}
          help="Average final points over 10,000 simulations of the rest of the season, using the ratings as they stand (and letting them move as simulated games are played). The range holds the middle 80% of simulated finishes." />
        <StatTile label="Makes the playoffs" value={odds(s?.Playoffs)} sub={s ? `Wins the division: ${odds(s["Div Title"])}` : undefined}
          note={<Anchor component={Link} to="/outlook" size="xs">Season outlook</Anchor>}
          help="Share of the 10,000 simulated seasons in which the team makes the playoffs (top three in the division or a wild card)." />
        <StatTile label="Wins the Cup" value={odds(s?.["Stanley Cup"])} sub={s ? `Reaches the final: ${odds(s["Cup Final"])}` : undefined}
          help="Share of the simulated seasons, playoffs included, in which the team wins the Stanley Cup. With 16 playoff teams an even team's chance is about 6%." />
        <StatTile label="5v5 xG share" value={pct(x5.share)} cls={v5}
          sub={x5.se == null ? (x5.games ? `Under ${10} games: no margin yet` : "No data yet") : v5 === "even" ? `Within the margin (±${(100 * z() * (x5.se ?? 0)).toFixed(1)} pts at ${level}%)` : `${strength()} ${v5 === "good" ? "better" : "worse"} than 50%`}
          note={`All situations ${pct(xa.share)} · ${x5.games} games`}
          help="The team's share of the expected goals at 5-on-5 (flurry-adjusted): xGF ÷ (xGF + xGA). 50% is even; it's a better guide to future results than goals. Blue or red only when it's clear of 50% given how much it swings from game to game, at the chosen confidence level." />
      </SimpleGrid>

      <div>
        <Title order={2} mb={6}>ELO this season</Title>
        <EloChart games={mine} />
      </div>

      <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md">
        <div>
          <Title order={2} mb={6}>Next games</Title>
          {next.length ? (
            <Table striped fz="sm" verticalSpacing={4} withTableBorder>
              <Table.Thead><Table.Tr><Table.Th>Date</Table.Th><Table.Th>Opponent</Table.Th><Table.Th ta="right">Win chance</Table.Th></Table.Tr></Table.Thead>
              <Table.Tbody>
                {next.map((p) => {
                  const home = p.Home === t.Team;
                  const opp = home ? p.Away : p.Home;
                  const w = home ? p["Home Win %"] : p["Away Win %"];
                  return (
                    <Table.Tr key={p.game_id}>
                      <Table.Td className="num">{niceDate(p.Date, false)}</Table.Td>
                      <Table.Td>{home ? "vs" : "at"} <Anchor component={Link} to={`/teams/${code_(opp)}`} size="sm">{code_(opp)}</Anchor></Table.Td>
                      <Table.Td ta="right" className="num">{Math.round(w)}%</Table.Td>
                    </Table.Tr>
                  );
                })}
              </Table.Tbody>
            </Table>
          ) : <Text size="sm" c="dimmed">No games scheduled.</Text>}
          <Text size="xs" c="dimmed" mt={4}>Win chance from the two teams' current ELO and home ice, before lineups are known.</Text>
        </div>
        <div>
          <Title order={2} mb={6}>Last 10 games</Title>
          <Table.ScrollContainer minWidth={420}>
            <Table striped fz="sm" verticalSpacing={4} withTableBorder>
              <Table.Thead><Table.Tr>
                <Table.Th>Date</Table.Th><Table.Th>Opp</Table.Th><Table.Th>Result</Table.Th><Table.Th ta="right">xG</Table.Th>
                <Table.Th ta="right">Chance</Table.Th><Table.Th ta="right">ELO</Table.Th>
              </Table.Tr></Table.Thead>
              <Table.Tbody>
                {recent.map((g) => {
                  const x = xgByGame.get(g.game_id);
                  return (
                    <Table.Tr key={g.game_id}>
                      <Table.Td className="num">{niceDate(g.Date, false)}</Table.Td>
                      <Table.Td>{g.Side === "Home" ? "vs" : "at"} <Anchor component={Link} to={`/teams/${code_(g.Opponent)}`} size="sm">{code_(g.Opponent)}</Anchor></Table.Td>
                      <Table.Td><Anchor component={Link} to={`/game/${g.game_id}`} size="sm" c={isWin(g.Result) ? undefined : "dimmed"}>{resultWord(g.Result)} {g.GF}–{g.GA}</Anchor></Table.Td>
                      <Table.Td ta="right" className="num">{x ? `${fmt(x.xgf, 1)}–${fmt(x.xga, 1)}` : "–"}</Table.Td>
                      <Table.Td ta="right" className="num">{Math.round(g["Win %"])}%</Table.Td>
                      <Table.Td ta="right" className="num">{signed(g["+/- ELO"], 1)}</Table.Td>
                    </Table.Tr>
                  );
                })}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
          <Text size="xs" c="dimmed" mt={4}>xG: expected goals for–against, all situations. Chance: the pre-game win chance. ELO: the rating change from that game.</Text>
        </div>
      </SimpleGrid>
    </Stack>
  );
}
