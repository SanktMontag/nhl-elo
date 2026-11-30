import { Anchor, Group, SegmentedControl, Stack, Text, TextInput, Title } from "@mantine/core";
import { IconSearch } from "@tabler/icons-react";
import { DataTable, type DataTableColumn, type DataTableSortStatus } from "mantine-datatable";
import { useMemo } from "react";
import { Link, useSearchParams } from "react-router";
import { FORWARD, loadCsv, seasonLabel, useLoad, useMeta, type RatingRow, type SkaterRow } from "../data";
import { fmt, mmss, niceDate, pct, Signed, Z90 } from "../format";
import { ColourKey, ColumnGuide } from "../components/Guide";
import { LoadError, Loading } from "../components/States";
import { SeasonPicker } from "../components/SeasonPicker";

type Row = SkaterRow & { ev_net?: number | null; ev_net_se?: number | null };
const PAGE = 50;

export default function Skaters() {
  const meta = useMeta();
  const [params, setParams] = useSearchParams();
  const seasons = meta.data ? Object.keys(meta.data.seasons) : [];
  const season = params.get("season") ?? String(meta.data?.current_season ?? "");
  const pos = params.get("pos") ?? "all";
  const q = params.get("q") ?? "";
  const sort: DataTableSortStatus<Row> = {
    columnAccessor: params.get("sort") ?? "ixg",
    direction: params.get("dir") === "asc" ? "asc" : "desc",
  };
  const page = Number(params.get("page") ?? 1);
  const isCurrent = season === String(meta.data?.current_season);

  const rows = useLoad(`skaters-${season}`, async () => {
    const [sk, ratings] = await Promise.all([
      loadCsv<SkaterRow>(`skaters_${season}.csv`),
      isCurrent ? loadCsv<RatingRow>("ratings.csv") : Promise.resolve([] as RatingRow[]),
    ]);
    const byId = new Map(ratings.map((r) => [r.player_id, r]));
    return sk.map((r) => ({ ...r, ev_net: byId.get(r.player_id)?.ev_net ?? null, ev_net_se: byId.get(r.player_id)?.ev_net_se ?? null }));
  });

  const set = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) (v == null || v === "" ? next.delete(k) : next.set(k, v));
    if (!("page" in patch)) next.delete("page");
    setParams(next, { replace: true });
  };

  const filtered = useMemo(() => {
    let d = rows.data ?? [];
    if (pos === "F") d = d.filter((r) => FORWARD.has(r.pos));
    if (pos === "D") d = d.filter((r) => r.pos === "D");
    if (q) {
      const s = q.toLowerCase();
      d = d.filter((r) => r.name?.toLowerCase().includes(s) || r.teams?.toLowerCase().includes(s));
    }
    const k = sort.columnAccessor as keyof Row;
    const dir = sort.direction === "asc" ? 1 : -1;
    return [...d].sort((a, b) => {
      const x = a[k], y = b[k];
      if (x == null) return 1;
      if (y == null) return -1;
      return (x < y ? -1 : x > y ? 1 : 0) * dir;
    });
  }, [rows.data, pos, q, sort.columnAccessor, sort.direction]);

  if (meta.error) return <LoadError message={meta.error} />;
  if (!meta.data) return <Loading />;

  const columns: DataTableColumn<Row>[] = [
    { accessor: "name", title: "Player", sortable: true, width: 170,
      render: (r) => <Anchor component={Link} to={`/player/${r.player_id}`} size="sm" fw={500}>{r.name}</Anchor> },
    { accessor: "team", title: "Team", sortable: true, render: (r) => <Anchor component={Link} to={`/teams/${r.team}`} size="sm" title={r.teams}>{r.team}</Anchor> },
    { accessor: "pos", title: "Pos", sortable: true },
    { accessor: "gp", title: "GP", sortable: true, textAlign: "right" },
    { accessor: "toi", title: "TOI/GP", sortable: true, textAlign: "right", render: (r) => <span className="num">{mmss(r.toi / r.gp)}</span> },
    { accessor: "g", title: "G", sortable: true, textAlign: "right" },
    { accessor: "ixg", title: "ixG", sortable: true, textAlign: "right", render: (r) => <span className="num">{fmt(r.ixg, 1)}</span> },
    { accessor: "g_minus_ixg", title: "G − ixG", sortable: true, textAlign: "right", render: (r) => <Signed v={r.g_minus_ixg} digits={1} margin={Z90 * Math.sqrt(r.ixg)} /> },
    { accessor: "ixg_per60", title: "ixG/60", sortable: true, textAlign: "right", render: (r) => <span className="num">{fmt(r.ixg_per60)}</span> },
    { accessor: "oi_xgf_pct_5v5", title: "5v5 xGF%", sortable: true, textAlign: "right", render: (r) => <span className="num">{pct(r.oi_xgf_pct_5v5)}</span> },
    { accessor: "rel_xgf_pct_5v5", title: "Rel xGF%", sortable: true, textAlign: "right", render: (r) => <Signed v={r.rel_xgf_pct_5v5} scale={100} digits={1} neutral /> },
  ];
  if (isCurrent) {
    columns.push({ accessor: "ev_net", title: "5v5 rating", sortable: true, textAlign: "right",
      // no standard error = estimate carried over from last season (no 5v5 minutes yet): shown grey
      render: (r) => <Signed v={r.ev_net ?? null} margin={r.ev_net_se != null ? Z90 * r.ev_net_se : Infinity} /> });
  }

  return (
    <Stack gap="md">
      <div>
        <Title order={1}>Skaters</Title>
        <Text c="dimmed" size="sm" className="prose">
          Regular season, {seasonLabel(season)}. xG is expected goals: what an average shooter would score from the same
          shots. On-ice 5v5 numbers cover games with an NHL shift chart.
          {isCurrent && " 5v5 rating is the adjusted (RAPM) net xG per 60 minutes, through " + niceDate(meta.data.last_game) + "."}
        </Text>
      </div>
      <Group gap="sm" wrap="wrap">
        <SeasonPicker seasons={seasons} value={season} onChange={(s) => set({ season: s === String(meta.data!.current_season) ? null : s })} />
        <SegmentedControl value={pos} onChange={(v) => set({ pos: v === "all" ? null : v })}
          data={[{ value: "all", label: "All" }, { value: "F", label: "Forwards" }, { value: "D", label: "Defence" }]} />
        <TextInput placeholder="Player or team" aria-label="Search players or teams" leftSection={<IconSearch size={16} />}
          value={q} onChange={(e) => set({ q: e.currentTarget.value })} w={{ base: "100%", xs: 220 }} />
      </Group>
      {rows.error ? <LoadError message={rows.error} /> : (
        <DataTable<Row>
          withTableBorder borderRadius="sm" striped highlightOnHover pinFirstColumn
          verticalSpacing={6} fz="sm" minHeight={200}
          idAccessor="player_id" fetching={!rows.data}
          records={filtered.slice((page - 1) * PAGE, page * PAGE)} columns={columns}
          sortStatus={sort} onSortStatusChange={(s) => set({ sort: String(s.columnAccessor), dir: s.direction })}
          totalRecords={filtered.length} recordsPerPage={PAGE} page={page}
          onPageChange={(p) => set({ page: p === 1 ? null : String(p) })}
          noRecordsText="No skaters match these filters" />
      )}
      <ColourKey raw />
      <ColumnGuide terms={[
        { term: "GP, TOI/GP", def: "Games played and average ice time per game, all situations." },
        { term: "G", def: "Goals, all situations." },
        { term: "ixG", def: "Individual expected goals: how many goals an average shooter would score from this player's own unblocked shots, given where and how each was taken." },
        { term: "G − ixG", def: "Goals minus ixG: positive means he scored more than his chances suggest. Blue or red only when the gap is bigger than luck alone usually produces (90% of the time); grey otherwise. Most players are grey — a season of shots is a small sample." },
        { term: "ixG/60", def: "ixG per 60 minutes on ice: how many scoring chances he generates for himself." },
        { term: "5v5 xGF%", def: "With him on the ice at 5-on-5, his team's share of the expected goals (for ÷ (for + against)). 50% is even. Only games with an NHL shift chart count." },
        { term: "Rel xGF%", def: "His 5v5 xGF% minus his team's 5v5 xGF% when he was on the bench, in percentage points. Raw, not adjusted for linemates or opponents, so it isn't coloured." },
        ...(isCurrent ? [{ term: "5v5 rating", def: "Adjusted net expected goals per 60 minutes of 5-on-5 versus an average skater, after accounting for teammates, opponents, home ice, score and zone starts (RAPM). +0.30 ≈ his team gains 0.3 expected goals per hour of 5v5 with him instead of an average player. Grey when its 90% range still includes zero; early in a season most players are grey." }] : []),
      ]} />
    </Stack>
  );
}
