import { Anchor, Button, Group, SegmentedControl, Select, Stack, Text, Title } from "@mantine/core";
import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import { loadCsv, loadJson, seasonLabel, useLoad, useMeta, type Meta } from "../data";
import { niceDate } from "../format";
import { LoadError, Loading } from "../components/States";
import { codeByName, type EloPrediction, type EloTeam, type TeamXgGame } from "../lib/teams";
import { CLEAR_WORDS, gameVerdict, isUpset, replayByGame, xgByGame } from "../lib/overview";
import { PlayedCard, PreviewModal, UpcomingCard, useUpcomingPreviews } from "../components/UpcomingGames";

/** elo_games.csv: one row per game played this season. */
export interface EloGame {
  game_id: number; Date: string; "Game Type": string; Away: string; Home: string; "Away Score": number; "Home Score": number;
  Outcome: string; "Away ELO Prior": number; "Home ELO Prior": number; "Home Win %": number; "Home Delta": number;
  "Home Result Delta": number | null; "Home xG Delta": number | null; "Away ELO Post": number; "Home ELO Post": number;
}


const weekday = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

/** Upcoming games as cards, one block per day (the first two days open, the rest behind a button), with lineup-informed win chances. */
function UpcomingCards({ upcoming, days, teams, preds, xgRows, season, c }: {
  upcoming: EloPrediction[]; days: string[]; teams: EloTeam[]; preds: EloPrediction[]; xgRows: TeamXgGame[]; season: Meta["current_season"]; c: (n: string) => string;
}) {
  const { previews, chance, loading, failed } = useUpcomingPreviews({ upcoming, preds, teams, xgRows, season, c });
  const [open, setOpen] = useState<number | null>(null);
  const [all, setAll] = useState(false);
  const shown = all ? days : days.slice(0, 2);
  const hidden = days.slice(2), hiddenGames = upcoming.filter((p) => hidden.includes(p.Date)).length;
  return (
    <>
      <Stack gap="md">
        {shown.map((d) => (
          <div key={d}>
            <Text fw={600} ff="heading" size="lg" mb={6}>{weekday(d)}</Text>
            <div className="night-games">
              {upcoming.filter((p) => p.Date === d).map((p) => (
                <UpcomingCard key={p.game_id} id={p.game_id} away={c(p.Away)} home={c(p.Home)} awayChance={chance(p, false)} homeChance={chance(p, true)}
                  awayElo={p["Away ELO"]} homeElo={p["Home ELO"]} projected={previews.has(p.game_id)} modelAway={p["Away Win %"]}
                  onPreview={previews.has(p.game_id) ? () => setOpen(p.game_id) : undefined} />
              ))}
            </div>
          </div>
        ))}
      </Stack>
      {hidden.length > 0 && <Button mt="sm" variant="default" size="xs" onClick={() => setAll(!all)}>
        {all ? "Show fewer days" : `Show ${hidden.length} more ${hidden.length === 1 ? "day" : "days"} (${hiddenGames} games)`}</Button>}
      {failed && <Text size="xs" c="dimmed" mt={4}>Lineup news isn't available right now, so these are the model's own chances.</Text>}
      {loading && <Text size="xs" c="dimmed" mt={4}>Loading lineup news…</Text>}
      <PreviewModal game={open != null ? previews.get(open) ?? null : null} onClose={() => setOpen(null)} />
    </>
  );
}

export default function Games() {
  const meta = useMeta();
  const [params, setParams] = useSearchParams();
  const data = useLoad("games-page", async () => {
    const season = (await loadJson<Meta>("meta.json")).current_season;
    const [ratings, games, preds, xg] = await Promise.all([
      loadCsv<EloTeam>("elo_ratings.csv"), loadCsv<EloGame>("elo_games.csv"),
      loadCsv<EloPrediction>("elo_predictions.csv").catch(() => [] as EloPrediction[]),
      loadCsv<TeamXgGame>(`team_xg_${season}.csv`).catch(() => [] as TeamXgGame[]),
    ]);
    return { season, ratings, games, preds, xg: xgByGame(xg), rep: replayByGame(xg), xgRows: xg };
  });
  if (meta.error || data.error) return <LoadError message={(meta.error ?? data.error)!} />;
  if (!meta.data || !data.data) return <Loading />;
  const { season, ratings, games, preds, xg, rep, xgRows } = data.data;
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
    const ax = xg.get(`${g.game_id}:${c(g.Away)}`), hx = xg.get(`${g.game_id}:${c(g.Home)}`);
    const verdict = ax != null && hx != null ? gameVerdict(homeWon ? hx : ax, homeWon ? ax : hx, rep.get(`${g.game_id}:${homeWon ? c(g.Home) : c(g.Away)}`)) : null;
    return { g, homeWon, chance, upset: isUpset(chance / 100), swing: Math.abs(g["Home Delta"]), ax, hx, verdict };
  });
  const upsets = rows.filter((r) => r.upset).length;
  const count = (v: string) => rows.filter((r) => r.verdict === v).length;
  const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;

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
            <Text size="sm" mb={6}>
              {plural(rows.length, "game")}: {plural(count("earned"), "winner")} carried the play, {count("stole")} won against it,{" "}
              {count("coin flip")} close. {upsets === 0 ? "Every favourite won." : `${plural(upsets, "upset")} by the model's odds.`}
            </Text>
            <div className="night-games">
              {rows.map(({ g, homeWon, chance, swing, ax, hx, verdict }) => (
                <PlayedCard key={g.game_id} swing={swing} g={{
                  id: g.game_id, date: g.Date, away: c(g.Away), home: c(g.Home), awayName: g.Away, homeName: g.Home,
                  awayGoals: g["Away Score"], homeGoals: g["Home Score"], extra: g.Outcome === "OT" || g.Outcome === "SO" ? g.Outcome : "",
                  awayXg: ax ?? null, homeXg: hx ?? null, winner: homeWon ? c(g.Home) : c(g.Away), loser: homeWon ? c(g.Away) : c(g.Home),
                  winnerChance: chance / 100, verdict,
                }} />
              ))}
            </div>
            <Text size="xs" c="dimmed" mt={4}>
              A solid chip is the home team; the boxed score won. Details opens the game's xG flow and shot map. xG on each card: expected goals, all situations. Verdict: the winner
              carried the play (won {CLEAR_WORDS} or more replays of the same chances), won against the play (the loser did), or it was close; one game is
              mostly luck, so no result is coloured blue or red. The line under it is the model's pre-game win chance for the team that won, and
              the ELO swing: points the winner gained and the loser lost. Ratings move most when the underdog wins in regulation or
              the margin is big; overtime and shootout wins count for less.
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
        {!upcoming.length ? <Text size="sm" c="dimmed">No upcoming games{team ? ` for ${team}` : ""} in this range.</Text>
          : <UpcomingCards upcoming={upcoming} days={upDays} teams={ratings} preds={preds} xgRows={xgRows} season={season} c={c} />}
        <Text size="xs" c="dimmed" mt={4}>
          Chances use the ratings through {niceDate(meta.data.last_game)} and include home ice; overtime and shootout wins count
          as wins. Win chances use projected lineups where we have them: last game's lineup, minus players out, plus call-ups (a rough estimate; lineups aren't confirmed). The model's own chance, which uses last game's lineup minus injured players and likely goalies, is in the preview. Since 2005-06 the favourite has won
          58% of games — see <Anchor component={Link} to="/accuracy" size="xs">model accuracy</Anchor>.
        </Text>
      </div>
    </Stack>
  );
}
