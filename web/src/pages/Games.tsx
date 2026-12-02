import { Anchor, Button, Group, Modal, SegmentedControl, Select, Stack, Table, Text, Title } from "@mantine/core";
import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { TeamStripe } from "../components/TeamStripe";
import { loadCsv, loadJson, seasonLabel, useLoad, useMeta, type Meta } from "../data";
import { niceDate } from "../format";
import { LoadError, Loading } from "../components/States";
import { codeByName, type EloPrediction, type EloTeam, type TeamXgGame } from "../lib/teams";
import { DESERVED_GAP, gameVerdict, isUpset, realOrGrey, VERDICT_WORDS, xgByGame } from "../lib/overview";
import { Th } from "../components/HeadTip";
import { getLevel } from "../lib/confidence";
import { gamePreview, gamePreviewCard, type GamePreview } from "../lib/posts/preview";
import { getRenderer } from "../lib/posts/render";
import { loadPreviewInputs } from "../lib/previewData";

/** elo_games.csv: one row per game played this season. */
export interface EloGame {
  game_id: number; Date: string; "Game Type": string; Away: string; Home: string; "Away Score": number; "Home Score": number;
  Outcome: string; "Away ELO Prior": number; "Home ELO Prior": number; "Home Win %": number; "Home Delta": number;
  "Away ELO Post": number; "Home ELO Post": number;
}

const TIPS = new Map([
  ["xG", "Expected goals for each side, away–home, all situations: how many goals an average team would score from those shots."],
  ["Verdict", `Earned it: the winner was ahead on expected goals by ${DESERVED_GAP} or more. Stole one: behind by that much. Coin flip: in between. Upset: the winner had under a 50% chance to win going in.`],
  ["Winner's chance", "The model's win chance, before the game, for the team that won."],
]);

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

/** Upcoming games with lineup-informed win chances (projected lineups, see gamePreview) and a preview card pop-up. */
function UpcomingTable({ upcoming, days, teams, preds, xgRows, season, c }: {
  upcoming: EloPrediction[]; days: string[]; teams: EloTeam[]; preds: EloPrediction[]; xgRows: TeamXgGame[]; season: Meta["current_season"]; c: (n: string) => string;
}) {
  const codes = useMemo(() => [...new Set(upcoming.flatMap((p) => [c(p.Away), c(p.Home)]))].sort(), [upcoming, c]);
  const inputs = useLoad(`games-preview-${season}-${codes.join(",")}`, () => loadPreviewInputs(season, codes));
  const play = useMemo(() => realOrGrey(teams, xgRows).teams, [teams, xgRows]);
  const previews = useMemo(() => {
    const m = new Map<number, GamePreview>();
    if (!inputs.data) return m;
    const d = inputs.data;
    for (const p of upcoming) {
      const g = gamePreview({ gameId: p.game_id, pred: preds, teams: teams as never, play, skaters: d.skaters, goalies: d.goalies,
        ratings: d.ratings, logs: d.logs, live: d.live, notes: d.notes });
      if (g) m.set(p.game_id, g);
    }
    return m;
  }, [inputs.data, upcoming, preds, teams, play]);
  const [open, setOpen] = useState<number | null>(null);
  const chance = (p: EloPrediction, home: boolean) => {
    const g = previews.get(p.game_id);
    return g ? (home ? g.adjHome : 1 - g.adjHome) * 100 : p[home ? "Home Win %" : "Away Win %"];
  };
  return (
    <>
      <Table.ScrollContainer minWidth={340}>
        <Table fz="xs" verticalSpacing={5} withTableBorder>
          <Table.Thead><Table.Tr>
            <Table.Th>Away</Table.Th><Th>Win chance</Th><Table.Th>Home</Table.Th><Th>Win chance</Th><Table.Th />
          </Table.Tr></Table.Thead>
          <Table.Tbody>
            {days.flatMap((d) => [
              <Table.Tr key={d} className="day-row"><Table.Td colSpan={5}><Text size="xs" fw={600}>{weekday(d)}</Text></Table.Td></Table.Tr>,
              ...upcoming.filter((p) => p.Date === d).map((p) => (
                <Table.Tr key={p.game_id}>
                  <Table.Td><TeamStripe code={c(p.Away)} /><Anchor component={Link} to={`/teams/${c(p.Away)}`} size="sm">{c(p.Away)}</Anchor></Table.Td>
                  <Table.Td><Chance p={chance(p, false)} bold={chance(p, false) > 50} /></Table.Td>
                  <Table.Td><TeamStripe code={c(p.Home)} /><Anchor component={Link} to={`/teams/${c(p.Home)}`} size="sm">{c(p.Home)}</Anchor></Table.Td>
                  <Table.Td><Chance p={chance(p, true)} bold={chance(p, true) > 50} /></Table.Td>
                  <Table.Td>{previews.has(p.game_id) && <Button size="compact-xs" variant="light" onClick={() => setOpen(p.game_id)}>Preview</Button>}</Table.Td>
                </Table.Tr>
              )),
            ])}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      {inputs.error && <Text size="xs" c="dimmed" mt={4}>Lineup news isn't available right now, so these are the model's own chances.</Text>}
      {!inputs.data && !inputs.error && <Text size="xs" c="dimmed" mt={4}>Loading lineup news…</Text>}
      <PreviewModal game={open != null ? previews.get(open) ?? null : null} onClose={() => setOpen(null)} />
    </>
  );
}

