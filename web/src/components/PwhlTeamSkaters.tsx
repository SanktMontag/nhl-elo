// The NHL team page's skater section on PWHL data: who is clearly above or below average for her position, then the full table.
import { Button, Group, SegmentedControl, Stack, Switch, Text } from "@mantine/core";
import { DataTable, type DataTableSortStatus } from "mantine-datatable";
import { useState } from "react";
import { getLevel } from "../lib/confidence";
import { tipsFrom } from "../lib/glossary";
import { season, type Pwhl } from "../lib/pwhl";
import { creation, minToiFor, PWHL_METRICS, PWHL_VIEWS, pwhlMetric, pwhlMetricFor, skaterRows, type PwhlView } from "../lib/pwhlSkaters";
import { percentiles, posGroup, sortSkaters, type Skater } from "../lib/skaters";
import { Answer, Glyph, KeyLine, PlayerRows } from "./Answer";
import { ColourKey, ColumnGuide, type Term } from "./Guide";
import { withTips } from "./HeadTip";
import { natural, skaterColumns } from "./SkaterColumns";

/** The team's skaters over the minimum ice time: ixG/60 minus the average for her position, best first. */
export function teamCreation(d: Pwhl, code: string) {
  const made = creation(d), min = minToiFor(d, d.current_season);
  return skaterRows(d, d.current_season).filter((r) => r.team === code && r.toi >= min)
    .flatMap((r) => { const c = made.get(r.player_id); return c ? [{ id: r.player_id, name: r.name, team: code, v: c.v - c.avg, m: c.m, note: c.group }] : []; })
    .sort((a, b) => b.v - a.v);
}

export function PwhlTeamSkaters({ d, code }: { d: Pwhl; code: string }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState("all");
  const [view, setView] = useState<PwhlView>("overview");
  const [showPct, setShowPct] = useState(false);
  const [sort, setSort] = useState<DataTableSortStatus<Skater>>({ columnAccessor: "toi_gp", direction: "desc" });
  const rated = teamCreation(d, code), min = minToiFor(d, d.current_season);
  const up = rated.filter((x) => x.v - x.m > 0), down = rated.filter((x) => x.v + x.m < 0), grey = rated.length - up.length - down.length;

  const info = PWHL_VIEWS.find((v) => v.value === view)!, ranged = pwhlMetricFor(d);
  const metrics = info.keys.map((k) => ranged(k)!);
  const key = String(sort.columnAccessor);
  const sortKey = ["name", "age", "pos", "gp"].includes(key) || metrics.some((m) => m.key === key) ? key : { overview: "toi_gp", shooting: "ixg", onice: "xgf_pct" }[view];
  const all = skaterRows(d, d.current_season);
  const rows = sortSkaters(all.filter((r) => r.team === code && (pos === "all" || posGroup(r.pos) === pos)), sortKey, sort.direction);
  const pct = percentiles(all, min, PWHL_METRICS);
  const guide: Term[] = [{ term: "GP", def: "Games played." }, ...metrics.map((m) => ({ term: m.label, def: m.def })),
    { term: "Percentile", def: `Where each value ranks among PWHL skaters of the same position group with ${min}+ minutes, 0 to 100, higher = better. Raw percentiles say nothing about luck.` }];
  return (
    <>
      {rated.length > 0 && (
        <Stack gap={6}>
          <Answer small title={`${up.length} ${up.length === 1 ? "skater clearly creates" : "skaters clearly create"} more than average; ${down.length} clearly ${down.length === 1 ? "creates" : "create"} less.`}
            sub={`${grey} more ${grey === 1 ? "is" : "are"} too close to average to call. Forwards are compared with forwards, defenders with defenders. Bands are ${getLevel()}% ranges; skaters with ${min}+ minutes.`} />
          <PlayerRows pwhl noTeam digits={2} unit="ixG per 60 above an average forward or defender" groups={[
            ...(up.length ? [{ label: "Clearly more", rows: up }] : []),
            ...(down.length ? [{ label: "Clearly less", rows: down }] : []),
            ...(!up.length && !down.length ? [{ label: "Highest, all within range of average", rows: rated.slice(0, 5) }] : []),
          ]} />
          <KeyLine items={[[<Glyph kind="range" />, `ixG/60, ${getLevel()}% range; centre line = average for her position`]]} />
        </Stack>
      )}
      <Button variant="default" size="xs" onClick={() => setOpen((v) => !v)} style={{ alignSelf: "flex-start" }}>
        {open ? "Hide the full table" : "Show every skater: the full table"}
      </Button>
      {open && (<>
        <Text size="xs" c="dimmed" className="prose">Regular season, {season(d.current_season)}, including time with other teams.</Text>
        <Group gap="sm" wrap="wrap">
          <SegmentedControl value={pos} onChange={setPos} data={[{ value: "all", label: "All" }, { value: "F", label: "Forwards" }, { value: "D", label: "Defence" }]} />
          <SegmentedControl value={view} onChange={(v) => setView(v as PwhlView)} data={PWHL_VIEWS.map(({ value, label }) => ({ value, label }))} />
        </Group>
        <Switch size="sm" label="Percentiles" checked={showPct} onChange={(e) => setShowPct(e.currentTarget.checked)} />
        <Text size="sm" className="prose"><b>{info.label}.</b> {info.blurb}</Text>
        <DataTable<Skater>
          withTableBorder borderRadius="sm" striped highlightOnHover pinFirstColumn verticalSpacing={6} fz="sm"
          idAccessor="player_id" records={rows} sortStatus={{ columnAccessor: sortKey, direction: sort.direction }}
          onSortStatusChange={(x) => { const k = String(x.columnAccessor); setSort(k === sortKey ? x : { ...x, direction: pwhlMetric(k) ? (pwhlMetric(k)!.better === "lower" ? "asc" : "desc") : natural(k) }); }}
          noRecordsText="No skaters match these filters"
          columns={withTips(skaterColumns({ metrics, pct, showPct, withTeam: false, pwhl: true }), tipsFrom(guide))} />
        <ColourKey picker={false} />
        <ColumnGuide terms={guide} />
      </>)}
    </>
  );
}
