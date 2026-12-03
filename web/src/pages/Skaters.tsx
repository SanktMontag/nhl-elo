import { posLabel } from "../lib/position";
import { ageDate, ageOn } from "../lib/age";
import { Anchor, Button, Group, Pagination, Select, SegmentedControl, SimpleGrid, Stack, Switch, Text, TextInput, Title } from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import { IconDownload, IconSearch } from "@tabler/icons-react";
import { DataTable, type DataTableColumn, type DataTableSortStatus } from "mantine-datatable";
import { useMemo } from "react";
import { Link, useSearchParams } from "react-router";
import { loadCsv, seasonLabel, useLoad, useMeta, type PlayerInfo, type RatingRow, type SkaterRow } from "../data";
import { ROOKIE_HELP, isRookie } from "../lib/rookie";
import { RookieTag } from "../components/RookieTag";
import { niceDate } from "../format";
import { ColourKey, ColumnGuide, type Term, ConfidencePicker } from "../components/Guide";
import { withTips } from "../components/HeadTip";
import { tipsFrom } from "../lib/glossary";
import { LoadError, Loading } from "../components/States";
import { SeasonPicker } from "../components/SeasonPicker";
import {
  DEFAULT_SORT, TOI_STEPS, VIEWS, defaultMinToi, filterSkaters, gamesWord, typicalToiPerGame, formatValue, mergeRatings, metric, metricsFor,
  ordinal, percentiles, posGroup, qualifies, sortSkaters, teamsOf, toCsv, verdictOf,
  type Metric, type Percentiles, type PosGroup, type Skater, type View,
} from "../lib/skaters";

const PAGE = 50;

/** The direction a column sorts in first: best first for metrics, A–Z for names, most games first for GP. */
const natural = (key: string): "asc" | "desc" => {
  const m = metric(key);
  if (m) return m.better === "lower" ? "asc" : "desc";
  return key === "gp" ? "desc" : "asc";
};
const CARD_PAGE = 20;

/** One metric value: coloured by the confidence rule (90% by default), with its percentile beside it when asked for. */
function Cell({ m, r, pct, showPct }: { m: Metric; r: Skater; pct: Percentiles; showPct: boolean }) {
  if (m.tooFew?.(r)) return <span className="even" title="Too few minutes this season to rate" style={{ fontSize: 11 }}>too few min</span>;
  const v = m.get(r);
  const vd = verdictOf(m, r);
  const carried = m.currentOnly && r.rating?.ev_source === "prior" && m.key.startsWith("ev_");
  const title = carried ? "Last season's estimate: no 5v5 minutes rated this season yet"
    : vd === "even" ? "Within the margin of uncertainty: can't be told apart from average yet" : undefined;
  const p = pct.get(r.player_id)?.[m.key];
  return (
    <span className="num">
      <span className={vd === "none" ? "" : vd} title={title}>{formatValue(m, v)}</span>
      {showPct && m.better && <span className="pctl" aria-label={p != null ? `${ordinal(p)} percentile` : "no percentile"}>{p ?? "–"}</span>}
    </span>
  );
}

