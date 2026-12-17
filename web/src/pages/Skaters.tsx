import { natural, skaterColumns, viewMetrics } from "../components/SkaterColumns";
import { ageDate, ageOn } from "../lib/age";
import { Button, Group, Select, SegmentedControl, Stack, Switch, Text, TextInput, Title } from "@mantine/core";
import { IconDownload, IconSearch } from "@tabler/icons-react";
import { DataTable, type DataTableSortStatus } from "mantine-datatable";
import { useMemo } from "react";
import { useSearchParams } from "react-router";
import { loadCsv, seasonLabel, useLoad, useMeta, type PlayerInfo, type RatingRow, type SkaterRow } from "../data";
import { ROOKIE_HELP, isRookie } from "../lib/rookie";
import { niceDate } from "../format";
import { ColumnGuide, type Term } from "../components/Guide";
import { Answer, Glyph, KeyLine, PlayerRows } from "../components/Answer";
import { getLevel, z } from "../lib/confidence";
import { skaterPelo } from "../lib/pelo";
import { leaderMinimums } from "../lib/minimums";
import { withTips } from "../components/HeadTip";
import { tipsFrom } from "../lib/glossary";
import { LoadError, Loading } from "../components/States";
import { SeasonPicker } from "../components/SeasonPicker";
import { BestByTeam } from "../components/BestByTeam";
import {
  DEFAULT_SORT, TOI_STEPS, VIEWS, defaultMinToi, filterSkaters, gamesWord, typicalToiPerGame, mergeRatings,
  percentiles, posGroup, viewFrom, qualifies, sortSkaters, toCsv,
  type PosGroup, type Skater, type View,
} from "../lib/skaters";

