import { ageDate, ageOn } from "../lib/age";
import { Anchor, Group, Select, Stack, Switch, Text, TextInput, Title } from "@mantine/core";
import { IconSearch } from "@tabler/icons-react";
import { DataTable, type DataTableSortStatus } from "mantine-datatable";
import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { loadCsv, seasonLabel, useLoad, useMeta, type GoalieRow, type PlayerInfo, type RatingRow } from "../data";
import { ROOKIE_HELP, isRookie } from "../lib/rookie";
import { RookieTag } from "../components/RookieTag";
import { fmt, pct, Signed, z } from "../format";
import { ColumnGuide, type Term } from "../components/Guide";
import { Answer, Glyph, KeyLine, PlayerRows } from "../components/Answer";
import { getLevel } from "../lib/confidence";
import { PELO_HELP, goaliePelo } from "../lib/pelo";
import { leaderMinimums } from "../lib/minimums";
import { HeadTip, withTips } from "../components/HeadTip";
import { PELO_SPAN, VerdictBar } from "../components/VerdictBar";
import { tipsFrom } from "../lib/glossary";
import { LoadError, Loading } from "../components/States";
import { SeasonPicker } from "../components/SeasonPicker";
import { BestByTeam } from "../components/BestByTeam";

type Row = GoalieRow & { age?: number | null; saved_per100?: number | null; saved_sd?: number | null; pelo?: number | null; pelo_se?: number | null };

