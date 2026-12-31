// The NHL Goalies page on PWHL data: same lead panel, filters, columns and guide. Talent leads where the NHL page has pELO.
import { Anchor, Group, Select, Stack, Switch, Text, TextInput, Title } from "@mantine/core";
import { IconSearch } from "@tabler/icons-react";
import { DataTable, type DataTableSortStatus } from "mantine-datatable";
import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import { Answer, Glyph, KeyLine, PlayerRows } from "../components/Answer";
import { BestByTeam } from "../components/BestByTeam";
import { ColumnGuide, type Term } from "../components/Guide";
import { withTips } from "../components/HeadTip";
import { RookieTag } from "../components/RookieTag";
import { VerdictBar } from "../components/VerdictBar";
import { fmt, niceDate, pct, Signed, z } from "../format";
import { getLevel } from "../lib/confidence";
import { tipsFrom } from "../lib/glossary";
import { MISSES_NOTE } from "../lib/pwhlRate";
import { call, season, type Pwhl } from "../lib/pwhl";
import { goalieRows, gsaxMargin, type PwhlGoalie } from "../lib/pwhlGoalies";
import { Note, Page } from "./Pwhl";

const UNIT = "Talent: goals saved per 100 expected, against average";

function Body({ d }: { d: Pwhl }) {
  const [params, setParams] = useSearchParams();
  const set = (next: Record<string, string | null>) => setParams((p) => {
    for (const [k, v] of Object.entries(next)) if (v) p.set(k, v); else p.delete(k);
    return p;
  }, { replace: true });
  const [picked, setSort] = useState<DataTableSortStatus<PwhlGoalie>>({ columnAccessor: "gsax", direction: "desc" });
  const years = [...new Set(d.goalies.flatMap((p) => Object.keys(p.net ?? {}).map(Number)))].sort((a, b) => b - a);
  const asked = params.get("season"), year = asked === "all" ? null : years.find((y) => String(y) === asked) ?? d.current_season;
  const isCurrent = year === d.current_season;
  const sort: DataTableSortStatus<PwhlGoalie> = !isCurrent && picked.columnAccessor === "talent" ? { columnAccessor: "gsax", direction: "desc" } : picked;
  const debut = year ?? d.current_season, canRookie = debut > Math.min(...years), rookieOnly = params.get("rookie") === "1" && canRookie;
  const team = params.get("team"), q = params.get("q") ?? "", minGp = Number(params.get("gp")) || 0, needle = q.trim().toLowerCase();
  const all = goalieRows(d, year), k = sort.columnAccessor as keyof PwhlGoalie, dir = sort.direction === "asc" ? 1 : -1;
  const rows = all.filter((r) => (!rookieOnly || r.first === debut) && (!team || r.team === team) && r.gp >= minGp && (!needle || `${r.name} ${r.former ?? ""}`.toLowerCase().includes(needle)))
    .sort((a, b) => { const x = a[k], y = b[k]; return x == null ? 1 : y == null ? -1 : (x < y ? -1 : x > y ? 1 : 0) * dir; });
  const rated = all.filter((r) => r.talent != null).map((r) => ({ id: r.id, name: r.name, team: r.team, gp: r.gp, v: r.talent!, m: z() * r.talent_se! })).sort((a, b) => b.v - a.v);
  const up = rated.filter((r) => r.v - r.m > 0), down = rated.filter((r) => r.v + r.m < 0).reverse();
  const minGoalie = Math.max(1, Math.round(Math.max(...d.teams.map((t) => t.seasons[d.current_season]?.gp ?? 0)) / 3));   // a third of team games, as on the NHL side
  const guide: Term[] = [
    { term: "R tag, Rookies", def: "First season in this data. Not offered for 2023-24, the league's first season." },
    { term: "Shots faced", def: "Shots on goal against her (empty-net shots left out)." },
    { term: "GA, xGA", def: "Goals allowed, and expected goals against: how many goals an average goalie that season would allow on the same shots." },
    { term: "GSAx", def: "Goals saved above expected = xGA − GA. Each season is scaled so the average goalie is 0. Blue or red only when bigger than luck alone usually produces (at the chosen confidence level, 90% by default)." },
    { term: "GSAx/100 xGA", def: "GSAx per 100 expected goals faced, so goalies with different workloads compare fairly." },
    { term: "Sv%, xSv%", def: "Save percentage, and what it would be if she had allowed exactly her expected goals on those shots." },
    ...(isCurrent ? [{ term: "Talent", def: `Our estimate of her true skill, in goals saved per 100 expected goals, using every season since 2023-24, playoffs included, and pulled toward average until there's enough evidence. Same method as the NHL page. ${MISSES_NOTE} Grey when its range still includes average.` }] : []),
  ];
  return (
    <>
      <div>
        <Title order={1}>Goalies</Title>
        <Text c="dimmed" size="sm" className="prose">Regular season, {year ? season(year) : "all seasons"}{isCurrent && `, through ${niceDate(d.through, false)}`}. Tap a goalie for her page.</Text>
      </div>
      <Note />
      {isCurrent && rated.length > 0 && (
        <>
          <Stack gap={6}>
            <Answer kicker={`Talent · ${getLevel()}% ranges`}
              title={!up.length && !down.length ? "No goalie can be told from average yet." : `${up.length || "No"} ${up.length === 1 ? "goalie is" : "goalies are"} clearly above average; ${down.length || "none"} clearly below.`}
              sub={`${up.length + down.length ? `The other ${rated.length - up.length - down.length} can't be told from average yet` : `All ${rated.length} ranges include average`}. Talent uses every season since 2023-24, so a hot month counts for little.`} />
            <PlayerRows pwhl digits={1} unit={UNIT} rows={up.length + down.length ? [...up, ...down] : rated.slice(0, 5)} />
            <KeyLine items={[[<Glyph kind="range" />, `talent, ${getLevel()}% range; centre line = average`]]} />
            <Text size="xs" c="dimmed" className="prose">{MISSES_NOTE}</Text>
          </Stack>
          <BestByTeam pwhl digits={1} unit={UNIT} what="talent" hint="The top-rated goalie for every team, by talent" note={`Goalies with ${minGoalie}+ games. Top-rated on her team doesn't mean good.`} rows={rated.filter((r) => r.gp >= minGoalie)} />
        </>
      )}
      <Title order={2}>All goalies</Title>
      <Group gap="sm" align="center">
        <Select aria-label="Season" w={130} allowDeselect={false} value={year == null ? "all" : String(year)}
          data={[...years.map((y) => ({ value: String(y), label: season(y) })), { value: "all", label: "All seasons" }]} onChange={(v) => set({ season: v === String(d.current_season) ? null : v, gp: null })} />
        <Switch size="sm" label="Rookies" checked={rookieOnly} disabled={!canRookie} onChange={(e) => set({ rookie: e.currentTarget.checked ? "1" : null })} />
        <Select aria-label="Team" placeholder="All teams" w={130} clearable searchable value={team} data={[...new Set(all.map((r) => r.team))].sort()} onChange={(v) => set({ team: v })} />
        <Select aria-label="Minimum games played" w={140} allowDeselect={false} value={String(minGp)}
          data={(isCurrent ? [0, 3, 5, 10, 15, 20] : [0, 5, 10, 20]).map((n) => ({ value: String(n), label: n ? `${n}+ games` : "Any games" }))} onChange={(v) => set({ gp: v === "0" ? null : v })} />
        <TextInput placeholder="Player" aria-label="Search goalies" leftSection={<IconSearch size={16} />} value={q} onChange={(e) => set({ q: e.currentTarget.value || null })} w={{ base: "100%", xs: 200 }} />
      </Group>
      <DataTable<PwhlGoalie>
        withTableBorder borderRadius="sm" striped highlightOnHover pinFirstColumn verticalSpacing={6} fz="sm" minHeight={200}
        records={rows} sortStatus={sort} onSortStatusChange={setSort} noRecordsText="No goalies match these filters"
        columns={withTips([
          { accessor: "name", title: "Goalie", sortable: true, width: 140,
            render: (r) => <><Anchor component={Link} to={`/pwhl/player/${r.id}`} size="sm" fw={500}>{r.name}</Anchor>{canRookie && r.first === debut && <RookieTag title="First season in the PWHL" />}</> },
          ...(isCurrent ? [{ accessor: "talent" as const, title: "Talent", sortable: true, textAlign: "right" as const,
            render: (r: PwhlGoalie) => <VerdictBar v={r.talent} margin={r.talent_se == null ? null : z() * r.talent_se} span={10} cls={r.talent == null ? "even" : call(r.talent, r.talent_se!)}
              text={r.talent == null ? "–" : <Signed v={r.talent} digits={1} margin={z() * r.talent_se!} />} label={`talent ${r.talent?.toFixed(1) ?? "not rated"} against an average goalie`} /> }] : []),
          { accessor: "age", title: "Age", sortable: true, textAlign: "right" },
          { accessor: "team", title: "Team", sortable: true, render: (r) => <Anchor component={Link} to={`/pwhl/teams/${r.team}`} size="sm" title={r.teams}>{r.team}</Anchor> },
          { accessor: "gp", title: "GP", sortable: true, textAlign: "right" },
          { accessor: "ga", title: "GA", sortable: true, textAlign: "right" },
          { accessor: "sv_pct", title: "Sv%", sortable: true, textAlign: "right", render: (r) => <span className="num">{pct(r.sv_pct)}</span> },
          { accessor: "gsax", title: "GSAx", sortable: true, textAlign: "right", render: (r) => <Signed v={r.gsax} digits={1} margin={gsaxMargin(r)} /> },
          { accessor: "xga", title: "xGA", sortable: true, textAlign: "right", render: (r) => <span className="num">{fmt(r.xga, 1)}</span> },
          { accessor: "xsv_pct", title: "xSv%", sortable: true, textAlign: "right", render: (r) => <span className="num">{pct(r.xsv_pct)}</span> },
          { accessor: "faced", title: "Shots faced", sortable: true, textAlign: "right" },
          { accessor: "gsax_per100", title: "GSAx/100 xGA", sortable: true, textAlign: "right", render: (r) => <Signed v={r.gsax_per100} digits={1} margin={r.xga > 0 ? (z() * 100) / Math.sqrt(r.xga) : Infinity} /> },
        ], tipsFrom(guide))}
      />
      <ColumnGuide terms={guide} />
    </>
  );
}
export const PwhlGoalies = () => <Page>{(d) => <Body d={d} />}</Page>;
