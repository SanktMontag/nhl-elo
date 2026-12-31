import { ageOn } from "../lib/age";
import { Anchor, Button, Group, SegmentedControl, Select, Stack, Switch, Text, Title } from "@mantine/core";
import { IconArrowLeft } from "@tabler/icons-react";
import { DataTable, type DataTableSortStatus } from "mantine-datatable";
import { useMemo, useState } from "react";
import { Link, useLocation, useParams, useSearchParams } from "react-router";
import { loadCsv, loadTeams, seasonLabel, useLoad, useMeta, type GoalieRow, type PlayerInfo, type RatingRow, type SkaterRow } from "../data";
import { fmt, niceDate, pct, Signed, z } from "../format";
import { PageTitle } from "../lib/usePageTitle";
import { LoadError, Loading } from "../components/States";
import { TeamOverview, useTeamElo } from "../components/TeamOverview";
import { FoldSections } from "../components/FoldSections";
import { HeadCoach } from "../components/HeadCoach";
import { FranchiseHistory } from "../components/FranchiseHistory";
import { FranchiseLeaders } from "../components/FranchiseLeaders";
import { TeamPredictions } from "../components/TeamPredictions";
import { TeamOdds } from "../components/TeamOdds";
import { TeamShots } from "../components/TeamShots";
import { MiniBars, MiniCalls, MiniLine, MiniRank, MiniRanges, MiniShots, useTeamMinis } from "../components/Minis";
import { MiniShape, TeamRoster } from "../components/TeamRoster";
import { TeamTop } from "../components/TeamTop";
import { TeamBand } from "../components/TeamStripe";
import { ColourKey, ColumnGuide, type Term } from "../components/Guide";
import { goaliePelo, skaterPelo } from "../lib/pelo";
import { leaderMinimums } from "../lib/minimums";
import { getLevel } from "../lib/confidence";
import { Answer, PlayerRows } from "../components/Answer";
import { withTips } from "../components/HeadTip";
import { tipsFrom } from "../lib/glossary";
import { TOI_STEPS, VIEWS, defaultMinToi, gamesWord, mergeRatings, percentiles, posGroup, sortSkaters, typicalToiPerGame, viewFrom, type Skater, type View } from "../lib/skaters";
import { natural, skaterColumns, viewMetrics } from "../components/SkaterColumns";

type Gk = GoalieRow & { age?: number | null; saved?: number | null; saved_sd?: number | null; pelo?: number | null; pelo_se?: number | null };

/** Margin for a rating: none (grey) when there's no standard error or too few minutes behind it. */
const m = (se: number | null | undefined, minutes?: number | null) =>
  se == null || (minutes != null && minutes < 10) ? Infinity : z() * se;

function sortRows<T>(rows: T[], s: DataTableSortStatus<T>): T[] {
  const k = s.columnAccessor as keyof T, dir = s.direction === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = a[k], y = b[k];
    if (x == null) return 1;
    if (y == null) return -1;
    return (x < y ? -1 : x > y ? 1 : 0) * dir;
  });
}

type OddsDay = { Abbrev: string; Date: string; Playoffs: number };

