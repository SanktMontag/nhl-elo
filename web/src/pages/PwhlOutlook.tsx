// The NHL Season outlook on PWHL data: the race, a full table, odds over time and final points. The simulations stop at the playoffs,
// so there are no rounds or Cup odds.
import { Button, Select, Stack, Text, Title } from "@mantine/core";
import { DataTable, type DataTableColumn } from "mantine-datatable";
import { useState } from "react";
import { useSearchParams } from "react-router";
import { Answer } from "../components/Answer";
import { ColumnGuide, type Term } from "../components/Guide";
import { withTips } from "../components/HeadTip";
import { TeamChip } from "../components/TeamStripe";
import { niceDate } from "../format";
import { tipsFrom } from "../lib/glossary";
import { season, type Pwhl } from "../lib/pwhl";
import { FinalPoints, odds, OddsOverTime, shade, WEEK_BIG, WeekMark, type Sim, type SimHist } from "./Outlook";
import { Note, Page } from "./Pwhl";
import { Race } from "./PwhlHome";

/** The NHL simulation's row shape. */
function simRows(d: Pwhl) {
  const hist = (d.odds_history ?? []).flatMap((h) => Object.entries(h.odds).map(([c, p]) => ({ Abbrev: c, Date: h.date, Playoffs: p }) as SimHist));
  const cutoff = new Date(Date.parse(d.through) - 7 * 864e5).toISOString().slice(0, 10);
  // entries count games through a night, which can be earlier than the day they were made
  const then = [...(d.odds_history ?? [])].reverse().find((h) => h.through <= cutoff);
  const sim = d.odds!.rows.map((r, i) => {
    const was = then?.odds[r.code];
    return { Abbrev: r.code, Team: d.teams.find((t) => t.code === r.code)?.name ?? r.code, Conference: r.conference, Division: "", franchise: i, GP: r.gp, PTS: r.points, "Proj PTS": r.mean, "PTS p10": r.low, "PTS p90": r.high,
      Playoffs: r.playoffs, Week: was == null ? null : Math.round(r.playoffs * 100) - Math.round(was * 100) } as unknown as Sim & { GP: number };
  });
  const pts = d.odds!.rows.flatMap((r, i) => (r.dist ?? []).map(([PTS, share]) => ({ franchise: i, PTS, share })));
  return { sim, hist, pts, from: then?.through ?? null };
}

