import { Anchor, Button, Select, Stack, Text, Title } from "@mantine/core";
import { DataTable, type DataTableSortStatus } from "mantine-datatable";
import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router";
import { TeamCell, TeamChip } from "../components/TeamStripe";
import { VerdictBar } from "../components/VerdictBar";
import { seasonLabel, useMeta } from "../data";
import { niceDate, pct, useConfidence } from "../format";
import { ColumnGuide, type Term } from "../components/Guide";
import { Answer, EloRows, Glyph, KeyLine, TeamRows } from "../components/Answer";
import { getLevel } from "../lib/confidence";
import { withTips } from "../components/HeadTip";
import { tipsFrom } from "../lib/glossary";
import { ELO_HELP } from "../lib/teamElo";
import { LoadError, Loading } from "../components/States";
import { useTeamElo } from "../components/TeamOverview";
import { xgShare, type XgShare } from "../lib/teams";
import { realOrGrey } from "../lib/overview";

interface Row {
  code: string; name: string; conf: string; div: string; rank: number; elo: number; base: number; lineup: number | null; delta: number; gp: number;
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
  const [table, setTable] = useState(params.has("sort"));
  const sort: DataTableSortStatus<Row> = { columnAccessor: params.get("sort") ?? "elo", direction: params.get("dir") === "asc" ? "asc" : "desc" };