export default function Goalies() {
  const meta = useMeta();
  const [params, setParams] = useSearchParams();
  const season = params.get("season") ?? String(meta.data?.current_season ?? "");
  const isCurrent = season === String(meta.data?.current_season);
  const [picked, setSort] = useState<DataTableSortStatus<Row>>({ columnAccessor: "gsax", direction: "desc" });
  // pELO and Talent exist this season only: on a past season, a sort by either falls back to GSAx
  const gone = !isCurrent && ["pelo", "saved_per100"].includes(String(picked.columnAccessor));
  const sort: DataTableSortStatus<Row> = gone ? { columnAccessor: "gsax", direction: "desc" } : picked;

  const rows = useLoad(`goalies-${season}`, async () => {
    const [gk, ratings] = await Promise.all([
      loadCsv<GoalieRow>(`goalies_${season}.csv`),
      isCurrent ? loadCsv<RatingRow>("ratings.csv") : Promise.resolve([] as RatingRow[]),
    ]);
    const byId = new Map(ratings.map((r) => [r.player_id, r]));
    return gk.map((r) => {
      const t = byId.get(r.player_id);
      const p = goaliePelo(r, t);
      return { ...r, saved_per100: t?.gk_saved_per100 ?? null, saved_sd: t?.gk_q_sd != null ? t.gk_q_sd * 100 : null,
        pelo: p?.pelo ?? null, pelo_se: p?.se ?? null };
    });
  });

  const info = useLoad("player-info", () => loadCsv<PlayerInfo>("player_info.csv"));
  const rookies = useMemo(() => new Set((info.data ?? []).filter((p) => isRookie(p.birth_date, p.nhl_gp, season)).map((p) => p.player_id)), [info.data, season]);
  const rookieOnly = params.get("rookie") === "1";
  const team = params.get("team");
  const q = params.get("q") ?? "";
  const minGp = Number(params.get("gp")) || 0;
  const set = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) (v == null || v === "" ? next.delete(k) : next.set(k, v));
    setParams(next, { replace: true });
  };
  const teams = useMemo(() => [...new Set((rows.data ?? []).map((r) => r.team))].filter(Boolean).sort(), [rows.data]);
  const born = useMemo(() => new Map((info.data ?? []).map((p) => [p.player_id, p.birth_date])), [info.data]);
  const sorted = useMemo(() => {
    const k = sort.columnAccessor as keyof Row, dir = sort.direction === "asc" ? 1 : -1;
    const on = meta.data ? ageDate(season, meta.data.current_season, meta.data.as_of) : "";
    return (rows.data ?? []).map((r): Row => ({ ...r, age: ageOn(born.get(r.player_id), on) })).filter((r) => (!rookieOnly || rookies.has(r.player_id)) &&
      (!team || r.team === team) && r.gp >= minGp &&   // a traded goalie is listed under his current team only, as skaters are
      (!q.trim() || r.name?.toLowerCase().includes(q.trim().toLowerCase()))).sort((a, b) => {
      const x = a[k], y = b[k];
      if (x == null) return 1;
      if (y == null) return -1;
      return (x < y ? -1 : x > y ? 1 : 0) * dir;
    });
  }, [rows.data, sort.columnAccessor, sort.direction, rookieOnly, rookies, born, meta.data, season, team, q, minGp]);

  if (meta.error) return <LoadError message={meta.error} />;
  if (!meta.data) return <Loading />;

  const minGoalie = leaderMinimums(meta.data.seasons[season]?.games ?? 0).goalieGp;
  const guide: Term[] = [
        { term: "R tag, Rookies", def: ROOKIE_HELP },
        { term: "Shots faced", def: "Shots on goal against him (empty-net shots left out)." },
        { term: "GA, xGA", def: "Goals allowed, and expected goals against: how many goals an average goalie this season would allow on the same shots." },
        { term: "GSAx", def: "Goals saved above expected = xGA − GA. +10 means 10 fewer goals than an average goalie would have allowed. Each season is scaled so the average goalie is 0. Blue or red only when bigger than luck alone usually produces (at the chosen confidence level, 90% by default)." },
        { term: "GSAx/100 xGA", def: "GSAx per 100 expected goals faced, so goalies with different workloads compare fairly." },
        { term: "Sv%, xSv%", def: "Save percentage (saves divided by shots on goal), and what it would be if he had allowed exactly his expected goals on those shots. Expected goals also count the chance of attempts that missed the net." },
        ...(isCurrent ? [{ term: "pELO", def: PELO_HELP }] : []),
        ...(isCurrent ? [{ term: "Talent", def: "Our estimate of his true skill, in goals saved per 100 expected goals, using every season since 2021-22 and pulled toward average until there's enough evidence. Grey when its range at the chosen confidence level (90% by default) still includes average." }] : []),
      ];
  return (
    <Stack gap="md">
      <div>
        <Title order={1}>Goalies</Title>
        <Text c="dimmed" size="sm" className="prose">Regular season, {seasonLabel(season)}. Tap a goalie for his page.</Text>
      </div>
      {isCurrent && rows.data && (() => {
        const rated = rows.data.filter((r) => r.pelo != null)
          .map((r) => ({ id: r.player_id, name: r.name, team: r.team, gp: r.gp, v: r.pelo!, m: r.pelo_se != null ? z() * r.pelo_se : Infinity }));
        const up = rated.filter((r) => r.v - r.m > 0).sort((a, b) => b.v - a.v), down = rated.filter((r) => r.v + r.m < 0).sort((a, b) => a.v - b.v);
        return (
          <>
            <Stack gap={6}>
              <Answer kicker={`pELO · ${getLevel()}% ranges`}
                title={`${up.length} ${up.length === 1 ? "goalie clearly adds" : "goalies clearly add"} to their team; ${down.length ? `${down.length} clearly ${down.length === 1 ? "costs" : "cost"} it` : "none clearly costs it"}.`}
                sub={`The other ${rated.length - up.length - down.length} can't be told from average yet. pELO uses talent pooled since 2021-22 and this season's shots faced, so a hot month counts for little.`} />
              <PlayerRows unit="pELO: ELO points he adds per game" groups={[
                { label: "Clearly adds", rows: up },
                ...(down.length ? [{ label: "Clearly costs", rows: down }] : []),
              ]} />
              <KeyLine items={[[<Glyph kind="range" />, `pELO, ${getLevel()}% range; centre line = average`]]} />
            </Stack>
            <BestByTeam hint="The top-rated goalie for every team, by pELO" note={`Goalies with ${minGoalie}+ games. Top-rated on his team doesn't mean good.`}
              rows={rated.filter((r) => r.gp >= minGoalie)} />
          </>
        );
      })()}
      <Title order={2}>All goalies</Title>
      <Group gap="sm" align="center">
        <SeasonPicker seasons={Object.keys(meta.data.seasons)} value={season}
          onChange={(s) => setParams(s === String(meta.data!.current_season) ? {} : { season: s }, { replace: true })} />
        <Switch size="sm" label="Rookies" checked={rookieOnly} onChange={(e) => set({ rookie: e.currentTarget.checked ? "1" : null })} />
        <Select aria-label="Team" placeholder="All teams" w={130} clearable searchable value={team}
          data={teams} onChange={(v) => set({ team: v })} />
        <Select aria-label="Minimum games played" w={140} allowDeselect={false} value={String(minGp)}
          data={(isCurrent ? [0, 3, 5, 10, 15, 20] : [0, 5, 10, 20, 30, 40]).map((n) => ({ value: String(n), label: n ? `${n}+ games` : "Any games" }))}
          onChange={(v) => set({ gp: v === "0" ? null : v })} />
        <TextInput placeholder="Player" aria-label="Search goalies" leftSection={<IconSearch size={16} />}
          value={q} onChange={(e) => set({ q: e.currentTarget.value })} w={{ base: "100%", xs: 200 }} />
      </Group>
      {rows.error ? <LoadError message={rows.error} /> : (
        <DataTable<Row>
          withTableBorder borderRadius="sm" striped highlightOnHover pinFirstColumn verticalSpacing={6} fz="sm"
          minHeight={200} idAccessor="player_id" fetching={!rows.data} records={sorted}
          sortStatus={sort} onSortStatusChange={setSort} noRecordsText={team || q || minGp || rookieOnly ? "No goalies match these filters" : "No goalies this season yet"}
          columns={withTips([
            { accessor: "name", title: "Goalie", sortable: true, width: 140,
              render: (r) => <><Anchor component={Link} to={`/player/${r.player_id}`} size="sm" fw={500}>{r.name}</Anchor>{rookies.has(r.player_id) && <RookieTag />}</> },
            ...(isCurrent ? [{ accessor: "pelo" as const, title: <HeadTip label="pELO vs average" tip={PELO_HELP} />, sortable: true, textAlign: "right" as const,
              render: (r: Row) => {
                const v = r.pelo ?? null, margin = r.pelo_se != null ? z() * r.pelo_se : Infinity;
                const cls = v == null || Math.round(v) === 0 || Math.abs(v) <= margin ? "even" : v > 0 ? "good" : "bad";
                return <VerdictBar v={v} margin={margin} span={PELO_SPAN} cls={cls} text={<Signed v={v} digits={0} margin={margin} />}
                  label={`pELO ${v == null ? "not rated" : Math.round(v)} against an average goalie`} />;
              } }] : []),
            { accessor: "age", title: "Age", sortable: true, textAlign: "right" },
            { accessor: "team", title: "Team", sortable: true, render: (r) => <Anchor component={Link} to={`/teams/${r.team}`} size="sm" title={r.teams}>{r.team}</Anchor> },
            { accessor: "gp", title: "GP", sortable: true, textAlign: "right" },
            { accessor: "ga", title: "GA", sortable: true, textAlign: "right" },
            { accessor: "sv_pct", title: "Sv%", sortable: true, textAlign: "right", render: (r) => <span className="num">{pct(r.sv_pct)}</span> },
            { accessor: "gsax", title: "GSAx", sortable: true, textAlign: "right", render: (r) => <Signed v={r.gsax} digits={1} margin={z() * Math.sqrt(r.xga_faced)} /> },
            ...(isCurrent ? [{ accessor: "saved_per100" as const, title: "Talent", sortable: true, textAlign: "right" as const,
              render: (r: Row) => <Signed v={r.saved_per100 ?? null} digits={1} margin={r.saved_sd != null ? z() * r.saved_sd : Infinity} /> }] : []),
            { accessor: "xga_faced", title: "xGA", sortable: true, textAlign: "right", render: (r) => <span className="num">{fmt(r.xga_faced, 1)}</span> },
            { accessor: "xsv_pct", title: "xSv%", sortable: true, textAlign: "right", render: (r) => <span className="num">{pct(r.xsv_pct)}</span> },
            { accessor: "sog_faced", title: "Shots faced", sortable: true, textAlign: "right", render: (r) => <span className="num">{r.sog_faced + (r.ps_faced ?? 0)}</span> },
            { accessor: "gsax_per100", title: "GSAx/100 xGA", sortable: true, textAlign: "right", render: (r) => <Signed v={r.gsax_per100} digits={1} margin={r.xga_faced > 0 ? z() * 100 / Math.sqrt(r.xga_faced) : Infinity} /> },
          ], tipsFrom(guide))}
        />
      )}
      <ColumnGuide terms={guide} />
    </Stack>
  );
}
