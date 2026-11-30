import { Anchor, Group, SegmentedControl, Select, Stack, Table, Text, Title } from "@mantine/core";
import { Link, useSearchParams } from "react-router";
import { loadCsv, seasonLabel, useLoad, useMeta } from "../data";
import { niceDate } from "../format";
import { LoadError, Loading } from "../components/States";
import { codeByName, type EloPrediction, type EloTeam } from "../lib/teams";
import { Th } from "../components/HeadTip";

/** elo_games.csv: one row per game played this season. */
export interface EloGame {
  game_id: number; Date: string; "Game Type": string; Away: string; Home: string; "Away Score": number; "Home Score": number;
  Outcome: string; "Away ELO Prior": number; "Home ELO Prior": number; "Home Win %": number; "Home Delta": number;
  "Away ELO Post": number; "Home ELO Post": number;
}

const weekday = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

/** A win chance with a thin meter (0–100%). */
function Chance({ p, bold }: { p: number; bold?: boolean }) {
  return (
    <div style={{ minWidth: 56 }}>
      <span className="num" style={{ fontWeight: bold ? 600 : 400 }}>{Math.round(p)}%</span>
      <div className="pbar-track" style={{ height: 4, marginTop: 2 }} aria-hidden>
        <div className="pbar-fill even" style={{ width: `${p}%` }} />
      </div>
    </div>
  );
}

