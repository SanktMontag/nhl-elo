// The NHL Skaters page on PWHL data: same lead panel, filters, views, table and column guide.
import { Button, Group, Select, SegmentedControl, Stack, Switch, Text, TextInput, Title } from "@mantine/core";
import { IconDownload, IconSearch } from "@tabler/icons-react";
import { DataTable } from "mantine-datatable";
import { useSearchParams } from "react-router";
import { Answer, Glyph, KeyLine, PlayerRows } from "../components/Answer";
import { BestByTeam } from "../components/BestByTeam";
import { ColumnGuide, type Term } from "../components/Guide";
import { withTips } from "../components/HeadTip";
import { natural, skaterColumns } from "../components/SkaterColumns";
import { niceDate } from "../format";
import { getLevel } from "../lib/confidence";
import { tipsFrom } from "../lib/glossary";
import { season, type Pwhl } from "../lib/pwhl";
import { creation, minToiFor, PWHL_METRICS, PWHL_VIEWS, pwhlMetric, skaterRows, type PwhlSkater } from "../lib/pwhlSkaters";
import { gamesWord, percentiles, posGroup, qualifies, sortSkaters, toCsv, TOI_STEPS, typicalToiPerGame, type PosGroup, type Skater } from "../lib/skaters";
import { downloadCsv, Note, Page } from "./Pwhl";

const PAGE = 50;
const first = (key: string) => { const m = pwhlMetric(key); return m ? (m.better === "lower" ? "asc" : "desc") : natural(key); };   // best first; A–Z for names

