import { Anchor, Select, Stack, Text, Title } from "@mantine/core";
import { DataTable, type DataTableSortStatus } from "mantine-datatable";
import { useEffect, useMemo } from "react";
import { Link, useLocation, useSearchParams } from "react-router";
import { TeamCell } from "../components/TeamStripe";
import { VerdictBar } from "../components/VerdictBar";
import { seasonLabel, useMeta } from "../data";
import { niceDate, pct, useConfidence } from "../format";
import { ColourKey, ColumnGuide, type Term, ConfidencePicker } from "../components/Guide";
import { withTips } from "../components/HeadTip";
import { tipsFrom } from "../lib/glossary";
import { LoadError, Loading } from "../components/States";
import { useTeamElo } from "../components/TeamOverview";
import { xgShare, type XgShare } from "../lib/teams";
import { realOrGrey } from "../lib/overview";
import { AllTeams } from "../components/RealOrGrey";

interface Row {
  code: string; name: string; conf: string; div: string; rank: number; elo: number; delta: number; gp: number;
  record: string; pts: number; x5: XgShare; x5v: number | null; proj: number | null; po: number | null; cup: number | null;
}

const odds = (p: number | null) => (p == null ? "–" : p >= 0.995 ? ">99%" : p > 0 && p < 0.005 ? "<1%" : `${Math.round(p * 100)}%`);
const signed = (v: number) => (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toFixed(0);

export default function Teams() {
  const meta = useMeta();
  const season = meta.data?.current_season;
  const d = useTeamElo(season);
  const [params, setParams] = useSearchParams();
  const group = params.get("group") ?? "NHL";
  const sort: DataTableSortStatus<Row> = { columnAccessor: params.get("sort") ?? "elo", direction: params.get("dir") === "asc" ? "asc" : "desc" };

  const rows: Row[] = useMemo(() => {
    if (!d.data) return [];
    const { ratings, sim, xg } = d.data;
    return ratings.map((t) => {
      const s = sim.find((x) => x.Abbrev === t.Abbrev);
      const x5 = xgShare(xg.filter((r) => r.team === t.Abbrev), true);
      return {
        code: t.Abbrev, name: t.Team, conf: t.Conference, div: t.Division, rank: t.Rank, elo: t.ELO,
        delta: t["Season +/-"], gp: t.GP, record: `${t.W}–${t.L}–${t.OTL}`, pts: t.PTS, x5, x5v: x5.share,
        proj: s ? s["Proj PTS"] : null, po: s ? s.Playoffs : null, cup: s ? s["Stanley Cup"] : null,
      };
    });
  }, [d.data]);
  const groups = useMemo(() => ["NHL", ...[...new Set(rows.map((r) => r.conf))].sort(), ...[...new Set(rows.map((r) => r.div))].sort()], [rows]);
  const shown = useMemo(() => {
    const f = rows.filter((r) => group === "NHL" || r.conf === group || r.div === group);
    const k = sort.columnAccessor as keyof Row, dir = sort.direction === "asc" ? 1 : -1;
    return [...f].sort((a, b) => {
      const x = a[k], y = b[k];
      if (x == null || typeof x === "object") return 1;
      if (y == null || typeof y === "object") return -1;
      return (x < y ? -1 : x > y ? 1 : 0) * dir;
    });
  }, [rows, group, sort.columnAccessor, sort.direction]);

  const { hash } = useLocation();
  useEffect(() => {   // the Overview links to #real-or-grey; the section only exists once the data is in
    if (hash === "#real-or-grey" && d.data) document.getElementById("real-or-grey")?.scrollIntoView();
  }, [hash, d.data]);
  const level = useConfidence();   // the groups and margins depend on it
  const grey = useMemo(() => {
    if (!d.data) return { teams: [] };
    const all = realOrGrey(d.data.ratings, d.data.xg);
    const keep = new Set(rows.filter((r) => group === "NHL" || r.conf === group || r.div === group).map((r) => r.code));
    return { ...all, teams: all.teams.filter((t) => keep.has(t.code)) };   // follows the Show dropdown
  }, [d.data, rows, group, level]);

  const play = new Map(grey.teams.map((t) => [t.code, t]));   // verdicts and margins, as in "Real or grey?" below

  if (meta.error || d.error) return <LoadError message={(meta.error ?? d.error)!} />;
  if (!meta.data || !d.data) return <Loading />;
  const set = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) (v == null ? next.delete(k) : next.set(k, v));
    setParams(next, { replace: true });
  };

  const guide: Term[] = [
        { term: "ELO", def: "The team's strength rating after its latest game. 1500 is average; a 100-point edge makes a team about a 64% favourite on neutral ice. It moves after every game by how surprising the result was, using goals, expected goals and the lineups that played." },
        { term: "Season +/−", def: "ELO change since the start of the season (each team starts pulled part of the way back toward 1500)." },
        { term: "W–L–OTL, PTS", def: "Wins, regulation losses, overtime or shootout losses, and standings points." },
        { term: "5v5 xG%", def: "Share of the expected goals at 5-on-5 (flurry-adjusted). 50% is an equal split. Blue or red only when it's clear of 50% given how much it swings from game to game, at the chosen confidence level; grey under 10 games." },
        { term: "Proj PTS", def: "Average final points over 10,000 simulated seasons." },
        { term: "Playoffs, Cup", def: "Share of the 10,000 simulated seasons in which the team makes the playoffs / wins the Stanley Cup." },
      ];
  return (
    <Stack gap="md">
      <div className="prose">
        <Title order={1}>Teams</Title>
        <Text c="dimmed" size="sm">
          {seasonLabel(season!)} regular season, through {niceDate(meta.data.last_game)}. Ranked by ELO rating, the
          model's estimate of each team's strength. Pick a team for its rating history, schedule, odds and roster, or see
          the <Anchor component={Link} to="/outlook" size="sm">season outlook</Anchor> for every team's playoff and Cup odds.
        </Text>
      </div>
      <ConfidencePicker />
      <Select aria-label="Show" w={200} allowDeselect={false} value={group} data={groups}
        onChange={(v) => set({ group: v === "NHL" ? null : v })} />
      <DataTable<Row>
        withTableBorder borderRadius="sm" striped highlightOnHover pinFirstColumn verticalSpacing={6} fz="sm"
        idAccessor="code" records={shown} sortStatus={sort}
        onSortStatusChange={(s) => set({ sort: s.columnAccessor === "elo" ? null : String(s.columnAccessor), dir: s.direction === "desc" ? null : s.direction })}
        columns={withTips([
          { accessor: "name", title: "Team", sortable: true, render: (r) => <TeamCell code={r.code} name={r.name} /> },
          { accessor: "x5v", title: "5v5 xG%", sortable: true, textAlign: "right",
            render: (r) => {
              const t = play.get(r.code), s = r.x5.share;
              const cls = t?.verdict ?? "even";
              const half = t?.lo != null ? (t.hi! - t.lo) / 2 : null;
              return <VerdictBar v={s == null ? null : s - 0.5} margin={half} span={0.12} cls={cls} text={<span className={`num ${cls}`}>{pct(s)}</span>}
                label={`5v5 xG share ${pct(s)} against 50%`} />;
            } },
          { accessor: "div", title: "Division", sortable: true },
          { accessor: "elo", title: "ELO", sortable: true, textAlign: "right", render: (r) => <span className="num">{r.elo}</span> },
          { accessor: "rank", title: "Rank", sortable: true, textAlign: "right", render: (r) => <span className="num">#{r.rank}</span> },
          { accessor: "delta", title: "Season +/−", sortable: true, textAlign: "right", render: (r) => <span className="num">{signed(r.delta)}</span> },
          { accessor: "record", title: "W–L–OTL", textAlign: "right", render: (r) => <span className="num">{r.record}</span> },
          { accessor: "pts", title: "PTS", sortable: true, textAlign: "right" },
          { accessor: "proj", title: "Proj PTS", sortable: true, textAlign: "right", render: (r) => <span className="num">{r.proj == null ? "–" : Math.round(r.proj)}</span> },
          { accessor: "po", title: "Playoffs", sortable: true, textAlign: "right", render: (r) => <span className="num">{odds(r.po)}</span> },
          { accessor: "cup", title: "Cup", sortable: true, textAlign: "right", render: (r) => <span className="num">{odds(r.cup)}</span> },
        ], tipsFrom(guide))} />
      <ColourKey />
      <ColumnGuide terms={guide} />
      <div id="real-or-grey" style={{ scrollMarginTop: 72 }}>
        <Title order={2}>Real or grey?</Title>
        <Text size="sm" c="dimmed" className="prose" mb="xs">
          Every team's share of 5v5 expected goals, in three groups. The bar runs from 50% to the share; the grey band is the
          margin around 50% at the chosen confidence. A bar past the band is clearly better or worse; teams inside it are
          still in the grey area.{group !== "NHL" && <> Showing {group}.</>}
        </Text>
        <AllTeams rows={grey.teams} />
      </div>
    </Stack>
  );
}
