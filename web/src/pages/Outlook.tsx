import { useZoomPan } from "../lib/useZoomPan";
import { ZoomBar } from "../components/ZoomControls";
import { Button, Group, MultiSelect, SegmentedControl, Select, Stack, Text, Title } from "@mantine/core";
import { useElementSize } from "@mantine/hooks";
import { DataTable, type DataTableColumn, type DataTableSortStatus } from "mantine-datatable";
import { useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { TeamCell } from "../components/TeamStripe";
import { loadCsv, loadJson, seasonLabel, useLoad, useMeta } from "../data";
import { niceDate } from "../format";
import { ColumnGuide, type Term } from "../components/Guide";
import { withTips } from "../components/HeadTip";
import { tipsFrom } from "../lib/glossary";
import { LoadError, Loading } from "../components/States";
import { Answer, Glyph, KeyLine, OddsRows, PathRows } from "../components/Answer";
import { Race } from "../components/Race";
import type { SimSnapshot } from "../lib/overview";
import type { SimTeam } from "../lib/teams";

export type Sim = SimTeam & { Week?: number | null; franchise: number; Conference: string; Division: string; "Div 2nd"?: number; "Div 3rd"?: number; WC1?: number; WC2?: number };
export interface SimHist { Abbrev: string; Team: string; Date: string; Playoffs: number; "Div Title": number; "Conf Final": number; "Stanley Cup": number; "Proj PTS": number; ELO: number }
interface SimPts { franchise: number; PTS: number; share: number }
interface SimMeta { through: string; sims: number; remaining_games: number; playoff_cut?: Record<string, number> }

export const odds = (p: number | null | undefined) => (p == null ? "–" : p >= 0.995 ? ">99%" : p > 0 && p < 0.005 ? "<1%" : `${Math.round(p * 100)}%`);
/** Categorical slots for team lines (validated for colour-blind separation on both surfaces; blue and red are left
 *  out because they mean better / worse elsewhere on the site). Six at most. */
const SLOTS = ["var(--series-1)", "var(--series-2)", "var(--series-3)", "var(--series-4)", "var(--series-5)", "var(--series-6)"];
const MAX_TEAMS = SLOTS.length;

/** Shade a probability cell in ink, darker = more likely (chances aren't better or worse, so no blue or red). */
export const shade = (p: number | null | undefined) => (p == null ? {} : {
  background: `color-mix(in srgb, var(--mantine-color-text) ${Math.round(p * 80)}%, transparent)`,
  color: p > 0.7 ? "var(--mantine-color-body)" : undefined,
});
export const WEEK_BIG = 5;   // percentage points

/** Change in playoff odds over the week; big moves are filled in. */
export function WeekMark({ v }: { v: number | null }) {
  if (v == null) return null;
  if (v === 0) return <Text span size="sm" c="dimmed" aria-label="no change">–</Text>;
  const big = Math.abs(v) >= WEEK_BIG;
  return (
    <span className="num" aria-label={`${v > 0 ? "up" : "down"} ${Math.abs(v)} percentage points`} style={big
      ? { background: "var(--mantine-color-text)", color: "var(--mantine-color-body)", borderRadius: 4, padding: "1px 6px", fontWeight: 600, whiteSpace: "nowrap" }
      : { color: "var(--mantine-color-dimmed)", whiteSpace: "nowrap" }}>
      {v > 0 ? "▲" : "▼"} {Math.abs(v)}
    </span>
  );
}

export default function Outlook() {
  const meta = useMeta();
  const [params, setParams] = useSearchParams();
  const data = useLoad("outlook", async () => {
    const [sim, sm] = await Promise.all([loadCsv<Sim>("elo_simulation.csv"), loadJson<SimMeta>("elo_simulation_meta.json")]);
    const [hist, pts] = await Promise.all([
      loadCsv<SimHist>("elo_simulation_history.csv").catch(() => [] as SimHist[]),
      loadCsv<SimPts>("elo_simulation_points.csv").catch(() => [] as SimPts[]),
    ]);
    return { sim, sm, hist, pts };
  });
  const group = params.get("group") ?? "NHL";
  const [table, setTable] = useState(params.has("sort") || params.has("view"));
  const mode = params.get("view") === "path" ? "path" : "rounds";
  const sort: DataTableSortStatus<Sim> = { columnAccessor: params.get("sort") ?? "Stanley Cup", direction: params.get("dir") === "asc" ? "asc" : "desc" };
  const set = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) (v == null ? next.delete(k) : next.set(k, v));
    setParams(next, { replace: true });
  };

  // change in playoff odds against the latest run at least a week before this one (none early in a season)
  const { sim, weekFrom } = useMemo(() => {
    const rows = data.data?.sim ?? [], hist = data.data?.hist ?? [];
    const through = data.data?.sm.through;
    const cutoff = through ? new Date(Date.parse(through) - 7 * 864e5).toISOString().slice(0, 10) : "";
    const from = hist.reduce((d, h) => (h.Date <= cutoff && h.Date > d ? h.Date : d), "");
    const then = new Map(hist.filter((h) => h.Date === from).map((h) => [h.Abbrev, h.Playoffs]));
    return { weekFrom: from, sim: rows.map((r) => {
      const was = then.get(r.Abbrev);
      return { ...r, Week: was == null ? null : Math.round(r.Playoffs * 100) - Math.round(was * 100) };
    }) };
  }, [data.data]);
  const groups = useMemo(() => ["NHL", ...[...new Set(sim.map((r) => r.Conference))].sort(), ...[...new Set(sim.map((r) => r.Division))].sort()], [sim]);
  const shown = useMemo(() => {
    const f = sim.filter((r) => group === "NHL" || r.Conference === group || r.Division === group);
    const k = sort.columnAccessor as keyof Sim, dir = sort.direction === "asc" ? 1 : -1;
    return [...f].sort((a, b) => {
      const x = a[k], y = b[k];
      if (x == null) return 1;
      if (y == null) return -1;
      return (x < y ? -1 : x > y ? 1 : 0) * dir;
    });
  }, [sim, group, sort.columnAccessor, sort.direction]);

  if (meta.error || data.error) return <LoadError message={(meta.error ?? data.error)!} />;
  if (!meta.data || !data.data) return <Loading />;
  const { sm, hist, pts } = data.data;
  const hasPath = sim.some((r) => r.WC1 != null);

  const team: DataTableColumn<Sim> = { accessor: "Team", title: "Team", sortable: true, render: (r) => <TeamCell code={r.Abbrev} name={r.Team} /> };
  const pctCol = (k: keyof Sim, title: string): DataTableColumn<Sim> => ({ accessor: k as string, title, sortable: true, textAlign: "center",
    cellsStyle: (r) => shade(r[k] as number | undefined), render: (r) => <span className="num">{odds(r[k] as number | undefined)}</span> });
  const common: DataTableColumn<Sim>[] = [
    team,
    { accessor: "PTS", title: "Now", sortable: true, textAlign: "right" },
    { accessor: "PTS p10", title: "80% range", textAlign: "right", render: (r) => <span className="num" style={{ whiteSpace: "nowrap" }}>{r["PTS p10"]}–{r["PTS p90"]}</span> },
    { accessor: "Proj PTS", title: "Proj.", sortable: true, textAlign: "right", render: (r) => <span className="num" style={{ fontWeight: 700 }}>{Math.round(r["Proj PTS"])}</span> },
    pctCol("Playoffs", "Playoffs"),
    ...(weekFrom ? [{ accessor: "Week", title: "Week", sortable: true, textAlign: "right" as const, render: (r: Sim) => <WeekMark v={r.Week ?? null} /> }] : []),
  ];
  const columns: DataTableColumn<Sim>[] = mode === "rounds" ? [
    ...common, pctCol("Round 2", "Round 2"), pctCol("Conf Final", "Conf. final"), pctCol("Cup Final", "Cup final"),
    pctCol("Stanley Cup", "Wins Cup"), pctCol("Div Title", "Division"), pctCol("Presidents", "Presidents'"),
  ] : [
    ...common, pctCol("Div Title", "1st in div."), pctCol("Div 2nd", "2nd in div."), pctCol("Div 3rd", "3rd in div."),
    pctCol("WC1", "Wild card 1"), pctCol("WC2", "Wild card 2"),
    { accessor: "R1 Opp", title: "Likely 1st-round opponent", render: (r) => r["R1 Opp"] ? <span className="num">{r["R1 Opp"]} ({odds(r["R1 Opp %"])})</span> : "–" },
  ];

  const shared: Term[] = [
        { term: "Now, 80% range, Proj.", def: "Standings points now, the range 8 in 10 simulations ended in, and the average final points across them." },
        { term: "Week", def: `Change in playoff chance, in percentage points, since ${weekFrom ? niceDate(weekFrom) : "a week ago"}. Moves of ${WEEK_BIG} or more are filled in; a dash is no change.` },
        { term: "Shading", def: "Darker means more likely." },
      ];
  const guide: Term[] = [...shared, ...(mode === "rounds" ? [
        { term: "Playoffs", def: "Makes the playoffs: top three in the division or one of the conference's two wild cards." },
        { term: "Round 2, Conf. final, Cup final, Wins Cup", def: "Gets at least that far (each column includes the ones after it)." },
        { term: "Division, Presidents'", def: "Regular season: finishes first in the division / with the most points in the league." },
        { term: "How exact", def: `With ${sm.sims.toLocaleString()} simulations the random wobble in any figure is under ±1 percentage point. The bigger uncertainty is the ratings themselves: the odds assume they're right on average.` },
      ] : [
        { term: "1st–3rd in div., wild cards", def: "How the team gets in. The top three in each division qualify; the next two best teams in the conference, from either division, are the wild cards. The five columns add up to the playoff chance." },
        { term: "Likely 1st-round opponent", def: "The most common opponent in simulations where the team makes it, and how often." },
      ])];
  const cup = [...sim].sort((x, y) => y["Stanley Cup"] - x["Stanley Cup"]);
  const pc = (p: number) => odds(p);
  const fives = cup.filter((t) => t["Stanley Cup"] >= 0.05).length;
  return (
    <Stack gap="lg">
      <div className="prose">
        <Title order={1}>Season outlook, {seasonLabel(meta.data.current_season)}</Title>
        <Text c="dimmed" size="sm">{sm.sims.toLocaleString()} simulated seasons from {niceDate(sm.through, false)} ({sm.remaining_games} games left), then the playoffs, played out from the teams' ELO ratings.</Text>
      </div>

      {cup.length > 0 && (
        <Stack gap={6}>
          <Answer kicker="Stanley Cup odds"
            title={`${cup[0].Team} the favourite at ${pc(cup[0]["Stanley Cup"])}.`}
            sub={`${fives} ${fives === 1 ? "team has" : "teams have"} 5% or better; even the favourite misses about ${Math.round((1 - cup[0]["Stanley Cup"]) * 10)} times in 10.`} />
          <OddsRows rows={cup.slice(0, 10).map((t) => ({ code: t.Abbrev, p: t["Stanley Cup"], note: `playoffs ${pc(t.Playoffs)}` }))} />
          <KeyLine items={[["Bar", "Cup chance, top 10"], ["Small", "playoff chance"]]} />
        </Stack>
      )}

      <Race sim={sim} hist={hist as unknown as SimSnapshot[]} initial="Eastern" more={false} />

      {hasPath && <PathToPlayoffs sim={sim} />}

      <Stack gap={6}>
        <Group gap="sm" wrap="wrap">
          <Select aria-label="Show" w={200} allowDeselect={false} value={group} data={groups} onChange={(v) => set({ group: v === "NHL" ? null : v })} />
          {table && hasPath && <SegmentedControl value={mode} onChange={(v) => set({ view: v === "path" ? "path" : null })}
            data={[{ value: "rounds", label: "Playoff rounds" }, { value: "path", label: "Path to the playoffs" }]} />}
        </Group>
        {!table ? (
          <Button variant="default" size="xs" style={{ alignSelf: "flex-start" }} onClick={() => setTable(true)}>Every team, every round: full table</Button>
        ) : (
          <>
            <DataTable<Sim>
              withTableBorder borderRadius="sm" striped highlightOnHover pinFirstColumn verticalSpacing={6} horizontalSpacing={6} fz="sm"
              idAccessor="Abbrev" records={shown} columns={withTips(columns, tipsFrom(guide))} sortStatus={sort}
              onSortStatusChange={(s) => set({ sort: s.columnAccessor === "Stanley Cup" ? null : String(s.columnAccessor), dir: s.direction === "desc" ? null : s.direction })} />
            <ColumnGuide terms={guide} />
          </>
        )}
      </Stack>

      <OddsOverTime hist={hist} sim={shown} />
      <FinalPoints sim={sim} pts={pts} cut={sm.playoff_cut} />
    </Stack>
  );
}

