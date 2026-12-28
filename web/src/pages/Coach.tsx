import { Anchor, Button, Group, Stack, Table, Text, Title } from "@mantine/core";
import { IconArrowLeft } from "@tabler/icons-react";
import { useState } from "react";
import { Link, useParams } from "react-router";
import { Answer } from "../components/Answer";
import { StintSwing } from "../components/CoachHistory";
import { FranchiseEloChart } from "../components/FranchiseEloChart";
import { LoadError, Loading } from "../components/States";
import { TeamChip } from "../components/TeamStripe";
import { loadCsv, seasonLabel, useLoad, useMeta } from "../data";
import { useConfidence } from "../format";
import { careerHeadline, recordText, signedInt, surname, tenure, tenureLong, type CoachSeason, type CoachStint } from "../lib/coaches";
import { seasonKey, type FGame } from "../lib/franchiseElo";
import type { EloTeam } from "../lib/teams";
import { PageTitle } from "../lib/usePageTitle";

/** Games shown after a coach left: enough to see what came next. */
const AFTER = 42;
/** Season rows shown before "Show every season". */
const SHORT = 7;

interface Hist { season: number; franchise: number; Team: string }

/** A head coach's page: each team he has coached since 2009-10, what he took over, and what the team's ELO did. */
export default function Coach() {
  const slug = (useParams().slug ?? "").toLowerCase();
  const meta = useMeta();
  useConfidence();
  const d = useLoad("coach-tables", async () => {
    const [stints, seasons, teams, hist] = await Promise.all([loadCsv<CoachStint>("coach_stints.csv"), loadCsv<CoachSeason>("coach_seasons.csv"),
      loadCsv<EloTeam>("elo_ratings.csv"), loadCsv<Hist>("elo_history.csv")]);
    return { stints, seasons, code: new Map(teams.map((t) => [t.franchise, t.Abbrev])), name: new Map(hist.map((h) => [`${h.franchise}-${h.season}`, h.Team])) };
  });
  if (d.error || meta.error) return <LoadError message={(d.error ?? meta.error)!} />;
  if (!d.data || !meta.data) return <Loading />;
  const { stints, seasons, code, name } = d.data;
  const his = stints.filter((s) => s.slug === slug).sort((a, b) => (a.start < b.start ? 1 : -1));   // newest first
  if (!his.length) {
    return <Stack><PageTitle name="Coach not found" /><Title order={1}>Coach not found</Title>
      <Text>No NHL head coach since 2009-10 has this address. Every coach is listed under Franchise history on his <Anchor component={Link} to="/teams">team's page</Anchor>.</Text></Stack>;
  }
  const teamName = (s: CoachStint) => name.get(`${s.franchise}-${seasonKey(s.last_game)}`) ?? code.get(s.franchise) ?? "";   // as it was called then
  const latest = his[0], total = his.reduce((t, s) => ({ w: t.w + s.w, l: t.l + s.l, otl: t.otl + s.otl }), { w: 0, l: 0, otl: 0 });
  const back = code.get(latest.franchise);

  return (
    <Stack gap="md">
      <PageTitle name={latest.coach} />
      <Anchor component={Link} to={`/teams/${back}`} size="sm"><Group gap={4}><IconArrowLeft size={14} />{name.get(`${latest.franchise}-${meta.data.current_season}`) ?? back}</Group></Anchor>
      <div className="prose">
        <Title order={1}>{latest.coach}</Title>
        <Text c="dimmed" size="sm">
          {latest.current ? `Head coach, ${teamName(latest)}, ${tenureLong(latest)}` : `Last NHL head coaching job: ${teamName(latest)}, ${tenureLong(latest)}`}
          . <span className="num">{recordText(total)}</span> {his.length > 1 ? `with ${his.length} teams ` : ""}since 2009-10.
        </Text>
      </div>
      <Answer title={careerHeadline(his, teamName)} />
      {his.map((s) => <Stint key={`${s.franchise}-${s.stint}`} s={s} team={teamName(s)} code={code.get(s.franchise) ?? ""} stints={stints} seasons={seasons} current={meta.data!.current_season} />)}
      <Text size="xs" c="dimmed" className="prose">
        A coach's ELO includes his roster, goalies and luck, so this is history, not a rating of him. ELO won or lost counts playoff games and leaves
        out the off-season pull to 1500. Every team restarted at 1500 in 2025-26, when the ELO began to leave out the lineup. 5v5 xG is the team's
        share of the expected goals at five-on-five. Records are regular season; stand-ins of 8 games or fewer count for the regular coach.
      </Text>
    </Stack>
  );
}