export default function Team() {
  const code = (useParams().code ?? "").toUpperCase();
  const meta = useMeta();
  const season = meta.data?.current_season;
  const [skSort, setSkSort] = useState<DataTableSortStatus<Skater>>({ columnAccessor: "toi_gp", direction: "desc" });
  const [params, setParams] = useSearchParams();
  const pos = params.get("pos") === "F" || params.get("pos") === "D" ? params.get("pos")! : "all";
  const minToi = Number(params.get("min")) || 0;
  const setParam = (k: string, v: string | null) => {
    const next = new URLSearchParams(params);
    if (v == null) next.delete(k); else next.set(k, v);
    setParams(next, { replace: true });
  };
  const view: View = viewFrom(params.get("view"));   // the Skaters page's views
  const viewInfo = VIEWS.find((v) => v.value === view)!;
  const metrics = viewMetrics(view, true);
  // a sort column that the new view doesn't have falls back to ice time
  const skKey = String(skSort.columnAccessor);
  const sortKey = ["name", "age", "pos", "gp"].includes(skKey) || metrics.some((x) => x.key === skKey) ? skKey : "toi_gp";
  const showPct = params.get("pctl") === "1";
  // open what a link points at: Model accuracy's team picker (#predictions), or a shared skater-table view
  const { hash } = useLocation();
  const initial = hash === "#predictions" ? ["predictions"] : ["view", "pos", "min", "pctl"].some((k) => params.has(k)) ? ["skaters"] : [];
  const [gkSort, setGkSort] = useState<DataTableSortStatus<Gk>>({ columnAccessor: "gp", direction: "desc" });
  // the full tables sit behind a toggle under each answer; a shared link to a table view opens it
  const minis = useTeamMinis(code), teamElo = useTeamElo(season);
  const oddsHistory = useLoad("odds-history", () => loadCsv<OddsDay>("elo_simulation_history.csv"));
  const [skTable, setSkTable] = useState(initial.includes("skaters"));
  const [gkTable, setGkTable] = useState(false);

  const data = useLoad(`team-${code}-${season}`, async () => {
    if (!season) return null;
    const [teams, sk, gk, ratings, info] = await Promise.all([
      loadTeams(season), loadCsv<SkaterRow>(`skaters_${season}.csv`), loadCsv<GoalieRow>(`goalies_${season}.csv`),
      loadCsv<RatingRow>("ratings.csv"),
      loadCsv<PlayerInfo>("player_info.csv").catch(() => [] as PlayerInfo[]),
    ]);
    const r = new Map(ratings.map((x) => [x.player_id, x]));
    const born = new Map(info.map((x) => [x.player_id, x.birth_date]));
    const age = (id: number) => ageOn(born.get(id), meta.data!.as_of);
    return {
      league: sk,
      merged: mergeRatings(sk, ratings.filter((x) => x.season === season), meta.data!.seasons[String(season)]?.league_avg?.xgf60_5v5),
      team: teams.get(code) ?? null,
      age,
      goalies: gk.filter((x) => x.team === code).map((x) => {
        const t = r.get(x.player_id);
        const p = goaliePelo(x, t);
        return { ...x, age: age(x.player_id), saved: t?.gk_saved_per100 ?? null, saved_sd: t?.gk_q_sd != null ? t.gk_q_sd * 100 : null, pelo: p?.pelo ?? null, pelo_se: p?.se ?? null };
      }) as Gk[],
    };
  });
  const skaters = useMemo(() => sortSkaters((data.data?.merged ?? [])
    .filter((r) => r.team === code && (pos === "all" || posGroup(r.pos) === pos) && r.toi >= minToi)
    .map((r) => ({ ...r, age: data.data!.age(r.player_id) })), sortKey, skSort.direction), [data.data, code, sortKey, skSort.direction, pos, minToi]);
  const roster = useMemo(() => new Set((data.data?.merged ?? []).filter((r) => r.team === code).map((r) => r.player_id)), [data.data, code]);
  const perGame = useMemo(() => typicalToiPerGame(data.data?.league ?? [], pos === "all" ? undefined : (pos as "F" | "D")), [data.data, pos]);
  // percentiles rank against the whole league, not the roster: over the ice-time filter, or the Skaters page's default minimum
  const pctMin = minToi || defaultMinToi(meta.data?.seasons[String(season)]?.games ?? 0);
  const ranks = useMemo(() => percentiles(data.data?.merged ?? [], pctMin), [data.data, pctMin]);
  const goalies = useMemo(() => sortRows(data.data?.goalies ?? [], gkSort), [data.data, gkSort]);

  if (meta.error || data.error) return <LoadError message={(meta.error ?? data.error)!} />;
  if (!meta.data || !data.data) return <Loading />;
  const { team } = data.data;
  if (!team && !data.data.merged.some((r) => r.team === code)) {
    return <Stack><PageTitle name="Team not found" /><Title order={1}>Team not found</Title><Text>There's no team "{code}" this season. <Anchor component={Link} to="/teams">See all teams</Anchor>.</Text></Stack>;
  }
  const minEv = leaderMinimums(meta.data.seasons[String(season)]?.games ?? 0).ev;
  // same two-part layout as the player page
  const thisSeason = `This season, ${seasonLabel(season!)}`, history = "Over the years";
  const playerLink = (id: number, name: string) => <Anchor component={Link} to={`/player/${id}`} size="sm" fw={500}>{name}</Anchor>;

  // the small graphics on the closed rows
  const eloName = teamElo.data?.ratings.find((r) => r.Abbrev === code)?.Team;
  const eloGames = (teamElo.data?.games ?? []).filter((g) => g.Team === eloName && g["Game Type"] === "REG").sort((a, b) => a.Date.localeCompare(b.Date) || a.game_id - b.game_id);
  const playoffs = (oddsHistory.data ?? []).filter((r) => r.Abbrev === code && r.Date !== "preseason").sort((a, b) => a.Date.localeCompare(b.Date)).map((r) => r.Playoffs);
  const rated = data.data.merged.filter((r) => r.team === code && (r.rating?.ev_toi ?? 0) >= minEv)
    .map((r) => ({ r, p: skaterPelo(r, r.rating) })).filter((o) => o.p)
    .map(({ r, p }) => ({ id: r.player_id, name: r.name, team: code, v: p!.pelo, m: p!.se == null ? Infinity : z() * p!.se }))
    .sort((a, b) => b.v - a.v);
  const nets = [...data.data.goalies].filter((g) => g.pelo != null).sort((a, b) => b.gp - a.gp).map((g) => ({ v: g.pelo!, m: m(g.pelo_se) ?? Infinity }));

  const guide: Term[] = [
        { term: "GP", def: "Games played." },
        ...metrics.map((x) => ({ term: x.label, def: x.def })),
        { term: "Percentile", def: "Turn on \"Percentiles\" to see where each value ranks among all NHL skaters of the same position group, 0 to 100, higher = better. It ranks over the ice-time filter, or about 8 minutes per team game when set to any ice time. Raw percentiles say nothing about luck: a high one can still be grey." },
        { term: "Sv%", def: "Save percentage: saves divided by shots on goal." },
        { term: "GSAx, Talent", def: "Goals saved above expected this season (xGA − GA), and his estimated skill in goals saved per 100 expected goals faced since 2021-22." },
        { term: "Colours", def: "Blue or red only when the range at the chosen confidence level (90% by default) excludes average (for GSAx: when it's bigger than luck alone usually produces). Grey numbers are best guesses that can't yet be told apart from average." },
      ];
  return (
    <Stack gap="md">
      <Anchor component={Link} to="/teams" size="sm"><Group gap={4}><IconArrowLeft size={14} />Teams</Group></Anchor>
      <TeamBand code={code} />
      <div className="prose">
        <PageTitle name={team?.name ?? code} />
        <Title order={1}>{team?.name ?? code}</Title>
        <Text c="dimmed" size="sm">
          {team ? `${team.division} Division · ` : ""}{seasonLabel(season!)} regular season, through {niceDate(meta.data.last_game)}
        </Text>
        <HeadCoach code={code} />
      </div>
      <TeamTop code={code} season={season!} />

      <FoldSections key={code} initial={initial} items={[
        { id: "elo", group: thisSeason, title: "ELO this season", hint: "The team base, game by game", aside: <MiniLine v={eloGames.map((g) => g["ELO Post Game"])} />, body: <TeamOverview code={code} season={season!} part="elo" /> },
        { id: "recent", group: thisSeason, title: "What moved the rating", hint: "Last 10 games: result and chances, in ELO points", aside: <MiniBars v={eloGames.slice(-10).map((g) => g["+/- ELO"])} />, body: <TeamOverview code={code} season={season!} part="recent" /> },
        { id: "odds", group: thisSeason, title: "Playoff odds over time", hint: "Playoffs, division and Cup chances", aside: <MiniLine v={playoffs} range={[0, 1]} at={0.5} />, body: <TeamOdds code={code} /> },
        { id: "roster", group: thisSeason, title: "Team shape and roles", hint: "Against an average NHL team", aside: <MiniShape code={code} season={season!} />, body: <TeamRoster code={code} season={season!} /> },
        { id: "skaters", group: thisSeason, title: "Skaters", hint: "Who clearly helps, and the full roster table", aside: <MiniBars v={rated.map((x) => x.v)} strong={rated.map((x) => Math.abs(x.v) > x.m)} />, body: (<>
      {(() => {
        const up = rated.filter((x) => x.v - x.m > 0), down = rated.filter((x) => x.v + x.m < 0);
        const grey = rated.length - up.length - down.length;
        return rated.length ? (
          <Stack gap={6}>
            <Answer small title={`${up.length} ${up.length === 1 ? "skater clearly adds" : "skaters clearly add"} to the team; ${down.length} clearly ${down.length === 1 ? "costs" : "cost"} it.`}
              sub={`${grey} more ${grey === 1 ? "is" : "are"} too close to average to call. Bands are ${getLevel()}% ranges; skaters with ${minEv}+ 5v5 minutes.`} />
            <PlayerRows noTeam unit="pELO: ELO points he adds per game" groups={[
              ...(up.length ? [{ label: "Clearly adds", rows: up }] : []),
              ...(down.length ? [{ label: "Clearly costs", rows: down }] : []),
              ...(!up.length && !down.length ? [{ label: "Highest, all within range of average", rows: rated.slice(0, 5) }] : []),
            ]} />
          </Stack>
        ) : null;
      })()}
      <Button variant="default" size="xs" onClick={() => setSkTable((v) => !v)} style={{ alignSelf: "flex-start" }}>
        {skTable ? "Hide the full table" : "Show every skater: the full table"}
      </Button>
      {skTable && (<>
      <Text size="xs" c="dimmed" className="prose">
        Players whose latest game this season was for {code}. Their numbers cover the whole season, including time with
        other teams.{minToi > 0 && ` Showing ${minToi}+ minutes (${gamesWord(minToi, perGame)} for a regular player). Minutes, not games, because a 6-minute game and a 22-minute game aren't the same sample.`}
      </Text>
      <Group gap="sm" wrap="wrap">
        <SegmentedControl value={pos} onChange={(v) => setParam("pos", v === "all" ? null : v)}
          data={[{ value: "all", label: "All" }, { value: "F", label: "Forwards" }, { value: "D", label: "Defence" }]} />
        <Select aria-label="Minimum ice time" w={190} allowDeselect={false} value={String(minToi)}
          data={TOI_STEPS.map((s) => ({ value: String(s), label: s === 0 ? "Any ice time" : `${s}+ min · ~${gamesWord(s, perGame).replace("about ", "")}` }))}
          onChange={(v) => setParam("min", v === "0" ? null : v)} />
      </Group>
      <SegmentedControl value={view} onChange={(v) => setParam("view", v === "overview" ? null : v)}
        data={VIEWS.map((v) => ({ value: v.value, label: v.label }))} style={{ alignSelf: "flex-start" }} />
      <Switch size="sm" label="Percentiles" checked={showPct} onChange={(e) => setParam("pctl", e.currentTarget.checked ? "1" : null)} />
      <Text size="sm" className="prose"><b>{viewInfo.label}.</b> {viewInfo.blurb}{view === "onice" && " Only games with an NHL shift chart count."}
        {showPct && ` The small number after each value is his percentile among all NHL skaters in his position group (forwards or defencemen) with ${pctMin ? `${pctMin}+ minutes` : "any ice time"} this season: 90 = better than 90% of them. A dash means he's under that or has too few minutes in that situation.`}</Text>
      <DataTable<Skater>
        withTableBorder borderRadius="sm" striped highlightOnHover pinFirstColumn verticalSpacing={6} fz="sm"
        idAccessor="player_id" records={skaters} sortStatus={{ columnAccessor: sortKey, direction: skSort.direction }}
        onSortStatusChange={(x) => setSkSort(String(x.columnAccessor) === sortKey ? x : { ...x, direction: natural(String(x.columnAccessor)) })}
        noRecordsText={minToi || pos !== "all" ? "No skaters match these filters" : "No skaters this season"}
        columns={withTips(skaterColumns({ metrics, pct: ranks, showPct, withTeam: false }), tipsFrom(guide))}
      />
      <ColourKey picker={false} />
      <ColumnGuide terms={guide} />
      </>)}
        </>) },
        { id: "goalies", group: thisSeason, title: "Goalies", hint: "Who's in net, and how much luck is in the numbers", aside: <MiniRanges rows={nets} />, body: (<>
      {goalies.length > 0 && (() => {
        const rows = [...goalies].filter((g) => g.pelo != null).sort((a, b) => b.gp - a.gp)
          .map((g) => ({ id: g.player_id, name: g.name, team: code, v: g.pelo!, m: m(g.pelo_se) ?? Infinity, note: `${g.gp} GP` }));
        const lead = [...goalies].sort((a, b) => b.gp - a.gp)[0];
        const lm = z() * Math.sqrt(lead.xga_faced);
        const word = lead.gsax - lm > 0 ? "clearly more than an average goalie would" : lead.gsax + lm < 0 ? "clearly fewer than an average goalie would" : "within what luck alone gives";
        return (
          <Stack gap={6}>
            <Answer small title={`${lead.name.split(" ").slice(-1)[0]} has saved ${lead.gsax >= 0 ? `${lead.gsax.toFixed(1)} more` : `${(-lead.gsax).toFixed(1)} fewer`} goals than expected: ${word}.`}
              sub={`${lead.ga} goals on ${fmt(lead.xga_faced, 1)} expected in ${lead.gp} games. Below: each goalie's rating, with its ${getLevel()}% range.`} />
            {rows.length > 0 && <PlayerRows noTeam unit="pELO: ELO points he adds per game" rows={rows} />}
          </Stack>
        );
      })()}
      <Button variant="default" size="xs" onClick={() => setGkTable((v) => !v)} style={{ alignSelf: "flex-start" }}>
        {gkTable ? "Hide the full table" : "Show the full goalie table"}
      </Button>
      {gkTable && (<>
      <DataTable<Gk>
        withTableBorder borderRadius="sm" striped highlightOnHover pinFirstColumn verticalSpacing={6} fz="sm"
        idAccessor="player_id" records={goalies} sortStatus={gkSort} onSortStatusChange={setGkSort}
        noRecordsText="No goalies this season"
        columns={withTips([
          { accessor: "name", title: "Goalie", sortable: true, width: 140, render: (r) => playerLink(r.player_id, r.name) },
          { accessor: "age", title: "Age", sortable: true, textAlign: "right" },
          { accessor: "gp", title: "GP", sortable: true, textAlign: "right" },
          { accessor: "ga", title: "GA", sortable: true, textAlign: "right" },
          { accessor: "sv_pct", title: "Sv%", sortable: true, textAlign: "right", render: (r) => <span className="num">{pct(r.sv_pct)}</span> },
          { accessor: "pelo", title: "pELO", sortable: true, textAlign: "right", render: (r) => <Signed v={r.pelo} digits={0} margin={m(r.pelo_se)} /> },
          { accessor: "gsax", title: "GSAx", sortable: true, textAlign: "right", render: (r) => <Signed v={r.gsax} digits={1} margin={z() * Math.sqrt(r.xga_faced)} /> },
          { accessor: "saved", title: "Talent", sortable: true, textAlign: "right", render: (r) => <Signed v={r.saved} digits={1} margin={m(r.saved_sd)} /> },
          { accessor: "xga_faced", title: "xGA", sortable: true, textAlign: "right", render: (r) => <span className="num">{fmt(r.xga_faced, 1)}</span> },
        ], tipsFrom(guide))}
      />

      <ColourKey picker={false} />
      <ColumnGuide terms={guide} />
      </>)}
        </>) },
        { id: "shots", group: thisSeason, title: "Shot map", hint: "Where its shots come from, and where it allows them", aside: <MiniShots shots={minis?.shotsFor} against={minis?.shotsAgainst} />, body: <TeamShots code={code} season={season!} /> },
        { id: "predictions", group: history, title: "How the model called them", hint: "Playoff calls, season by season", aside: <MiniCalls v={minis?.calls ?? []} />, body: <TeamPredictions code={code} /> },
        { id: "leaders", group: history, title: "Franchise leaders", hint: "Points, goals, chances and Impact, in one sortable table", aside: <MiniRank v={minis?.points ?? []} />, body: <FranchiseLeaders code={code} roster={roster} /> },
        { id: "franchise", group: history, title: "Franchise history", hint: "ELO since 2005-06, by coach and by season", aside: <MiniLine v={minis?.elo ?? []} at={1500} />, body: <FranchiseHistory key={code} code={code} /> },
      ]} />
    </Stack>
  );
}