const PAGE = 50;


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

  const seasons = meta.data ? Object.keys(meta.data.seasons) : [];
  const season = params.get("season") ?? String(meta.data?.current_season ?? "");
  const isCurrent = season === String(meta.data?.current_season);
  const asked = viewFrom(params.get("view"));
  const view: View = isCurrent || asked !== "impact" ? asked : "overview";
  const metrics = viewMetrics(view, isCurrent);
  const pos = (params.get("pos") ?? "all") as "all" | PosGroup;
  const team = params.get("team");
  const q = params.get("q") ?? "";
  const autoMin = defaultMinToi(meta.data?.seasons[season]?.games ?? 0);
  const minToi = params.has("min") ? Number(params.get("min")) || 0 : autoMin;
  const sortKey = params.get("sort") && (metrics.some((m) => m.key === params.get("sort")) || ["name", "age", "team", "pos", "gp", ...(isCurrent ? ["pelo"] : [])].includes(params.get("sort")!))
    ? params.get("sort")! : DEFAULT_SORT[view];
  const dir = (params.get("dir") as "asc" | "desc" | null) ?? natural(sortKey);
  const page = Number(params.get("page") ?? 1);
  const showPct = params.get("pctl") === "1";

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
  const teams = useMemo(() => [...new Set(all.map((r) => r.team))].filter(Boolean).sort(), [all]);
  const filtered = useMemo(
    () => sortSkaters(filterSkaters(all, { pos, team, minToi, q }).filter((r) => !rookieOnly || rookies.has(r.player_id)), sortKey, dir),
    [all, pos, team, minToi, q, sortKey, dir, rookieOnly, rookies]);

  if (meta.error) return <LoadError message={meta.error} />;
  if (!meta.data) return <Loading />;

  const minEv = leaderMinimums(meta.data.seasons[season]?.games ?? 0).ev;
  const shown = filtered.slice((page - 1) * PAGE, page * PAGE);
  const viewInfo = VIEWS.find((v) => v.value === view)!;

  const columns = skaterColumns({ metrics, pct, showPct, rookies, lead: isCurrent });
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
          Regular season, {seasonLabel(season)}{isCurrent && `, through ${niceDate(meta.data.last_game, false)}`}. Tap a skater for his page.
        </Text>
      </div>
      {isCurrent && rows.data && (() => {
        const rated = filtered.map((r) => ({ r, p: skaterPelo(r, r.rating) })).filter((o) => o.p)
          .map(({ r, p }) => ({ id: r.player_id, name: r.name, team: r.team, v: p!.pelo, m: p!.se == null ? Infinity : z() * p!.se }))
          .sort((a, b) => b.v - a.v);
        if (!rated.length) return null;
        const clear = rated.filter((r) => r.v - r.m > 0).length;
        const who = pos === "D" ? "defencemen" : pos === "F" ? "forwards" : "skaters";
        return (
          <Stack gap={6}>
            <Answer kicker={`pELO · ${team ?? "the league"} · ${minToi}+ min`}
              title={`${clear} of ${rated.length} ${who} clearly add to their team.`}
              sub={`${rated[0].name} leads at ${rated[0].v >= 0 ? "+" : "−"}${Math.abs(rated[0].v).toFixed(0)} ELO a game. The table below sorts every number.`} />
            <PlayerRows unit="pELO: ELO points he adds per game" rows={rated.slice(0, 5)} />
            <KeyLine items={[[<Glyph kind="range" />, `pELO, ${getLevel()}% range; centre line = average`]]} />
          </Stack>
        );
      })()}
      {isCurrent && rows.data && (
        <BestByTeam hint={`The top-rated ${pos === "D" ? "defenceman" : pos === "F" ? "forward" : "skater"} for every team, by pELO`} note={`Skaters with ${minEv}+ 5v5 minutes.`}
          rows={all.filter((r) => (pos === "all" || posGroup(r.pos) === pos) && (r.rating?.ev_toi ?? 0) >= minEv)
            .map((r) => ({ r, p: skaterPelo(r, r.rating) })).filter((o) => o.p)
            .map(({ r, p }) => ({ id: r.player_id, name: r.name, team: r.team, v: p!.pelo, m: p!.se == null ? Infinity : z() * p!.se }))} />
      )}
      <Title order={2}>All skaters</Title>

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
        <TextInput placeholder="Player" aria-label="Search players" leftSection={<IconSearch size={16} />}
          value={q} onChange={(e) => set({ q: e.currentTarget.value })} w={{ base: "100%", xs: 200 }} />
      </Group>

      <Group gap="sm" wrap="wrap" justify="space-between">
        <SegmentedControl value={view} onChange={(v) => set({ view: v === "overview" ? null : v, sort: null, dir: null })}
          data={VIEWS.filter((v) => isCurrent || v.value !== "impact").map((v) => ({ value: v.value, label: v.label }))} />
        <Group gap="md" wrap="wrap">
          <Switch size="sm" label="Percentiles" checked={showPct} onChange={(e) => set({ pctl: e.currentTarget.checked ? "1" : null })} />
          <Button size="xs" variant="default" leftSection={<IconDownload size={14} />} onClick={csv} disabled={!filtered.length}>
            CSV
          </Button>
        </Group>
      </Group>

      <Text size="sm" c="dimmed" className="prose">
        <b style={{ color: "var(--mantine-color-text)" }}>{viewInfo.label}:</b> {viewInfo.blurb}{view === "onice" && " Shift-chart games only."}
        {" "}{filtered.length} skaters, {minToi ? `${minToi}+ min (${gamesAt(minToi)})` : "any ice time"}.
        {showPct && ` Small number: percentile among ${groupWord} (${pool.F} F, ${pool.D} D), 90 = ahead of 90%.`}
      </Text>

      {rows.error ? <LoadError message={rows.error} /> : (
        <DataTable<Skater>
          withTableBorder borderRadius="sm" striped highlightOnHover pinFirstColumn
          verticalSpacing={6} fz="sm" minHeight={200}
          idAccessor="player_id" fetching={!rows.data}
          records={shown} columns={withTips(columns, tipsFrom(guide))}
          sortStatus={sort} onSortStatusChange={(s) => onSort(String(s.columnAccessor), s.direction)}
          totalRecords={filtered.length} recordsPerPage={PAGE} page={page}
          onPageChange={(p) => set({ page: p === 1 ? null : String(p) })}
          noRecordsText="No skaters match these filters" />
      )}

      <ColumnGuide terms={guide} />
    </Stack>
  );
}