/**
 * Path to the playoffs, division by division: how each team gets in (1st, 2nd or 3rd in the division, or a wild card),
 * and how many wild cards the division takes in an average season. A division that takes almost none is "3rd or nothing".
 */
function PathToPlayoffs({ sim }: { sim: Sim[] }) {
  const divs = [...new Set(sim.map((t) => t.Division))].sort();
  const pc = (p: number) => `${Math.round(p * 100)}%`;
  const parts = divs.map((dv) => {
    const ts = sim.filter((t) => t.Division === dv).map((t) => ({ code: t.Abbrev, first: t["Div Title"], second: t["Div 2nd"] ?? 0, third: t["Div 3rd"] ?? 0,
      wc: (t.WC1 ?? 0) + (t.WC2 ?? 0), playoffs: t.Playoffs })).sort((a, b) => b.playoffs - a.playoffs);
    const wcs = ts.reduce((n, t) => n + t.wc, 0);
    const third = ts.filter((t) => t.third >= 0.1).sort((a, b) => b.third - a.third);
    return { dv, ts, wcs, third };
  });
  const tight = [...parts].sort((a, b) => a.wcs - b.wcs)[0];
  const [pick, setPick] = useState<string | null>(null);
  const shown = pick ?? tight.dv;
  const n = (x: number) => (x < 0.1 ? x.toFixed(2) : x.toFixed(1));
  return (
    <Stack gap={6}>
      <Answer kicker="Path to the playoffs"
        title={tight.wcs < 0.35 ? `The ${tight.dv} is 3rd or nothing: it takes ${tight.wcs.toFixed(2)} wild cards in an average season.` : "Every division can still send a wild card."}
        sub={tight.wcs < 0.35 && tight.third.length ? `For 3rd: ${tight.third.map((t) => `${t.code} ${pc(t.third)}`).join(", ")}. Wild cards in an average season: ${parts.map((p) => `${p.dv} ${n(p.wcs)}`).join(", ")}.`
          : `Wild cards in an average season: ${parts.map((p) => `${p.dv} ${n(p.wcs)}`).join(", ")}.`} />
      <SegmentedControl className="path-switch" size="xs" color="dark" value={shown} onChange={setPick} style={{ alignSelf: "flex-start" }}
        data={[tight, ...parts.filter((p) => p !== tight)].map((p) => ({ value: p.dv, label: p.dv }))} />
      <div className="path-groups">
        {[tight, ...parts.filter((p) => p !== tight)].map((p) => (
          <div key={p.dv} className={`panel rows ${p.dv === shown ? "" : "path-other"}`}>
            <div className="rows-group"><b>{p.dv}</b> <span>{n(p.wcs)} wild cards in an average season</span></div>
            <PathRows teams={p.ts.filter((t) => t.playoffs >= 0.005)} />
            {p.ts.some((t) => t.playoffs < 0.005) && (
              <div className="rows-empty">Not shown: {p.ts.filter((t) => t.playoffs < 0.005).map((t) => t.code).join(", ")} (&lt;1%)</div>
            )}
          </div>
        ))}
      </div>
      <KeyLine items={[[<span className="key-sw path-first" />, "1st"], [<span className="key-sw path-second" />, "2nd"], [<span className="key-sw path-third" />, "3rd in the division"],
        [<span className="key-sw path-wc" />, "wild card"], ["Number", "playoff chance"]]} />
    </Stack>
  );
}