export default function Games() {
  const meta = useMeta();
  const [params, setParams] = useSearchParams();
  const data = useLoad("games-page", async () => {
    const [ratings, games, preds] = await Promise.all([
      loadCsv<EloTeam>("elo_ratings.csv"), loadCsv<EloGame>("elo_games.csv"),
      loadCsv<EloPrediction>("elo_predictions.csv").catch(() => [] as EloPrediction[]),
    ]);
    return { ratings, games, preds };
  });
  if (meta.error || data.error) return <LoadError message={(meta.error ?? data.error)!} />;
  if (!meta.data || !data.data) return <Loading />;
  const { ratings, games, preds } = data.data;
  const code = codeByName(ratings);
  const c = (n: string) => code.get(n) ?? n;
  const set = (k: string, v: string | null) => {
    const next = new URLSearchParams(params);
    if (v == null) next.delete(k); else next.set(k, v);
    setParams(next, { replace: true });
  };
  const team = params.get("team");
  const teamOk = (a: string, h: string) => !team || c(a) === team || c(h) === team;
  const teamOptions = [...ratings].sort((a, b) => a.Abbrev.localeCompare(b.Abbrev)).map((t) => ({ value: t.Abbrev, label: `${t.Abbrev} – ${t.Team}` }));

  // ---- results: one day at a time (the latest by default)
  const days = [...new Set(games.map((g) => g.Date))].sort().reverse();
  const day = params.get("day") && days.includes(params.get("day")!) ? params.get("day")! : days[0];
  const night = games.filter((g) => g.Date === day && teamOk(g.Away, g.Home));
  const rows = night.map((g) => {
    const homeWon = g["Home Score"] > g["Away Score"];
    const chance = homeWon ? g["Home Win %"] : 100 - g["Home Win %"];
    return { g, homeWon, chance, upset: chance < 50, swing: Math.abs(g["Home Delta"]) };
  });
  const upsets = rows.filter((r) => r.upset).length;

  // ---- upcoming
  const span = params.get("span") ?? "7";
  const first = preds.map((p) => p.Date).sort()[0];
  const end = first && span !== "all" ? new Date(Date.parse(`${first}T12:00:00Z`) + (Number(span) - 1) * 86400e3).toISOString().slice(0, 10) : "9999";
  const upcoming = preds.filter((p) => p.Date <= end && teamOk(p.Away, p.Home)).sort((a, b) => a.Date.localeCompare(b.Date) || a.game_id - b.game_id);
  const upDays = [...new Set(upcoming.map((p) => p.Date))];

  return (
    <Stack gap="md">
      <div className="prose">
        <Title order={1}>Games</Title>
        <Text c="dimmed" size="sm">
          {seasonLabel(meta.data.current_season)}: results with what the model expected, and win chances for upcoming games.
        </Text>
      </div>
      <Select aria-label="Team" placeholder="All teams" w={240} clearable searchable value={team} data={teamOptions}
        onChange={(v) => set("team", v)} />

      <div>
        <Group justify="space-between" align="flex-end" mb={6} wrap="wrap">
          <Title order={2}>{day === days[0] ? "Latest results" : "Results"}: {weekday(day)}</Title>
          <Select aria-label="Day" size="xs" w={170} allowDeselect={false} value={day}
            data={days.slice(0, 60).map((d) => ({ value: d, label: weekday(d) }))} onChange={(v) => set("day", v === days[0] ? null : v)} />
        </Group>
        {!rows.length ? <Text size="sm" c="dimmed">No games{team ? ` for ${team}` : ""} that day.</Text> : (
          <>
            <Table.ScrollContainer minWidth={560}>
              <Table striped fz="sm" verticalSpacing={5} withTableBorder>
                <Table.Thead><Table.Tr>
                  <Table.Th>Away</Table.Th><Table.Th ta="center">Score</Table.Th><Table.Th>Home</Table.Th><Table.Th />
                  <Table.Th ta="right">Winner's chance</Table.Th><Th ta="right">ELO swing</Th>
                </Table.Tr></Table.Thead>
                <Table.Tbody>
                  {rows.map(({ g, homeWon, chance, upset, swing }) => (
                    <Table.Tr key={g.game_id}>
                      <Table.Td fw={homeWon ? 400 : 600}><Anchor component={Link} to={`/teams/${c(g.Away)}`} size="sm" fw={homeWon ? 400 : 600}>{c(g.Away)}</Anchor></Table.Td>
                      <Table.Td ta="center" className="num"><Anchor component={Link} to={`/game/${g.game_id}`} size="sm" title="Game page: xG flow and shot map">{g["Away Score"]}–{g["Home Score"]}{g.Outcome === "OT" || g.Outcome === "SO" ? ` ${g.Outcome}` : ""}</Anchor></Table.Td>
                      <Table.Td><Anchor component={Link} to={`/teams/${c(g.Home)}`} size="sm" fw={homeWon ? 600 : 400}>{c(g.Home)}</Anchor></Table.Td>
                      <Table.Td>{upset && <span className="tag">Upset</span>}</Table.Td>
                      <Table.Td ta="right" className="num">{Math.round(chance)}%</Table.Td>
                      <Table.Td ta="right" className="num">±{swing.toFixed(1)}</Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </Table.ScrollContainer>
            <Text size="xs" c="dimmed" mt={4}>
              {rows.length} game{rows.length === 1 ? "" : "s"}, {upsets} won by the underdog. Tap a score for the game's xG flow and shot map. Winner's chance: the model's pre-game win
              chance for the team that won. ELO swing: points the winner gained and the loser lost. Ratings move most when the
              underdog wins in regulation or the margin is big; overtime and shootout wins count for less.
            </Text>
          </>
        )}
      </div>

      <div>
        <Group justify="space-between" align="flex-end" mb={6} wrap="wrap">
          <Title order={2}>Upcoming</Title>
          <SegmentedControl size="xs" value={span} onChange={(v) => set("span", v === "7" ? null : v)}
            data={[{ value: "1", label: "Next day" }, { value: "7", label: "7 days" }, { value: "30", label: "30 days" }, { value: "all", label: "All" }]} />
        </Group>
        {!upcoming.length ? <Text size="sm" c="dimmed">No upcoming games{team ? ` for ${team}` : ""} in this range.</Text> : (
          <Table.ScrollContainer minWidth={420}>
            <Table fz="sm" verticalSpacing={5} withTableBorder>
              <Table.Thead><Table.Tr>
                <Table.Th>Away</Table.Th><Th>Win chance</Th><Table.Th>Home</Table.Th><Th>Win chance</Th>
              </Table.Tr></Table.Thead>
              <Table.Tbody>
                {upDays.flatMap((d) => [
                  <Table.Tr key={d} className="day-row"><Table.Td colSpan={4}><Text size="xs" fw={600}>{weekday(d)}</Text></Table.Td></Table.Tr>,
                  ...upcoming.filter((p) => p.Date === d).map((p) => (
                    <Table.Tr key={p.game_id}>
                      <Table.Td><Anchor component={Link} to={`/teams/${c(p.Away)}`} size="sm">{c(p.Away)}</Anchor></Table.Td>
                      <Table.Td><Chance p={p["Away Win %"]} bold={p["Away Win %"] > 50} /></Table.Td>
                      <Table.Td><Anchor component={Link} to={`/teams/${c(p.Home)}`} size="sm">{c(p.Home)}</Anchor></Table.Td>
                      <Table.Td><Chance p={p["Home Win %"]} bold={p["Home Win %"] > 50} /></Table.Td>
                    </Table.Tr>
                  )),
                ])}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        )}
        <Text size="xs" c="dimmed" mt={4}>
          Chances use the ratings through {niceDate(meta.data.last_game)} and include home ice; overtime and shootout wins count
          as wins. They don't know the lineups yet, so a star sitting out isn't in them. Since 2005-06 the favourite has won
          58% of games — see <Anchor component={Link} to="/accuracy" size="xs">model accuracy</Anchor>.
        </Text>
      </div>
    </Stack>
  );
}