  const rows: Row[] = useMemo(() => {
    if (!d.data) return [];
    const { ratings, sim, xg } = d.data;
    return ratings.map((t) => {
      const s = sim.find((x) => x.Abbrev === t.Abbrev);
      const x5 = xgShare(xg.filter((r) => r.team === t.Abbrev), true);
      return {
        code: t.Abbrev, name: t.Team, conf: t.Conference, div: t.Division, rank: t.Rank, elo: t.ELO, base: t.base ?? t.ELO, lineup: t.lineup ?? null,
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
        { term: "ELO", def: ELO_HELP },
        { term: "Base", def: "The team's own rating: what results and chances say beyond its players' ratings. It moves after every game by how surprising the result was." },
        { term: "Lineup", def: "ELO points the usual lineup adds, against the league's average: who dressed in the last 30 games, at today's player ratings." },
        { term: "Season +/−", def: "Change in the base since the start of the season (each team starts pulled part of the way back toward 1500)." },
        { term: "W–L–OTL, PTS", def: "Wins, regulation losses, overtime or shootout losses, and standings points." },
        { term: "5v5 xG%", def: "Share of the expected goals at 5-on-5 (flurry-adjusted). 50% is an equal split. Blue or red only when it's clear of 50% given how much it swings from game to game, at the chosen confidence level; grey under 10 games." },
        { term: "Proj PTS", def: "Average final points over 10,000 simulated seasons." },
        { term: "Playoffs, Cup", def: "Share of the 10,000 simulated seasons in which the team makes the playoffs / wins the Stanley Cup." },
      ];
  const split = rows.some((r) => r.lineup != null);   // false until every team has played this season
  const top = shown.length ? [...shown].sort((a, b) => b.elo - a.elo) : [];
  const g = (v: "good" | "even" | "bad") => grey.teams.filter((t) => t.verdict === v && t.xg.share != null).sort((a, b) => b.xg.share! - a.xg.share!);
  const winning = g("good"), losing = g("bad"), even = g("even");
  return (
    <Stack gap="md">
      <PageTitleBlock season={season!} last={meta.data.last_game} />
      <Select aria-label="Show" w={200} allowDeselect={false} value={group} data={groups}
        onChange={(v) => set({ group: v === "NHL" ? null : v })} />
      {top.length > 0 && (
        <Stack gap={6}>
          <Answer kicker={`ELO ranking · ${group === "NHL" ? "the league" : group}`} to="/outlook" more="Playoff odds"
            title={`${top[0].name} on top at ${top[0].elo}, ${top[0].elo - top[1].elo} ahead of ${top[1].code}.`}
            sub={`${top.filter((t) => t.elo >= 1500).length} of ${top.length} are above average. 100 ELO points make a team about a 64% favourite.${split ? " Counts the usual lineup: the last 30 games, at today's player ratings." : ""}`} />
          <EloRows teams={top.map((t) => ({ code: t.code, rank: t.rank, elo: t.elo, base: t.base, lineup: t.lineup, delta: t.delta, record: t.record, pts: t.pts }))} />
          <KeyLine items={[["Bar", "ELO from 1500 (average)"], split ? ["Small numbers", "team base, then what its usual lineup adds"] : ["Small number", "change this season"]]} />
          {!table && <Button variant="default" size="xs" style={{ alignSelf: "flex-start" }} onClick={() => setTable(true)}>Full table: sort by points, odds and more</Button>}
        </Stack>
      )}
      {table && (
        <>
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
          ...(split ? [
            { accessor: "base" as const, title: "Base", sortable: true, textAlign: "right" as const, render: (r: Row) => <span className="num">{r.base}</span> },
            { accessor: "lineup" as const, title: "Lineup", sortable: true, textAlign: "right" as const, render: (r: Row) => <span className="num">{r.lineup == null ? "–" : signed(r.lineup)}</span> },
          ] : []),
          { accessor: "rank", title: "Rank", sortable: true, textAlign: "right", render: (r) => <span className="num">#{r.rank}</span> },
          { accessor: "delta", title: "Season +/−", sortable: true, textAlign: "right", render: (r) => <span className="num">{signed(r.delta)}</span> },
          { accessor: "record", title: "W–L–OTL", textAlign: "right", render: (r) => <span className="num">{r.record}</span> },
          { accessor: "pts", title: "PTS", sortable: true, textAlign: "right" },
          { accessor: "proj", title: "Proj PTS", sortable: true, textAlign: "right", render: (r) => <span className="num">{r.proj == null ? "–" : Math.round(r.proj)}</span> },
          { accessor: "po", title: "Playoffs", sortable: true, textAlign: "right", render: (r) => <span className="num">{odds(r.po)}</span> },
          { accessor: "cup", title: "Cup", sortable: true, textAlign: "right", render: (r) => <span className="num">{odds(r.cup)}</span> },
        ], tipsFrom(guide))} />
      <ColumnGuide terms={guide} />
        </>
      )}
      <div id="real-or-grey" style={{ scrollMarginTop: 72 }}>
        <Stack gap={6}>
          <Answer kicker="Real or grey? · 5v5 chances"
            title={`${winning.length} ${winning.length === 1 ? "team clearly wins" : "teams clearly win"} the 5v5 chances; ${losing.length} clearly ${losing.length === 1 ? "loses" : "lose"} them.`}
            sub={`The other ${even.length} are still in the grey area.${group !== "NHL" ? ` Showing ${group}.` : ""}`} />
          <TeamRows groups={[
            { label: "Clearly winning the chances", rows: winning, empty: "None yet." },
            { label: "Clearly losing the chances", rows: losing, empty: "None yet." },
          ]} />
          {even.length > 0 && (
            <div className="panel rows">
              <div className="rows-group"><b>Grey area</b> <span>can't tell from 50% yet, best first</span></div>
              <div className="chip-wrap">
                {even.map((t) => (
                  <Link key={t.code} to={`/teams/${t.code}`} className="chip-link" aria-label={`${t.name}: 5v5 xG share ${((t.xg.share ?? 0) * 100).toFixed(1)}%`}>
                    <TeamChip code={t.code} home /> <span className="num">{((t.xg.share ?? 0) * 100).toFixed(1)}%</span>
                  </Link>
                ))}
              </div>
            </div>
          )}
          <KeyLine items={[[<Glyph kind="range" />, `share of 5v5 expected goals, ${getLevel()}% range; centre line = 50%`]]} />
        </Stack>
      </div>
    </Stack>
  );
}

function PageTitleBlock({ season, last }: { season: number; last: string }) {
  return (
    <div className="prose">
      <Title order={1}>Teams</Title>
      <Text c="dimmed" size="sm">{seasonLabel(season)}, through {niceDate(last, false)}. Tap a team for its page; <Anchor component={Link} to="/outlook" size="sm">season outlook</Anchor> has every team's odds.</Text>
    </div>
  );
}