function downloadCsv(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function Skaters() {
  const meta = useMeta();
  const [params, setParams] = useSearchParams();
  const phone = useMediaQuery("(max-width: 48em)", false, { getInitialValueInEffect: false });

  const seasons = meta.data ? Object.keys(meta.data.seasons) : [];
  const season = params.get("season") ?? String(meta.data?.current_season ?? "");
  const isCurrent = season === String(meta.data?.current_season);
  const viewParam = params.get("view") as View | null;
  const view: View = viewParam && VIEWS.some((v) => v.value === viewParam) && (isCurrent || viewParam !== "ratings") ? viewParam : "individual";
  // every view starts the same way: scoring, ice time, then pELO (current season only)
  const lead = ["g", "a", "pts", "toi_gp", ...(isCurrent ? ["pelo"] : [])];
  const metrics = [...lead.map((k) => metric(k)!), ...metricsFor(view, isCurrent).filter((m) => !lead.includes(m.key))];
  const pos = (params.get("pos") ?? "all") as "all" | PosGroup;
  const team = params.get("team");
  const q = params.get("q") ?? "";
  const autoMin = defaultMinToi(meta.data?.seasons[season]?.games ?? 0);
  const minToi = params.has("min") ? Number(params.get("min")) || 0 : autoMin;
  const sortKey = params.get("sort") && (metrics.some((m) => m.key === params.get("sort")) || ["name", "age", "team", "pos", "gp"].includes(params.get("sort")!))
    ? params.get("sort")! : DEFAULT_SORT[view];
  const dir = (params.get("dir") as "asc" | "desc" | null) ?? natural(sortKey);
  const page = Number(params.get("page") ?? 1);
  const showPct = params.get("pctl") === "1";
  const layout = params.get("layout") ?? (phone ? "cards" : "table");

  const rows = useLoad(`skaters-${season}-${isCurrent}`, async () => {
    const [sk, ratings] = await Promise.all([
      loadCsv<SkaterRow>(`skaters_${season}.csv`),
      isCurrent ? loadCsv<RatingRow>("ratings.csv") : Promise.resolve([] as RatingRow[]),
    ]);
    return mergeRatings(sk, ratings, meta.data?.seasons[season]?.league_avg?.xgf60_5v5);
  });

  const info = useLoad("player-info", () => loadCsv<PlayerInfo>("player_info.csv"));
  const rookies = useMemo(() => new Set((info.data ?? []).filter((p) => isRookie(p.birth_date, p.nhl_gp, season)).map((p) => p.player_id)), [info.data, season]);
  const rookieOnly = params.get("rookie") === "1";

  const set = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) (v == null || v === "" ? next.delete(k) : next.set(k, v));
    if (!("page" in patch)) next.delete("page");
    setParams(next, { replace: true });
  };

  const all = useMemo(() => {
    const born = new Map((info.data ?? []).map((p) => [p.player_id, p.birth_date]));
    const on = meta.data ? ageDate(season, meta.data.current_season, meta.data.as_of) : "";
    return (rows.data ?? []).map((r) => ({ ...r, age: ageOn(born.get(r.player_id), on) }));
  }, [rows.data, info.data, meta.data, season]);
  const pct = useMemo(() => percentiles(all, minToi), [all, minToi]);
  const perGame = useMemo(() => typicalToiPerGame(all, pos === "F" || pos === "D" ? pos : undefined), [all, pos]);
  const gamesAt = (m: number) => `${gamesWord(m, perGame)} for a regular${pos === "D" ? " defenceman" : pos === "F" ? " forward" : ""}`;
  const pool = useMemo(() => {
    const q = all.filter((r) => qualifies(r, minToi));
    return { F: q.filter((r) => posGroup(r.pos) === "F").length, D: q.filter((r) => posGroup(r.pos) === "D").length };
  }, [all, minToi]);
  const teams = useMemo(() => [...new Set(all.flatMap(teamsOf))].sort(), [all]);
  const filtered = useMemo(
    () => sortSkaters(filterSkaters(all, { pos, team, minToi, q }).filter((r) => !rookieOnly || rookies.has(r.player_id)), sortKey, dir),
    [all, pos, team, minToi, q, sortKey, dir, rookieOnly, rookies]);

  if (meta.error) return <LoadError message={meta.error} />;
  if (!meta.data) return <Loading />;

  const perPage = layout === "cards" ? CARD_PAGE : PAGE;
  const shown = filtered.slice((page - 1) * perPage, page * perPage);
  const viewInfo = VIEWS.find((v) => v.value === view)!;

  const columns: DataTableColumn<Skater>[] = [
    { accessor: "name", title: "Player", sortable: true, width: 140,
      render: (r) => <><Anchor component={Link} to={`/player/${r.player_id}`} size="sm" fw={500}>{r.name}</Anchor>{rookies.has(r.player_id) && <RookieTag />}</> },
    { accessor: "age", title: "Age", sortable: true, textAlign: "right" },
    { accessor: "team", title: "Team", sortable: true,
      render: (r) => <Anchor component={Link} to={`/teams/${r.team}`} size="sm" title={r.teams}>{r.teams}</Anchor> },
    { accessor: "pos", title: "Pos", sortable: true, render: (r) => posLabel(r.pos) },
    { accessor: "gp", title: "GP", sortable: true, textAlign: "right" },
  ];
  const metricColumn = (m: (typeof metrics)[number]): DataTableColumn<Skater> => ({
    accessor: m.key, title: m.label, sortable: true, textAlign: "right",
    render: (r) => <Cell m={m} r={r} pct={pct} showPct={showPct} />,
  });
  columns.push(...metrics.map(metricColumn));
  const sort: DataTableSortStatus<Skater> = { columnAccessor: sortKey, direction: dir };
  const onSort = (key: string, d: "asc" | "desc") => {
    if (key !== sortKey) d = natural(key);   // a new column starts best-first (A–Z for names)
    set({ sort: key === DEFAULT_SORT[view] ? null : key, dir: d === natural(key) ? null : d });
  };

  const csv = () => {
    const name = `skaters_${seasonLabel(season)}_${view}${team ? "_" + team : ""}${pos !== "all" ? "_" + pos : ""}.csv`;
    downloadCsv(name, toCsv(filtered, metrics, pct));
  };

  const groupWord = pos === "D" ? "defencemen" : pos === "F" ? "forwards" : "his position group (forwards or defencemen)";

  const guide: Term[] = [
        { term: "GP", def: "Games played." },
        ...metrics.map((m) => ({ term: m.label, def: m.def })),
        { term: "Percentile", def: `Turn on "Percentiles" to see where each value ranks among skaters of the same position group (forwards or defencemen) over the minimum ice time, 0 to 100, higher = better (for xGA/60, lower against counts as better). Raw percentiles say nothing about luck: a 95th-percentile G − ixG can still be grey.` },
        { term: "Minimum ice time", def: "All-situations minutes this season. It decides who is listed and who counts toward percentiles. The default is about 8 minutes per team game so far. Each option also shows roughly how many games that is for a regular player. Why minutes, not games: a 6-minute game and a 22-minute game aren't the same sample." },
        { term: "R tag, Rookies", def: ROOKIE_HELP },
        { term: "CSV", def: "Downloads every skater matching the filters (not just this page) with this view's columns at full precision, plus percentiles and, for coloured columns, whether the value is clearly better, clearly worse or within the margin." },
      ];
  return (
    <Stack gap="md">
      <div>
        <Title order={1}>Skaters</Title>
        <Text c="dimmed" size="sm" className="prose">
          Regular season, {seasonLabel(season)}{isCurrent && `, through ${niceDate(meta.data.last_game)}`}. xG is expected
          goals: what an average shooter would score from the same shots. Totals cover every team he played for.
        </Text>
      </div>

      <Group gap="sm" wrap="wrap">
        <SeasonPicker seasons={seasons} value={season}
          onChange={(s) => set({ season: s === String(meta.data!.current_season) ? null : s, min: null })} />
        <SegmentedControl value={pos} onChange={(v) => set({ pos: v === "all" ? null : v })}
          data={[{ value: "all", label: "All" }, { value: "F", label: "Forwards" }, { value: "D", label: "Defence" }]} />
        <Switch size="sm" label="Rookies" checked={rookieOnly} onChange={(e) => set({ rookie: e.currentTarget.checked ? "1" : null })} />
        <Select aria-label="Team" placeholder="All teams" w={130} clearable searchable value={team}
          data={teams} onChange={(v) => set({ team: v })} />
        <Select aria-label="Minimum ice time" w={190} allowDeselect={false} value={String(minToi)}
          data={TOI_STEPS.map((s) => ({ value: String(s), label: s === 0 ? "Any ice time" : `${s}+ min · ~${gamesWord(s, perGame).replace("about ", "")}` }))}
          onChange={(v) => set({ min: Number(v) === autoMin ? null : v })} />
        <TextInput placeholder="Player or team" aria-label="Search players or teams" leftSection={<IconSearch size={16} />}
          value={q} onChange={(e) => set({ q: e.currentTarget.value })} w={{ base: "100%", xs: 200 }} />
      </Group>

      <Group gap="sm" wrap="wrap" justify="space-between">
        <SegmentedControl value={view} onChange={(v) => set({ view: v === "individual" ? null : v, sort: null, dir: null })}
          data={VIEWS.filter((v) => isCurrent || v.value !== "ratings").map((v) => ({ value: v.value, label: v.label }))} />
        <Group gap="md" wrap="wrap">
          <ConfidencePicker />
          <Switch size="sm" label="Percentiles" checked={showPct} onChange={(e) => set({ pctl: e.currentTarget.checked ? "1" : null })} />
          <SegmentedControl size="xs" value={layout} onChange={(v) => set({ layout: v === (phone ? "cards" : "table") ? null : v })}
            data={[{ value: "table", label: "Table" }, { value: "cards", label: "Cards" }]} aria-label="Layout" />
          <Button size="xs" variant="default" leftSection={<IconDownload size={14} />} onClick={csv} disabled={!filtered.length}>
            CSV
          </Button>
        </Group>
      </Group>

      <Text size="sm" className="prose">
        <b>{viewInfo.label}.</b> {viewInfo.blurb}
        {view === "onice" && " Only games with an NHL shift chart count."}
        {" "}{filtered.length} skaters with {minToi ? `${minToi}+ minutes (${gamesAt(minToi)})` : "any ice time"}
        {minToi === autoMin && minToi > 0 && " (the default: about 8 minutes per team game so far)"}.
        {showPct && ` The small number after each value is his percentile among ${groupWord} with ${minToi ? `${minToi}+ minutes (${gamesWord(minToi, perGame)})` : "any ice time"} this season (${pool.F} forwards, ${pool.D} defencemen): 90 = better than 90% of them. Team and search filters don't change it.`}
      </Text>

      {rows.error ? <LoadError message={rows.error} /> : layout === "table" ? (
        <DataTable<Skater>
          withTableBorder borderRadius="sm" striped highlightOnHover pinFirstColumn
          verticalSpacing={6} fz="sm" minHeight={200}
          idAccessor="player_id" fetching={!rows.data}
          records={shown} columns={withTips(columns, tipsFrom(guide))}
          sortStatus={sort} onSortStatusChange={(s) => onSort(String(s.columnAccessor), s.direction)}
          totalRecords={filtered.length} recordsPerPage={PAGE} page={page}
          onPageChange={(p) => set({ page: p === 1 ? null : String(p) })}
          noRecordsText="No skaters match these filters" />
      ) : !rows.data ? <Loading /> : (
        <Stack gap="xs">
          <Group gap="xs" wrap="nowrap">
            <Text size="sm" c="dimmed">Sort by</Text>
            <Select aria-label="Sort by" size="xs" w={170} allowDeselect={false} value={sortKey}
              data={[{ value: "name", label: "Name" }, { value: "gp", label: "GP" }, ...metrics.map((m) => ({ value: m.key, label: m.label }))]}
              onChange={(v) => v && onSort(v, natural(v))} />
            <SegmentedControl size="xs" value={dir} onChange={(d) => onSort(sortKey, d as "asc" | "desc")}
              data={[{ value: "desc", label: "High–low" }, { value: "asc", label: "Low–high" }]} aria-label="Sort direction" />
          </Group>
          {!shown.length && <Text size="sm" c="dimmed">No skaters match these filters</Text>}
          {shown.map((r, i) => (
            <div key={r.player_id} className="panel skater-card">
              <Group justify="space-between" wrap="nowrap" gap="xs">
                <Text size="sm" fw={600} truncate>
                  <span className="num rank">{(page - 1) * perPage + i + 1}</span>
                  <Anchor component={Link} to={`/player/${r.player_id}`} fw={600} size="sm">{r.name}</Anchor>{rookies.has(r.player_id) && <RookieTag />}
                </Text>
                <Text size="xs" c="dimmed" className="num" style={{ flexShrink: 0 }}>
                  <Anchor component={Link} to={`/teams/${r.team}`} size="xs" c="dimmed">{r.teams}</Anchor> · {posLabel(r.pos)}{(r as { age?: number | null }).age != null ? ` · ${(r as { age?: number | null }).age}` : ""} · {r.gp} GP
                </Text>
              </Group>
              <SimpleGrid cols={{ base: 3, xs: 4 }} spacing={6} verticalSpacing={4} mt={4}>
                {metrics.map((m) => (
                  <div key={m.key} className={m.key === sortKey ? "card-stat sorted" : "card-stat"}>
                    <Text fz={11} c="dimmed" lh={1.2}>{m.label}</Text>
                    <Text size="sm" fw={500} lh={1.3}><Cell m={m} r={r} pct={pct} showPct={showPct} /></Text>
                  </div>
                ))}
              </SimpleGrid>
            </div>
          ))}
          {filtered.length > perPage && (
            <Pagination size="sm" total={Math.ceil(filtered.length / perPage)} value={page}
              onChange={(p) => set({ page: p === 1 ? null : String(p) })} />
          )}
        </Stack>
      )}

      <ColourKey raw={view !== "ratings"} />
      <ColumnGuide terms={guide} />
    </Stack>
  );
}