function Stint({ s, team, code, stints, seasons, current }: { s: CoachStint; team: string; code: string; stints: CoachStint[]; seasons: CoachSeason[]; current: number }) {
  const [all, setAll] = useState(false);
  const g = useLoad(`franchise-games-${s.franchise}`, () => loadCsv<FGame>(`elo_franchise_${s.franchise}.csv`));
  const first = seasonKey(s.first_game), last = seasonKey(s.last_game);
  // the season before him (unless names start with him), his seasons, and the rest of the season he left
  const before = s.from_start ? first : first - 10001;
  const rows = seasons.filter((x) => x.franchise === s.franchise && x.season >= before && x.season <= last && !(x.season === last && x.stint > s.stint && s.current))
    .sort((a, b) => a.season - b.season || a.stint - b.stint);
  const mine = (x: CoachSeason) => x.stint === s.stint;
  const shown = all || rows.length <= SHORT ? rows : rows.slice(-SHORT);

  // the same games for the chart: from that season to 42 games after he left
  let chart = null;
  if (g.data) {
    const a = g.data.findIndex((x) => x.game_id === s.first_game), end = s.current ? g.data.length - 1 : g.data.findIndex((x) => x.game_id === s.last_game);
    const from = s.from_start ? a : g.data.findIndex((x) => seasonKey(x.game_id) >= before);
    if (a >= 0 && end >= 0) {
      const games = g.data.slice(from, end + 1 + AFTER), at = new Map(games.map((x, i) => [x.game_id, i]));
      const ids = g.data.map((x) => x.game_id), idx = (id: number) => ids.indexOf(id);
      const near = stints.filter((x) => x.franchise === s.franchise && idx(x.last_game) >= from && idx(x.first_game) < from + games.length).sort((x, y) => x.stint - y.stint)
        .map((x) => ({ ...x, first_game: at.has(x.first_game) ? x.first_game : games[0].game_id, last_game: at.has(x.last_game) ? x.last_game : games[games.length - 1].game_id }));
      chart = <FranchiseEloChart games={games} rows={[]} current={current} coaches={{ stints: near, sel: near.findIndex((x) => x.stint === s.stint), whole: true }} />;
    }
  }

  return (
    <section>
      <Group gap={8} mb={6} mt="xs" align="center" wrap="wrap">
        <TeamChip code={code} home to /><Title order={2} size="h3">{team}</Title><Text size="sm" c="dimmed">{tenure(s)} · {recordText(s)}</Text>
      </Group>
      {chart ?? <Text size="xs" c="dimmed">{g.error ? "The game-by-game chart isn't available right now." : "Loading the game-by-game chart…"}</Text>}
      <div className="panel" style={{ padding: "8px 10px", marginTop: 8, maxWidth: 620 }}><StintSwing s={s} /></div>
      <Table fz="sm" verticalSpacing={5} withTableBorder mt="xs" maw={620}>
        <Table.Thead><Table.Tr>
          <Table.Th>Season</Table.Th><Table.Th>Coach</Table.Th><Table.Th ta="right">Games</Table.Th><Table.Th ta="right">5v5 xG</Table.Th><Table.Th ta="right">ELO</Table.Th>
        </Table.Tr></Table.Thead>
        <Table.Tbody>
          {shown.map((x) => (
            <Table.Tr key={`${x.season}-${x.stint}`} style={mine(x) ? { fontWeight: 600, background: "color-mix(in srgb, var(--mantine-color-text) 8%, transparent)" } : undefined}>
              <Table.Td className="num">{seasonLabel(x.season)}</Table.Td>
              <Table.Td>{mine(x) ? surname(x.coach) : <Anchor component={Link} to={`/coach/${x.slug}`} size="sm">{surname(x.coach)}</Anchor>}</Table.Td>
              <Table.Td ta="right" className="num">{x.gp}</Table.Td>
              <Table.Td ta="right" className="num">{(x.xg_pct * 100).toFixed(1)}%</Table.Td>
              <Table.Td ta="right" className="num">{signedInt(x.gain)}</Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      {rows.length > SHORT && <Button variant="default" size="xs" mt={6} onClick={() => setAll(!all)}>{all ? "Show fewer seasons" : `Show every season (${rows.length} rows)`}</Button>}
    </section>
  );
}
