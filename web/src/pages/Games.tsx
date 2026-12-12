import { Anchor, Button, Group, SegmentedControl, Select, Stack, Text, Title } from "@mantine/core";
import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import { loadCsv, loadJson, seasonLabel, useLoad, useMeta, type Meta } from "../data";
import { niceDate } from "../format";
import { LoadError, Loading } from "../components/States";
import { codeByName, type EloPrediction, type EloTeam, type TeamXgGame } from "../lib/teams";
import { CLEAR_WORDS, isUpset, nightGame } from "../lib/overview";
import { useUpcomingPreviews } from "../components/UpcomingGames";
import { Answer, CLEAR_FAVOURITE, KeyLine, ResultList, SlateList } from "../components/Answer";

/** elo_games.csv: one row per game played this season. */
export interface EloGame {
  game_id: number; Date: string; "Game Type": string; Away: string; Home: string; "Away Score": number; "Home Score": number;
  Outcome: string; "Away ELO Prior": number; "Home ELO Prior": number; "Home Win %": number; "Home Delta": number;
  "Home Result Delta": number | null; "Home xG Delta": number | null; "Away ELO Post": number; "Home ELO Post": number;
}


const weekday = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

/** Upcoming games as rows, one block per day (the first two days open, the rest behind a button), with lineup-informed win chances. */
function UpcomingDays({ upcoming, days, teams, preds, xgRows, season, c }: {
  upcoming: EloPrediction[]; days: string[]; teams: EloTeam[]; preds: EloPrediction[]; xgRows: TeamXgGame[]; season: Meta["current_season"]; c: (n: string) => string;
}) {
  const { previews, chance, loading, failed } = useUpcomingPreviews({ upcoming, preds, teams, xgRows, season, c });
  const [all, setAll] = useState(false);
  const shown = all ? days : days.slice(0, 2);
  const hidden = days.slice(2), hiddenGames = upcoming.filter((p) => hidden.includes(p.Date)).length;
  const rows = upcoming.map((p) => ({ date: p.Date, id: p.game_id, away: c(p.Away), home: c(p.Home), awayChance: chance(p, false) / 100, projected: previews.has(p.game_id) }));
  const clear = rows.filter((r) => Math.abs(r.awayChance - 0.5) * 100 >= CLEAR_FAVOURITE - 50).length;
  return (
    <Stack gap={6}>
      <Answer kicker={`${rows.length} ${rows.length === 1 ? "game" : "games"}`}
        title={clear === 0 ? "No clear favourite anywhere." : `${clear} of ${rows.length} ${rows.length === 1 ? "game has" : "games have"} a clear favourite.`}
        sub="Tap a game for who's in and out." />
      {shown.map((d) => (
        <div key={d}>
          <div className="day-head">{weekday(d)}</div>
          <SlateList games={rows.filter((r) => r.date === d)} />
        </div>
      ))}
      {hidden.length > 0 && <Button variant="default" size="xs" style={{ alignSelf: "flex-start" }} onClick={() => setAll(!all)}>
        {all ? "Show fewer days" : `Show ${hidden.length} more ${hidden.length === 1 ? "day" : "days"} (${hiddenGames} games)`}</Button>}
      <KeyLine items={[["Bar", "win chance, from projected lineups, home ice included"], ["Ink", `clear favourite, ${CLEAR_FAVOURITE}%+ (still loses about 1 in 3)`]]} />
      {failed && <Text size="xs" c="dimmed">Lineup news isn't available right now, so these are the model's own chances.</Text>}
      {loading && <Text size="xs" c="dimmed">Loading lineup news…</Text>}
    </Stack>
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
    return { season, ratings, games, preds, xgRows: xg };
  });
  if (meta.error || data.error) return <LoadError message={(meta.error ?? data.error)!} />;
  if (!meta.data || !data.data) return <Loading />;
  const { season, ratings, games, preds, xgRows } = data.data;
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
  const rows = night.map((g) => nightGame(g, xgRows, code));
  const upsets = rows.filter((r) => isUpset(r.winnerChance)).length;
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
            <Answer small title={count("earned") + count("stole") === 0 ? `${plural(rows.length, "game")}, all close on the chances.` : `${plural(count("earned"), "winner")} carried the play; ${count("stole")} won against it.`}
              sub={`${plural(rows.length, "game")}, ${count("coin flip")} close. ${upsets === 0 ? "Every favourite won." : `${plural(upsets, "upset")} by the model's odds.`}`} />
            <ResultList games={rows} />
            <KeyLine items={[["xG", "expected goals: the chances each side made"], ["Carried play", `wins ${CLEAR_WORDS}+ replays of those chances`], ["Close", "neither does; most games"]]} />
          </>
        )}
      </div>

      <div>
        <Group justify="space-between" align="flex-end" mb={6} wrap="wrap">
          <Title order={2}>Upcoming</Title>
          <SegmentedControl size="xs" value={span} color="dark" onChange={(v) => set("span", v === "7" ? null : v)}
            data={[{ value: "1", label: "Next day" }, { value: "7", label: "7 days" }, { value: "30", label: "30 days" }, { value: "all", label: "All" }]} />
        </Group>
        {!upcoming.length ? <Text size="sm" c="dimmed">No upcoming games{team ? ` for ${team}` : ""} in this range.</Text>
          : <UpcomingDays upcoming={upcoming} days={upDays} teams={ratings} preds={preds} xgRows={xgRows} season={season} c={c} />}
        <Text size="xs" c="dimmed" mt={4}>Ratings through {niceDate(meta.data.last_game, false)}. Since 2005-06 the favourite has won 58% of games (<Anchor component={Link} to="/accuracy" size="xs">model accuracy</Anchor>).
        </Text>
      </div>
    </Stack>
  );
}