/** The social game-preview card (same image as /posts), drawn in the browser. */
function PreviewModal({ game, onClose }: { game: GamePreview | null; onClose: () => void }) {
  const [png, setPng] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    setPng(null); setErr(null);
    if (!game) return;
    let live = true, url: string | null = null;
    const post = gamePreviewCard(game, getLevel());
    getRenderer().then((r) => {
      if (!live) return;
      url = URL.createObjectURL(new Blob([r.render(post.svg) as BlobPart], { type: "image/png" }));
      setPng(url);
    }, (e: Error) => live && setErr(`Couldn't draw the card: ${e.message}`));
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
  }, [game]);
  return (
    <Modal opened={game != null} onClose={onClose} size="lg" title={game ? `${game.away.code} at ${game.home.code}` : ""} centered>
      {err ? <Text size="sm" c="red">{err}</Text> : !png ? <Text size="sm" c="dimmed">Drawing the card…</Text>
        : <img src={png} alt={`Game preview: ${game?.away.name} at ${game?.home.name}, with projected lineups and win chances`} style={{ width: "100%", height: "auto", display: "block" }} />}
      {png && game && <Group mt="xs" justify="flex-end"><Button component="a" href={png} download={`greyarea-preview-${game.id}.png`} size="xs" variant="default">Download image</Button></Group>}
    </Modal>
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
    return { season, ratings, games, preds, xg: xgByGame(xg), xgRows: xg };
  });
  if (meta.error || data.error) return <LoadError message={(meta.error ?? data.error)!} />;
  if (!meta.data || !data.data) return <Loading />;
  const { season, ratings, games, preds, xg, xgRows } = data.data;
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
    const verdict = ax != null && hx != null ? gameVerdict(homeWon ? hx : ax, homeWon ? ax : hx) : null;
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
              {plural(rows.length, "game")}: {plural(count("earned"), "winner")} earned it, {count("stole")} stole one,{" "}
              {plural(count("coin flip"), "coin flip")}. {upsets === 0 ? "Every favourite won." : `${plural(upsets, "upset")} by the model's odds.`}
            </Text>
            <Table.ScrollContainer minWidth={560}>
              <Table striped fz="sm" verticalSpacing={5} withTableBorder>
                <Table.Thead><Table.Tr>
                  <Table.Th>Away</Table.Th><Table.Th ta="center">Score</Table.Th><Table.Th>Home</Table.Th>
                  <Th ta="center" tips={TIPS}>xG</Th><Th tips={TIPS}>Verdict</Th>
                  <Th ta="right" tips={TIPS}>Winner's chance</Th><Th ta="right">ELO swing</Th>
                </Table.Tr></Table.Thead>
                <Table.Tbody>
                  {rows.map(({ g, homeWon, chance, upset, swing, ax, hx, verdict }) => (
                    <Table.Tr key={g.game_id}>
                      <Table.Td fw={homeWon ? 400 : 600}><TeamStripe code={c(g.Away)} /><Anchor component={Link} to={`/teams/${c(g.Away)}`} size="sm" fw={homeWon ? 400 : 600}>{c(g.Away)}</Anchor></Table.Td>
                      <Table.Td ta="center" className="num"><Anchor component={Link} to={`/game/${g.game_id}`} size="sm" title="Game page: xG flow and shot map">{g["Away Score"]}–{g["Home Score"]}{g.Outcome === "OT" || g.Outcome === "SO" ? ` ${g.Outcome}` : ""}</Anchor></Table.Td>
                      <Table.Td><TeamStripe code={c(g.Home)} /><Anchor component={Link} to={`/teams/${c(g.Home)}`} size="sm" fw={homeWon ? 600 : 400}>{c(g.Home)}</Anchor></Table.Td>
                      <Table.Td ta="center" className="num" c="dimmed">{ax != null && hx != null ? `${ax.toFixed(1)}–${hx.toFixed(1)}` : "–"}</Table.Td>
                      <Table.Td style={{ whiteSpace: "nowrap" }}>
                        {verdict && <Text span size="sm" fw={verdict === "coin flip" ? 400 : 600}>{VERDICT_WORDS[verdict]}</Text>}
                        {upset && <span className="tag" style={{ marginLeft: 6 }}>Upset</span>}
                      </Table.Td>
                      <Table.Td ta="right" className="num">{Math.round(chance)}%</Table.Td>
                      <Table.Td ta="right" className="num">±{swing.toFixed(1)}</Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </Table.ScrollContainer>
            <Text size="xs" c="dimmed" mt={4}>
              Tap a score for the game's xG flow and shot map. xG: expected goals, away–home, all situations. Verdict: the winner
              earned it (ahead on xG by {DESERVED_GAP} or more), stole one (behind by that much) or won a coin flip; one game is
              mostly luck, so none of it is coloured. Winner's chance: the model's pre-game win chance for the team that won.
              ELO swing: points the winner gained and the loser lost. Ratings move most when the underdog wins in regulation or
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
          : <UpcomingTable upcoming={upcoming} days={upDays} teams={ratings} preds={preds} xgRows={xgRows} season={season} c={c} />}
        <Text size="xs" c="dimmed" mt={4}>
          Chances use the ratings through {niceDate(meta.data.last_game)} and include home ice; overtime and shootout wins count
          as wins. Win chances use projected lineups where we have them: last game's lineup, minus players out, plus call-ups at replacement level (a rough estimate; lineups aren't confirmed). The model's own chance, which doesn't know about injuries, is in the preview. Since 2005-06 the favourite has won
          58% of games — see <Anchor component={Link} to="/accuracy" size="xs">model accuracy</Anchor>.
        </Text>
      </div>
    </Stack>
  );
}