function Body({ d }: { d: Pwhl }) {
  const [params, setParams] = useSearchParams();
  const set = (next: Record<string, string | null>) => setParams((p) => {
    for (const [k, v] of Object.entries(next)) if (v) p.set(k, v); else p.delete(k);
    if (!("page" in next)) p.delete("page");
    return p;
  }, { replace: true });
  const years = [...new Set(d.skaters.flatMap((p) => Object.keys(p.reg ?? {}).map(Number)))].sort((a, b) => b - a);
  const asked = params.get("season");
  const year = asked === "all" ? null : years.find((y) => String(y) === asked) ?? d.current_season;
  const isCurrent = year === d.current_season;
  const view = PWHL_VIEWS.find((v) => v.value === params.get("view")) ?? PWHL_VIEWS[0];
  const metrics = view.keys.map((k) => pwhlMetric(k)!);
  const pos = (params.get("pos") ?? "all") as "all" | PosGroup, team = params.get("team"), q = params.get("q") ?? "";
  const autoMin = minToiFor(d, year), minToi = params.has("min") ? Number(params.get("min")) || 0 : autoMin;
  // a rookie is in her first season here; the league's first season would make everyone one
  const debut = year ?? d.current_season, canRookie = debut > Math.min(...years);
  const rookies = new Set(canRookie ? d.skaters.filter((p) => p.first === debut).map((p) => p.id) : []);
  const rookieOnly = params.get("rookie") === "1" && canRookie;
  const showPct = params.get("pctl") === "1";
  const defaultSort = { overview: "pts", shooting: "ixg", onice: "xgf_pct" }[view.value];
  const sortKey = params.get("sort") && (metrics.some((m) => m.key === params.get("sort")) || ["name", "age", "team", "pos", "gp"].includes(params.get("sort")!)) ? params.get("sort")! : defaultSort;
  const dir = (params.get("dir") as "asc" | "desc" | null) ?? first(sortKey), page = Number(params.get("page") ?? 1);

  const all = skaterRows(d, year);
  const pct = percentiles(all, minToi, PWHL_METRICS);
  const former = new Map(d.skaters.map((p) => [p.id, p.former ?? ""]));
  const needle = q.trim().toLowerCase();
  const rows = sortSkaters(all.filter((r) => qualifies(r, minToi) && (pos === "all" || posGroup(r.pos) === pos) && (!team || r.team === team)
    && (!rookieOnly || rookies.has(r.player_id)) && (!needle || `${r.name} ${former.get(r.player_id)}`.toLowerCase().includes(needle))), sortKey, dir);
  const perGame = typicalToiPerGame(all, pos === "all" ? undefined : pos);
  const pool = { F: all.filter((r) => qualifies(r, minToi) && posGroup(r.pos) === "F").length, D: all.filter((r) => qualifies(r, minToi) && posGroup(r.pos) === "D").length };
  const who = pos === "D" ? "defenders" : pos === "F" ? "forwards" : "skaters";
  const lead = isCurrent ? creation(d) : new Map();
  const rated = (list: Skater[]) => list.flatMap((r) => { const c = lead.get(r.player_id); return c ? [{ id: r.player_id, name: r.name, team: r.team, v: c.v - c.avg, m: c.m }] : []; })
    .sort((a, b) => b.v - a.v);
  const top = rated(rows), clear = top.filter((r) => r.v - r.m > 0).length;
  const UNIT = "ixG per 60 above an average forward or defender";

  const guide: Term[] = [
    { term: "GP", def: "Games played." },
    ...metrics.map((m) => ({ term: m.label, def: m.def })),
    { term: "Percentile", def: `Turn on "Percentiles" to see where each value ranks among skaters of the same position group (forwards or defenders) over the minimum ice time, 0 to 100, higher = better. Raw percentiles say nothing about luck.` },
    { term: "Minimum ice time", def: "All-situations minutes in the chosen season. It decides who is listed and who counts toward percentiles. The default is about 8 minutes per team game so far, as on the NHL side." },
    { term: "R tag, Rookies", def: "First season in this data. Not offered for 2023-24, the league's first season." },
    { term: "CSV", def: "Downloads every skater matching the filters with this view's columns at full precision, plus percentiles and verdicts." },
  ];
  return (
    <>
      <div>
        <Title order={1}>Skaters</Title>
        <Text c="dimmed" size="sm" className="prose">Regular season, {year ? season(year) : "all seasons"}{isCurrent && `, through ${niceDate(d.through, false)}`}. Tap a skater for her page.</Text>
      </div>
      <Note />
      {top.length > 0 && (
        <Stack gap={6}>
          <Answer kicker={`Chance creation · ${team ?? "the league"} · ${minToi}+ min`}
            title={`${clear} of ${top.length} ${who} clearly ${clear === 1 ? "creates" : "create"} more than average.`}
            sub={`${top[0].name} leads at ${lead.get(top[0].id)!.v.toFixed(2)} ixG/60. The table below sorts every number.`} />
          <PlayerRows pwhl digits={2} unit={UNIT} rows={top.slice(0, 5)} />
          <KeyLine items={[[<Glyph kind="range" />, `ixG/60, ${getLevel()}% range; centre line = average for her position`]]} />
        </Stack>
      )}
      {isCurrent && (
        <BestByTeam pwhl digits={2} unit={UNIT} what="ixG/60" hint={`The ${pos === "D" ? "defender" : pos === "F" ? "forward" : "skater"} furthest above average for every team, by ixG/60`} note={`Skaters with ${minToi}+ minutes.`}
          rows={rated(all.filter((r) => qualifies(r, minToi) && (pos === "all" || posGroup(r.pos) === pos)))} />
      )}
      <Title order={2}>All skaters</Title>
      <Group gap="sm" wrap="wrap">
        <Select aria-label="Season" w={130} allowDeselect={false} value={year == null ? "all" : String(year)}
          data={[...years.map((y) => ({ value: String(y), label: season(y) })), { value: "all", label: "All seasons" }]}
          onChange={(v) => set({ season: v === String(d.current_season) ? null : v, min: null })} />
        <SegmentedControl value={pos} onChange={(v) => set({ pos: v === "all" ? null : v })}
          data={[{ value: "all", label: "All" }, { value: "F", label: "Forwards" }, { value: "D", label: "Defence" }]} />
        <Switch size="sm" label="Rookies" checked={rookieOnly} disabled={!canRookie} onChange={(e) => set({ rookie: e.currentTarget.checked ? "1" : null })} />
        <Select aria-label="Team" placeholder="All teams" w={130} clearable searchable value={team} data={[...new Set(all.map((r) => r.team))].sort()} onChange={(v) => set({ team: v })} />
        <Select aria-label="Minimum ice time" w={190} allowDeselect={false} value={String(minToi)}
          data={TOI_STEPS.map((s) => ({ value: String(s), label: s === 0 ? "Any ice time" : `${s}+ min · ~${gamesWord(s, perGame).replace("about ", "")}` }))}
          onChange={(v) => set({ min: Number(v) === autoMin ? null : v })} />
        <TextInput placeholder="Player" aria-label="Search players" leftSection={<IconSearch size={16} />} value={q} onChange={(e) => set({ q: e.currentTarget.value || null })} w={{ base: "100%", xs: 200 }} />
      </Group>
      <Group gap="sm" wrap="wrap" justify="space-between">
        <SegmentedControl value={view.value} onChange={(v) => set({ view: v === "overview" ? null : v, sort: null, dir: null })} data={PWHL_VIEWS.map(({ value, label }) => ({ value, label }))} />
        <Group gap="md" wrap="wrap">
          <Switch size="sm" label="Percentiles" checked={showPct} onChange={(e) => set({ pctl: e.currentTarget.checked ? "1" : null })} />
          <Button size="xs" variant="default" leftSection={<IconDownload size={14} />} disabled={!rows.length}
            onClick={() => downloadCsv(`pwhl_skaters_${year ? season(year) : "all"}_${view.value}.csv`, toCsv(rows, metrics, pct))}>CSV</Button>
        </Group>
      </Group>
      <Text size="sm" c="dimmed" className="prose">
        <b style={{ color: "var(--mantine-color-text)" }}>{view.label}:</b> {view.blurb} {rows.length} skaters, {minToi ? `${minToi}+ min` : "any ice time"}.
        {showPct && ` Small number: percentile among her position group (${pool.F} F, ${pool.D} D), 90 = ahead of 90%.`}
      </Text>
      <DataTable<PwhlSkater>
        withTableBorder borderRadius="sm" striped highlightOnHover pinFirstColumn verticalSpacing={6} fz="sm" minHeight={200}
        idAccessor="player_id" records={rows.slice((page - 1) * PAGE, page * PAGE) as PwhlSkater[]}
        columns={withTips(skaterColumns({ metrics, pct, showPct, rookies, pwhl: true }), tipsFrom(guide)) as never}
        sortStatus={{ columnAccessor: sortKey, direction: dir }}
        onSortStatusChange={(s) => { const key = String(s.columnAccessor), to = key === sortKey ? s.direction : first(key); set({ sort: key === defaultSort ? null : key, dir: to === first(key) ? null : to }); }}
        totalRecords={rows.length} recordsPerPage={PAGE} page={page} onPageChange={(p) => set({ page: p === 1 ? null : String(p) })}
        noRecordsText="No skaters match these filters" />
      <ColumnGuide terms={guide} />
    </>
  );
}
export const PwhlSkaters = () => <Page>{(d) => <Body d={d} />}</Page>;