const METRICS = [
  { value: "Playoffs", label: "Playoffs" }, { value: "Div Title", label: "Division" },
  { value: "Conf Final", label: "Conf. final" }, { value: "Stanley Cup", label: "Cup" },
] as const;
type HistKey = (typeof METRICS)[number]["value"];

export function OddsOverTime({ hist, sim, only }: { hist: SimHist[]; sim: Sim[]; /** the one figure the history holds (PWHL) */ only?: HistKey }) {
  const [key, setKey] = useState<HistKey>(only ?? "Playoffs");
  // default: the four teams closest to a coin flip for the playoffs (the race worth watching)
  const defaults = useMemo(() => [...sim].sort((a, b) => Math.abs(a.Playoffs - 0.5) - Math.abs(b.Playoffs - 0.5)).slice(0, 4).map((r) => r.Abbrev), [sim]);
  const [picked, setPicked] = useState<string[] | null>(null);
  const teams = picked ?? defaults;
  // colour follows the team: each keeps the slot it was given, a removed team frees its slot
  const [slots, setSlots] = useState<Record<string, number>>({});
  const slotOf = (t: string, i: number) => slots[t] ?? i;
  const onPick = (v: string[]) => {
    const next = v.slice(0, MAX_TEAMS);
    const s: Record<string, number> = {};
    const used = new Set<number>();
    for (const t of next) if (slots[t] != null && !used.has(slots[t])) { s[t] = slots[t]; used.add(slots[t]); }
    for (const t of next) if (s[t] == null) { const free = [...SLOTS.keys()].find((k) => !used.has(k))!; s[t] = free; used.add(free); }
    setSlots(s);
    setPicked(next);
  };
  const dates = [...new Set(hist.map((h) => h.Date))].sort();
  const { ref, width } = useElementSize();
  const [hover, setHover] = useState<number | null>(null);
  const W = Math.max(width, 280), H = 240, padL = 40, padR = 46, padT = 10, padB = 24;
  const nD = Math.max(dates.length - 1, 1);
  const pickD = (x: number) => setHover(Math.max(0, Math.min(dates.length - 1, Math.round(x))));
  const zp = useZoomPan({ domain: [0, nD], minSpan: 4, W, padL, padR, resetKey: `${key}|${teams.join(",")}`, onHover: pickD, onTap: pickD });
  const [va, vb] = zp.view;
  const X = (i: number) => padL + ((i - va) / Math.max(vb - va, 1e-6)) * (W - padL - padR);
  const Y = (v: number) => padT + (1 - v) * (H - padT - padB);
  const dateEvery = Math.max(1, Math.ceil((vb - va) / Math.max((W - padL - padR) / 70, 1)));
  const series = teams.map((t, i) => ({ t, slot: slotOf(t, i), pts: dates.map((d) => hist.find((h) => h.Abbrev === t && h.Date === d)?.[key] ?? null) }));
  const allTeams = [...new Set(hist.map((h) => h.Abbrev))].sort();
  // end labels: nudge apart so they never overlap (at least 12px between them)
  const labelY = new Map<string, number>();
  {
    const ends = series.map(({ t, pts }) => {
      const li = pts.map((v, i) => (v == null ? -1 : i)).reduce((a, b) => Math.max(a, b), -1);
      return { t, y: li >= 0 ? Y(pts[li]!) + 4 : NaN };
    }).filter((e) => !Number.isNaN(e.y)).sort((a, b) => a.y - b.y);
    for (let i = 0; i < ends.length; i++) if (i && ends[i].y - ends[i - 1].y < 12) ends[i].y = ends[i - 1].y + 12;
    const over = ends.length ? ends[ends.length - 1].y - (H - padB) : 0;
    for (const e of ends) labelY.set(e.t, over > 0 ? e.y - over : e.y);
  }

  return (
    <div>
      {(() => {
        const moved = sim.filter((t) => t.Week != null && t.Week !== 0).sort((a, b) => Math.abs(b.Week!) - Math.abs(a.Week!))[0];
        return <Answer small kicker="How the odds have moved" title={moved ? `Biggest move this week: ${moved.Abbrev} playoff odds ${moved.Week! > 0 ? "up" : "down"} ${Math.abs(moved.Week!)} percentage points, to ${odds(moved.Playoffs)}` : "Playoff odds over the season"}
          sub="Pick up to six teams; the four closest to a coin flip are shown first." />;
      })()}
      <Group gap="sm" wrap="wrap" mb={6}>
        {!only && <SegmentedControl size="xs" value={key} onChange={(v) => setKey(v as HistKey)} data={METRICS.map((m) => ({ value: m.value, label: m.label }))} />}
        <MultiSelect size="xs" w={{ base: "100%", xs: 360 }} data={allTeams} value={teams} onChange={onPick} searchable
          maxValues={MAX_TEAMS} placeholder="Pick up to 6 teams" aria-label="Teams on the chart" />
      </Group>
      {dates.length < 2 ? (
        <Text size="sm" c="dimmed">The odds history builds up as the nightly update runs; there isn't enough of it yet.</Text>
      ) : (
        <div ref={ref} className="panel viz-root" style={{ padding: 8, position: "relative" }}>
          <svg ref={zp.svgRef} width="100%" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${key} odds over time for ${teams.join(", ")}. Scroll to zoom, drag to pan, double-click to reset.`}
            {...zp.bind} onPointerLeave={(e) => { if (e.pointerType === "mouse") setHover(null); }}
            style={{ display: "block", touchAction: "pan-y", cursor: zp.dragging ? "grabbing" : "crosshair", userSelect: "none" }}>
            <defs><clipPath id="odds-clip"><rect x={padL} y={0} width={W - padL - padR} height={H} /></clipPath></defs>
            {[0, 0.5, 1].map((v) => (
              <g key={v}>
                <line x1={padL} x2={W - padR} y1={Y(v)} y2={Y(v)} stroke="var(--mantine-color-default-border)" strokeWidth={1} />
                <text x={padL - 6} y={Y(v) + 4} textAnchor="end" fontSize={11} fill="var(--mantine-color-dimmed)">{v * 100}%</text>
              </g>
            ))}
            {dates.map((d, i) => X(i) >= padL && X(i) <= W - padR && (i === dates.length - 1 || i % dateEvery === 0) && (
              <text key={d} x={X(i)} y={H - 6} fontSize={11} textAnchor={X(i) < padL + 30 ? "start" : X(i) > W - padR - 30 ? "end" : "middle"} fill="var(--mantine-color-dimmed)">{niceDate(d, false)}</text>
            ))}
            {series.map(({ t, slot, pts }) => {
              const path = pts.map((v, i) => (v == null ? "" : `${i && pts[i - 1] != null ? "L" : "M"}${X(i).toFixed(1)},${Y(v).toFixed(1)}`)).join("");
              const li = pts.map((v, i) => (v == null ? -1 : i)).reduce((a, b) => Math.max(a, b), -1);
              return (
                <g key={t}>
                  <path d={path} fill="none" stroke={SLOTS[slot]} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" clipPath="url(#odds-clip)" />
                  {li >= 0 && X(li) <= W - padR + 0.5 && <>
                    <circle cx={X(li)} cy={Y(pts[li]!)} r={4} fill={SLOTS[slot]} stroke="var(--mantine-color-body)" strokeWidth={2} />
                    <text x={X(li) + 7} y={labelY.get(t)} fontSize={11} fill="var(--mantine-color-text)">{t}</text>
                  </>}
                </g>
              );
            })}
            {hover != null && X(hover) >= padL && X(hover) <= W - padR && <line x1={X(hover)} x2={X(hover)} y1={padT} y2={H - padB} stroke="var(--mantine-color-dimmed)" strokeWidth={1} pointerEvents="none" />}
          </svg>
          <Text size="xs" mih={18} lh={1.35} aria-live="polite">
            {hover != null && X(hover) >= padL && X(hover) <= W - padR
              ? <><b>{niceDate(dates[hover], false)}</b>{series.map(({ t, slot, pts }) => <span key={t} className="num"> · <span style={{ color: SLOTS[slot] }}>●</span> {t} {odds(pts[hover])}</span>)}</>
              : <Text span size="xs" c="dimmed">Tap the chart to read a date.</Text>}
          </Text>
        </div>
      )}
      {dates.length >= 2 && <ZoomBar zp={zp} />}
      <KeyLine items={[["Each point", "a full simulation run with the games played to that date"]]} />
    </div>
  );
}

export function FinalPoints({ sim, pts, cut, best = "Stanley Cup" }: { sim: Sim[]; pts: SimPts[]; cut?: Record<string, number>; /** the chance that picks the first team shown */ best?: "Stanley Cup" | "Playoffs" }) {
  const sorted = [...sim].sort((a, b) => a.Team.localeCompare(b.Team));
  const [code, setCode] = useState<string>(() => [...sim].sort((a, b) => b[best] - a[best])[0]?.Abbrev ?? "");
  const t = sim.find((r) => r.Abbrev === code);
  const { ref, width } = useElementSize();
  const [hover, setHover] = useState<number | null>(null);
  if (!t) return null;
  const mine = pts.filter((p) => p.franchise === t.franchise);
  // two-point bins
  const bins = new Map<number, number>();
  for (const p of mine) { const b = Math.floor(p.PTS / 2) * 2; bins.set(b, (bins.get(b) ?? 0) + p.share); }
  const xs = [...bins.keys()].sort((a, b) => a - b);
  const c = cut?.[t.Conference];
  const lo = Math.min(...xs, c ?? Infinity) - 2, hi = Math.max(...xs, c ?? -Infinity) + 4;
  const top = Math.max(...bins.values(), 0.01);
  const W = Math.max(width, 280), H = 200, padL = 40, padR = 12, padT = 18, padB = 24;
  const X = (v: number) => padL + ((v - lo) / (hi - lo)) * (W - padL - padR);
  const Y = (v: number) => padT + (1 - v / top) * (H - padT - padB);
  const bw = Math.max(X(2) - X(0) - 2, 1);   // 2px surface gap between bars
  const yt = [0, top / 2, top].map((v) => Math.round(v * 1000) / 1000);

  return (
    <div>
      <Answer small kicker="Final points"
        title={`${t.Team}: about ${Math.round(t["Proj PTS"])} points, ${t["PTS p10"]}–${t["PTS p90"]} in 8 of 10 seasons`}
        sub={`${t.PTS} points now. Playoffs ${odds(t.Playoffs)}${c != null ? `; the ${t.Conference} cut is usually about ${Math.round(c)}` : ""}.`} />
      <Select size="xs" w={240} mb={6} allowDeselect={false} searchable value={code} aria-label="Team"
        data={sorted.map((r) => ({ value: r.Abbrev, label: r.Team }))} onChange={(v) => v && setCode(v)} />
        <div ref={ref} className="panel" style={{ padding: 8, position: "relative" }}>
          {!xs.length ? <Text size="sm" c="dimmed" p="sm">No points distribution in this run.</Text> : (
            <svg width="100%" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Simulated final points for ${t.Team}: mostly ${t["PTS p10"]} to ${t["PTS p90"]}`}
              style={{ display: "block" }} onPointerLeave={() => setHover(null)}>
              {yt.map((v) => (
                <g key={v}>
                  <line x1={padL} x2={W - padR} y1={Y(v)} y2={Y(v)} stroke="var(--mantine-color-default-border)" strokeWidth={1} />
                  <text x={padL - 6} y={Y(v) + 4} textAnchor="end" fontSize={11} fill="var(--mantine-color-dimmed)">{(v * 100).toFixed(1)}%</text>
                </g>
              ))}
              {xs.map((x) => {
                const v = bins.get(x)!;
                const y = Y(v), h = H - padB - y;
                const r = Math.min(4, h, bw / 2);
                return (
                  <g key={x} onPointerEnter={() => setHover(x)}>
                    <rect x={X(x) + 1} y={padT} width={bw} height={H - padT - padB} fill="transparent" />
                    <path d={`M${X(x) + 1},${H - padB} V${y + r} Q${X(x) + 1},${y} ${X(x) + 1 + r},${y} H${X(x) + 1 + bw - r} Q${X(x) + 1 + bw},${y} ${X(x) + 1 + bw},${y + r} V${H - padB} Z`}
                      fill="var(--mantine-color-text)" opacity={hover === x ? 0.85 : 0.55} />
                  </g>
                );
              })}
              {(c != null ? [{ v: c, label: `Typical ${t.Conference} cut: ${Math.round(c)}` }] : []).map((m, i) => (
                <g key={m.label} pointerEvents="none">
                  <line x1={X(m.v)} x2={X(m.v)} y1={padT - 4} y2={H - padB} stroke="var(--mantine-color-text)" strokeWidth={1.5} strokeDasharray="2 2" />
                  <text x={X(m.v) + 4} y={padT - 6 + i * 12} fontSize={11} fill="var(--mantine-color-dimmed)">{m.label}</text>
                </g>
              ))}
              {xs.filter((x) => x % 10 === 0).map((x) => (
                <text key={x} x={X(x) + bw / 2} y={H - 6} fontSize={11} textAnchor="middle" fill="var(--mantine-color-dimmed)">{x}</text>
              ))}
            </svg>
          )}
          {hover != null && (
            <div className="chart-tip" style={{ left: `clamp(8px, ${(X(hover) / W) * 100}% - 70px, calc(100% - 158px))` }}>
              <Text fz={12} fw={600} className="num">{hover}–{hover + 1} points</Text>
              <Text fz={11} c="dimmed" className="num">{((bins.get(hover) ?? 0) * 100).toFixed(1)}% of simulations</Text>
            </div>
          )}
        </div>
      <KeyLine items={[["Bars", "share of seasons ending on each pair of point totals"], [<Glyph kind="cut" />, "usual last playoff spot"]]} />
    </div>
  );
}