function Body({ d }: { d: Pwhl }) {
  const [params, setParams] = useSearchParams();
  const [table, setTable] = useState(params.has("sort"));
  const { sim, hist, pts, from } = simRows(d), o = d.odds!;
  const group = params.get("group") ?? "PWHL", key = (params.get("sort") ?? "Playoffs") as keyof Sim, dir = params.get("dir") === "asc" ? 1 : -1;
  const set = (patch: Record<string, string | null>) => setParams((p) => { for (const [k, v] of Object.entries(patch)) if (v == null) p.delete(k); else p.set(k, v); return p; }, { replace: true });
  const shown = sim.filter((r) => group === "PWHL" || r.Conference === group)
    .sort((a, b) => { const x = a[key], y = b[key]; return x == null ? 1 : y == null ? -1 : (x < y ? -1 : x > y ? 1 : 0) * dir; });
  const top = [...o.rows].sort((a, b) => b.playoffs - a.playoffs), near = o.rows.filter((r) => Math.abs(r.playoffs - 2 / 3) < 0.1).length;
  const guide: Term[] = [
    { term: "GP, Now", def: "Games played and standings points now: 3 for a regulation win, 2 in overtime or a shootout, 1 for losing there." },
    { term: "80% range, Proj.", def: "The range of final points 8 in 10 simulations ended in, and the average across them." },
    { term: "Playoffs", def: "Finishes in the top four of six in its conference. Every team would be at 67% with nothing to go on." },
    { term: "Week", def: `Change in playoff chance, in percentage points, since ${from ? niceDate(from) : "a week ago"}. Moves of ${WEEK_BIG} or more are filled in; a dash is no change.` },
    { term: "Shading", def: "Darker means more likely." },
  ];
  const columns: DataTableColumn<Sim>[] = [
    { accessor: "Team", title: "Team", sortable: true, render: (r) => <span style={{ whiteSpace: "nowrap" }}><TeamChip to code={r.Abbrev} /> <Text span size="sm" visibleFrom="sm">{r.Team}</Text></span> },
    { accessor: "GP", title: "GP", sortable: true, textAlign: "right" },
    { accessor: "PTS", title: "Now", sortable: true, textAlign: "right" },
    { accessor: "PTS p10", title: "80% range", textAlign: "right", render: (r) => <span className="num" style={{ whiteSpace: "nowrap" }}>{r["PTS p10"]}–{r["PTS p90"]}</span> },
    { accessor: "Proj PTS", title: "Proj.", sortable: true, textAlign: "right", render: (r) => <span className="num" style={{ fontWeight: 700 }}>{Math.round(r["Proj PTS"])}</span> },
    { accessor: "Playoffs", title: "Playoffs", sortable: true, textAlign: "center", cellsStyle: (r) => shade(r.Playoffs), render: (r) => <span className="num">{odds(r.Playoffs)}</span> },
    ...(from ? [{ accessor: "Week", title: "Week", sortable: true, textAlign: "right" as const, render: (r: Sim) => <WeekMark v={r.Week ?? null} /> }] : []),
  ];
  return (
    <Stack gap="lg">
      <div className="prose">
        <Title order={1}>Season outlook, {season(d.current_season)}</Title>
        <Text c="dimmed" size="sm">{o.sims.toLocaleString("en-US")} simulated seasons from {niceDate(d.through, false)} ({d.schedule.length} games left), played out from the teams' ELO ratings and home ice. They stop at the playoffs.</Text>
      </div>
      <Note />
      <Answer kicker="Playoff odds" title={`${near} of ${o.rows.length} teams are within 10 points of 67%: too early to tell.`}
        sub={`Every team would be at 67% with nothing to go on. Highest: ${top[0].code} ${odds(top[0].playoffs)}; lowest: ${top[top.length - 1].code} ${odds(top[top.length - 1].playoffs)}. Ratings come mostly from past seasons and don't count who moved. On past seasons the odds only became useful around halfway.`} />
      <Race d={d} more={false} />
      <Stack gap={6}>
        <Select aria-label="Show" w={200} allowDeselect={false} value={group} data={["PWHL", ...[...new Set(sim.map((r) => r.Conference))].sort()]} onChange={(v) => set({ group: v === "PWHL" ? null : v })} />
        {!table ? <Button variant="default" size="xs" style={{ alignSelf: "flex-start" }} onClick={() => setTable(true)}>Every team: full table</Button> : (
          <>
            <DataTable<Sim> withTableBorder borderRadius="sm" striped highlightOnHover pinFirstColumn verticalSpacing={6} horizontalSpacing={6} fz="sm" idAccessor="Abbrev" records={shown}
              columns={withTips(columns, tipsFrom(guide))} sortStatus={{ columnAccessor: String(key), direction: dir === 1 ? "asc" : "desc" }}
              onSortStatusChange={(s) => set({ sort: s.columnAccessor === "Playoffs" ? null : String(s.columnAccessor), dir: s.direction === "desc" ? null : s.direction })} />
            <ColumnGuide terms={guide} />
          </>
        )}
      </Stack>
      <OddsOverTime hist={hist} sim={shown} only="Playoffs" />
      {pts.length > 0 && <FinalPoints sim={sim} pts={pts} cut={o.cut} best="Playoffs" />}
    </Stack>
  );
}
export const PwhlOutlook = () => <Page>{(d) => (d.odds ? <Body d={d} /> : <><Title order={1}>Season outlook</Title><Text c="dimmed" size="sm">Playoff chances need the schedule for the rest of the season.</Text><Note /></>)}</Page>;
