import { posLabel } from "../lib/position";
import { ageOn } from "../lib/age";
import { Anchor, Group, SegmentedControl, Select, Stack, Text, Title } from "@mantine/core";
import { IconArrowLeft } from "@tabler/icons-react";
import { DataTable, type DataTableSortStatus } from "mantine-datatable";
import { useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { loadCsv, loadTeams, seasonLabel, useLoad, useMeta, type GoalieRow, type PlayerInfo, type RatingRow, type SkaterRow } from "../data";
import { fmt, mmss, niceDate, pct, Signed, z } from "../format";
import { LoadError, Loading } from "../components/States";
import { TeamOverview } from "../components/TeamOverview";
import { FranchiseHistory } from "../components/FranchiseHistory";
import { TeamPredictions } from "../components/TeamPredictions";
import { TeamBand } from "../components/TeamStripe";
import { ColourKey, ColumnGuide, type Term, ConfidencePicker } from "../components/Guide";
import { PELO_HELP, goaliePelo, skaterPelo } from "../lib/pelo";
import { withTips } from "../components/HeadTip";
import { tipsFrom } from "../lib/glossary";
import { TOI_STEPS, gamesWord, posGroup, typicalToiPerGame } from "../lib/skaters";

type Sk = SkaterRow & Partial<Pick<RatingRow, "ev_net" | "ev_net_se" | "ev_off" | "ev_off_se" | "ev_def" | "ev_def_se" |
  "pp" | "pp_se" | "pp_toi" | "pk" | "pk_se" | "pk_toi" | "fin" | "fin_sd">> & { pelo?: number | null; pelo_se?: number | null; age?: number | null; pts?: number | null };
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

export default function Team() {
  const code = (useParams().code ?? "").toUpperCase();
  const meta = useMeta();
  const season = meta.data?.current_season;
  const [skSort, setSkSort] = useState<DataTableSortStatus<Sk>>({ columnAccessor: "toi", direction: "desc" });
  const [params, setParams] = useSearchParams();
  const pos = params.get("pos") === "F" || params.get("pos") === "D" ? params.get("pos")! : "all";
  const minToi = Number(params.get("min")) || 0;
  const setParam = (k: string, v: string | null) => {
    const next = new URLSearchParams(params);
    if (v == null) next.delete(k); else next.set(k, v);
    setParams(next, { replace: true });
  };
  const [gkSort, setGkSort] = useState<DataTableSortStatus<Gk>>({ columnAccessor: "gp", direction: "desc" });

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
      team: teams.get(code) ?? null,
      skaters: sk.filter((x) => x.team === code).map((x) => {
        const p = skaterPelo(x, r.get(x.player_id));
        return { ...r.get(x.player_id), ...x, age: age(x.player_id), pts: x.a == null ? null : x.g + x.a, pelo: p?.pelo ?? null, pelo_se: p?.se ?? null };
      }) as Sk[],
      goalies: gk.filter((x) => x.team === code).map((x) => {
        const t = r.get(x.player_id);
        const p = goaliePelo(x, t);
        return { ...x, age: age(x.player_id), saved: t?.gk_saved_per100 ?? null, saved_sd: t?.gk_q_sd != null ? t.gk_q_sd * 100 : null, pelo: p?.pelo ?? null, pelo_se: p?.se ?? null };
      }) as Gk[],
    };
  });
  const skaters = useMemo(() => sortRows((data.data?.skaters ?? [])
    .filter((r) => (pos === "all" || posGroup(r.pos) === pos) && r.toi >= minToi), skSort), [data.data, skSort, pos, minToi]);
  const perGame = useMemo(() => typicalToiPerGame(data.data?.league ?? [], pos === "all" ? undefined : (pos as "F" | "D")), [data.data, pos]);
  const goalies = useMemo(() => sortRows(data.data?.goalies ?? [], gkSort), [data.data, gkSort]);

  if (meta.error || data.error) return <LoadError message={(meta.error ?? data.error)!} />;
  if (!meta.data || !data.data) return <Loading />;
  const { team } = data.data;
  if (!team && !data.data.skaters.length) {
    return <Stack><Title order={1}>Team not found</Title><Text>There's no team "{code}" this season. <Anchor component={Link} to="/teams">See all teams</Anchor>.</Text></Stack>;
  }
  const playerLink = (id: number, name: string) => <Anchor component={Link} to={`/player/${id}`} size="sm" fw={500}>{name}</Anchor>;

  const guide: Term[] = [
        { term: "pELO", def: PELO_HELP },
        { term: "A, PTS", def: "Assists (primary and secondary), and points: goals plus assists." },
        { term: "Sv%", def: "Save percentage on unblocked shots (misses count as saves, so it runs lower than the NHL's)." },
        { term: "TOI/GP", def: "Average ice time per game, all situations." },
        { term: "ixG", def: "Individual expected goals: goals an average shooter would score from his own shots." },
        { term: "5v5 xGF%", def: "His team's share of expected goals with him on the ice at 5-on-5 (raw, not adjusted). 50% is even." },
        { term: "5v5", def: "Adjusted net expected goals per 60 minutes of 5-on-5 vs an average skater (offence + defence), after accounting for teammates, opponents, home ice, score and zone starts." },
        { term: "5v5 off, 5v5 def", def: "The two halves of the 5v5 rating: expected goals created, and expected goals prevented (positive = fewer against), per 60 minutes." },
        { term: "PP, PK", def: "Expected goals created per 60 minutes on the 5-on-4 power play, and prevented per 60 on the 4-on-5 penalty kill, vs an average player in that role. Grey with under 10 minutes this season." },
        { term: "Finishing", def: "Goals per expected goal on his own shots since 2021-22, pulled toward 1.00× (average) until he has enough shots." },
        { term: "GSAx, Talent", def: "Goals saved above expected this season (xGA − GA), and his estimated skill in goals saved per 100 expected goals faced since 2021-22." },
        { term: "Colours", def: "Blue or red only when the range at the chosen confidence level (90% by default) excludes average (for GSAx: when it's bigger than luck alone usually produces). Grey numbers are best guesses that can't yet be told apart from average." },
      ];
  return (
    <Stack gap="md">
      <Anchor component={Link} to="/teams" size="sm"><Group gap={4}><IconArrowLeft size={14} />Teams</Group></Anchor>
      <TeamBand code={code} />
      <div className="prose">
        <Title order={1}>{team?.name ?? code}</Title>
        <Text c="dimmed" size="sm">
          {team ? `${team.division} Division · ` : ""}{seasonLabel(season!)} regular season, through {niceDate(meta.data.last_game)}
        </Text>
      </div>
      <ConfidencePicker />
      <TeamOverview code={code} season={season!} />

      <Title order={2}>Skaters</Title>
      <Text size="xs" c="dimmed" className="prose" mt={-8}>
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
      <DataTable<Sk>
        withTableBorder borderRadius="sm" striped highlightOnHover pinFirstColumn verticalSpacing={6} fz="sm"
        idAccessor="player_id" records={skaters} sortStatus={skSort} onSortStatusChange={setSkSort}
        noRecordsText={minToi || pos !== "all" ? "No skaters match these filters" : "No skaters this season"}
        columns={withTips([
          { accessor: "name", title: "Player", sortable: true, width: 140, render: (r) => playerLink(r.player_id, r.name) },
          { accessor: "age", title: "Age", sortable: true, textAlign: "right" },
          { accessor: "pos", title: "Pos", sortable: true, render: (r) => posLabel(r.pos) },
          { accessor: "gp", title: "GP", sortable: true, textAlign: "right" },
          { accessor: "g", title: "G", sortable: true, textAlign: "right" },
          { accessor: "a", title: "A", sortable: true, textAlign: "right", render: (r) => r.a ?? "–" },
          { accessor: "pts", title: "PTS", sortable: true, textAlign: "right", render: (r) => r.pts ?? "–" },
          { accessor: "toi", title: "TOI/GP", sortable: true, textAlign: "right", render: (r) => <span className="num">{mmss(r.toi / r.gp)}</span> },
          { accessor: "pelo", title: "pELO", sortable: true, textAlign: "right", render: (r) => <Signed v={r.pelo} digits={0} margin={m(r.pelo_se)} /> },
          { accessor: "ev_net", title: "5v5", sortable: true, textAlign: "right", render: (r) => <Signed v={r.ev_net} margin={m(r.ev_net_se)} /> },
          { accessor: "ev_off", title: "5v5 off", sortable: true, textAlign: "right", render: (r) => <Signed v={r.ev_off} margin={m(r.ev_off_se)} /> },
          { accessor: "ev_def", title: "5v5 def", sortable: true, textAlign: "right", render: (r) => <Signed v={r.ev_def} margin={m(r.ev_def_se)} /> },
          { accessor: "pp", title: "PP", sortable: true, textAlign: "right", render: (r) => <Signed v={r.pp} margin={m(r.pp_se, r.pp_toi)} /> },
          { accessor: "pk", title: "PK", sortable: true, textAlign: "right", render: (r) => <Signed v={r.pk} margin={m(r.pk_se, r.pk_toi)} /> },
          { accessor: "fin", title: "Finishing", sortable: true, textAlign: "right",
            render: (r) => r.fin == null ? <span className="num">–</span> :
              <span className={`num ${Math.abs(r.fin - 1) <= z() * (r.fin_sd ?? Infinity) ? "even" : r.fin > 1 ? "good" : "bad"}`}>{fmt(r.fin)}×</span> },
          { accessor: "ixg", title: "ixG", sortable: true, textAlign: "right", render: (r) => <span className="num">{fmt(r.ixg, 1)}</span> },
          { accessor: "oi_xgf_pct_5v5", title: "5v5 xGF%", sortable: true, textAlign: "right", render: (r) => <span className="num">{pct(r.oi_xgf_pct_5v5)}</span> },
        ], tipsFrom(guide))}
      />

      <Title order={2}>Goalies</Title>
      <DataTable<Gk>
        withTableBorder borderRadius="sm" striped highlightOnHover pinFirstColumn verticalSpacing={6} fz="sm"
        idAccessor="player_id" records={goalies} sortStatus={gkSort} onSortStatusChange={setGkSort}
        noRecordsText="No goalies this season"
        columns={withTips([
          { accessor: "name", title: "Goalie", sortable: true, width: 140, render: (r) => playerLink(r.player_id, r.name) },
          { accessor: "age", title: "Age", sortable: true, textAlign: "right" },
          { accessor: "gp", title: "GP", sortable: true, textAlign: "right" },
          { accessor: "ga", title: "GA", sortable: true, textAlign: "right" },
          { accessor: "sv_pct_unblocked", title: "Sv%", sortable: true, textAlign: "right", render: (r) => <span className="num">{pct(r.sv_pct_unblocked)}</span> },
          { accessor: "pelo", title: "pELO", sortable: true, textAlign: "right", render: (r) => <Signed v={r.pelo} digits={0} margin={m(r.pelo_se)} /> },
          { accessor: "gsax", title: "GSAx", sortable: true, textAlign: "right", render: (r) => <Signed v={r.gsax} digits={1} margin={z() * Math.sqrt(r.xga_faced)} /> },
          { accessor: "saved", title: "Talent", sortable: true, textAlign: "right", render: (r) => <Signed v={r.saved} digits={1} margin={m(r.saved_sd)} /> },
          { accessor: "xga_faced", title: "xGA", sortable: true, textAlign: "right", render: (r) => <span className="num">{fmt(r.xga_faced, 1)}</span> },
        ], tipsFrom(guide))}
      />

      <ColourKey />
      <ColumnGuide terms={guide} />
      <TeamPredictions code={code} />
      <FranchiseHistory code={code} />
    </Stack>
  );
}
