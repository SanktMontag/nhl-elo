// The NHL Teams page on PWHL data: ELO ranking, full table, then real or grey.
import { Anchor, Button, Select, Stack, Text, Title } from "@mantine/core";
import { DataTable, type DataTableSortStatus } from "mantine-datatable";
import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import { Answer, EloRows, Glyph, KeyLine, TeamRows } from "../components/Answer";
import { ColumnGuide, type Term } from "../components/Guide";
import { withTips } from "../components/HeadTip";
import { TeamChip, TeamStripe } from "../components/TeamStripe";
import { niceDate } from "../format";
import { getLevel } from "../lib/confidence";
import { tipsFrom } from "../lib/glossary";
import { season, type Pwhl, type PwhlTeam } from "../lib/pwhl";
import { pwhlRealOrGrey, record } from "../lib/pwhlTeams";
import { Note, Page, shortSeason, TeamBar, xgWhen } from "./Pwhl";

interface Row { code: string; name: string; conf: string; rank: number; elo: number; delta: number | null; gp: number; record: string; pts: number; share: number | null; xgf: number | null; xga: number | null; proj: number | null; po: number | null; team: PwhlTeam }
const signed = (v: number) => (v > 0 ? `+${v}` : v < 0 ? `−${-v}` : "±0");

function Body({ d }: { d: Pwhl }) {
  const [params, setParams] = useSearchParams();
  const [table, setTable] = useState(params.has("sort"));
  const set = (patch: Record<string, string | null>) => setParams((p) => { for (const [k, v] of Object.entries(patch)) if (v == null) p.delete(k); else p.set(k, v); return p; }, { replace: true });
  const group = params.get("group") ?? "PWHL";
  const sort: DataTableSortStatus<Row> = { columnAccessor: params.get("sort") ?? "elo", direction: params.get("dir") === "asc" ? "asc" : "desc" };
  const all = [...d.teams].sort((a, b) => b.elo - a.elo).map((t, i): Row => {
    const s = t.seasons[d.current_season], o = d.odds?.rows.find((r) => r.code === t.code), [w, otw, otl] = s?.record ?? [0, 0, 0];
    return { code: t.code, name: t.name, conf: o?.conference ?? "", rank: i + 1, elo: t.elo, delta: t.start == null ? null : t.elo - t.start, gp: s?.gp ?? 0, record: record(d, t.code), pts: 3 * w + 2 * otw + otl,
      share: t.share, xgf: t.xgf, xga: t.xga, proj: o?.mean ?? null, po: o?.playoffs ?? null, team: t };
  });
  const keep = (c: string) => group === "PWHL" || c === group, top = all.filter((r) => keep(r.conf));
  const k = sort.columnAccessor as keyof Row, dir = sort.direction === "asc" ? 1 : -1;
  const shown = [...top].sort((a, b) => { const x = a[k], y = b[k]; return x == null ? 1 : y == null ? -1 : (x < y ? -1 : x > y ? 1 : 0) * dir; });
  const rog = pwhlRealOrGrey(d), teams = (rog?.teams ?? []).filter((t) => top.some((r) => r.code === t.code)).sort((a, b) => b.xg.share! - a.xg.share!);
  const of = (v: string) => teams.filter((t) => t.verdict === v), winning = of("good"), losing = of("bad"), even = of("even");
  const guide: Term[] = [
    { term: "ELO", def: "A running strength rating; 1500 is the starting mark. It moves with results and margins. No range yet, so no colour. Roster moves and lineups aren't counted." },
    { term: "Season +/−", def: "Change since the start of the season (each team starts pulled a third of the way back toward 1500)." },
    { term: "Record, PTS", def: "Regulation wins, overtime wins, overtime losses, regulation losses; 3, 2, 1 and 0 points." },
    { term: "xG%", def: `Share of expected goals, all situations, ${xgWhen(d)}. Blue or red only when clear of 50% at the chosen confidence level. ${shortSeason(d)}` },
    { term: "xGF, xGA", def: "Expected goals for and against per game." },
    { term: "Proj PTS, Playoffs", def: `Average final points, and the share of ${d.odds?.sims.toLocaleString("en-US") ?? ""} simulated seasons in the top four of six.` },
  ];
  return (
    <>
      <div className="prose">
        <Title order={1}>Teams</Title>
        <Text c="dimmed" size="sm">{season(d.current_season)}, through {niceDate(d.through, false)}. Tap a team for its page; <Anchor component={Link} to="/pwhl/outlook" size="sm">season outlook</Anchor> has every team's odds.</Text>
      </div>
      <Note />
      <Select aria-label="Show" w={150} allowDeselect={false} value={group} data={["PWHL", ...[...new Set(all.map((r) => r.conf).filter(Boolean))].sort()]} onChange={(v) => set({ group: v === "PWHL" ? null : v })} />
      {top.length > 1 && (
        <Stack gap={6}>
          <Answer kicker={`ELO ranking · ${group === "PWHL" ? "the league" : group}`} to="/pwhl/outlook" more="Playoff odds"
            title={`${top[0].name} on top at ${top[0].elo}, ${top[0].elo - top[1].elo} ahead of ${top[1].code}.`}
            sub={`${top.filter((t) => t.elo >= 1500).length} of ${top.length} are at 1500 or better. 100 ELO points make a team about a 64% favourite. Roster moves and lineups aren't counted.`} />
          <EloRows pwhl teams={top.map((t) => ({ code: t.code, rank: t.rank, elo: t.elo, delta: t.delta, record: t.record, pts: t.pts }))} />
          <KeyLine items={[["Bar", "ELO from 1500, where every team started"], ["Small number", "change this season"]]} />
          {!table && <Button variant="default" size="xs" style={{ alignSelf: "flex-start" }} onClick={() => setTable(true)}>Full table: sort by points, odds and more</Button>}
        </Stack>
      )}
      {table && (
        <>
          <DataTable<Row> withTableBorder borderRadius="sm" striped highlightOnHover pinFirstColumn verticalSpacing={6} fz="sm" idAccessor="code" records={shown} sortStatus={sort}
            onSortStatusChange={(s) => set({ sort: s.columnAccessor === "elo" ? null : String(s.columnAccessor), dir: s.direction === "desc" ? null : s.direction })}
            columns={withTips([
              { accessor: "name", title: "Team", sortable: true, render: (r) => <><Text span hiddenFrom="sm"><TeamChip to code={r.code} /></Text><Text span visibleFrom="sm" size="sm" style={{ whiteSpace: "nowrap" }}><TeamStripe pwhl code={r.code} /><Anchor component={Link} to={`/pwhl/teams/${r.code}`} size="sm" fw={500}>{r.name}</Anchor></Text></> },
              { accessor: "share", title: "xG%", sortable: true, textAlign: "right", render: (r) => <TeamBar t={r.team} /> },
              { accessor: "conf", title: "Conference", sortable: true },
              { accessor: "elo", title: "ELO", sortable: true, textAlign: "right" },
              { accessor: "rank", title: "Rank", sortable: true, textAlign: "right", render: (r) => <span className="num">#{r.rank}</span> },
              { accessor: "delta", title: "Season +/−", sortable: true, textAlign: "right", render: (r) => <span className="num">{r.delta == null ? "–" : signed(r.delta)}</span> },
              { accessor: "record", title: "Record", textAlign: "right", render: (r) => <span className="num" style={{ whiteSpace: "nowrap" }}>{r.record}</span> },
              { accessor: "pts", title: "PTS", sortable: true, textAlign: "right" },
              { accessor: "xgf", title: "xGF", sortable: true, textAlign: "right", render: (r) => <span className="num">{r.xgf?.toFixed(1) ?? "–"}</span> },
              { accessor: "xga", title: "xGA", sortable: true, textAlign: "right", render: (r) => <span className="num">{r.xga?.toFixed(1) ?? "–"}</span> },
              { accessor: "proj", title: "Proj PTS", sortable: true, textAlign: "right", render: (r) => <span className="num">{r.proj == null ? "–" : Math.round(r.proj)}</span> },
              { accessor: "po", title: "Playoffs", sortable: true, textAlign: "right", render: (r) => <span className="num">{r.po == null ? "–" : `${Math.round(r.po * 100)}%`}</span> },
            ], tipsFrom(guide))} />
          <ColumnGuide terms={guide} />
        </>
      )}
      {rog ? (
        <Stack gap={6} id="real-or-grey" style={{ scrollMarginTop: 72 }}>
          <Answer kicker="Real or grey? · chances"
            title={`${winning.length || "No"} ${winning.length === 1 ? "team clearly wins" : "teams clearly win"} the chances; ${losing.length || "none"} clearly ${losing.length === 1 ? "loses" : "lose"} them.`}
            sub={`${even.length === teams.length ? `All ${even.length}` : `The other ${even.length}`} are still in the grey area.${group !== "PWHL" ? ` Showing ${group}.` : ""}`} />
          {winning.length + losing.length > 0 && <TeamRows groups={[{ label: "Clearly winning the chances", rows: winning, empty: "None yet." }, { label: "Clearly losing the chances", rows: losing, empty: "None yet." }]} />}
          {even.length > 0 && (
            <div className="panel rows">
              <div className="rows-group"><b>Grey area</b> <span>can't tell from 50% yet, best first</span></div>
              <div className="chip-wrap">{even.map((t) => <Link key={t.code} to={`/pwhl/teams/${t.code}`} className="chip-link" aria-label={`${t.name}: xG share ${(t.xg.share! * 100).toFixed(1)}%`}><TeamChip code={t.code} home /> <span className="num">{(t.xg.share! * 100).toFixed(1)}%</span></Link>)}</div>
            </div>
          )}
          <KeyLine items={[[<Glyph kind="range" />, `share of expected goals, ${getLevel()}% range; centre line = 50%`]]} />
        </Stack>
      ) : <Text size="sm" c="dimmed">This season's shares of the chances need {d.min_games} games a team.</Text>}
    </>
  );
}
export const PwhlTeams = () => <Page>{(d) => <Body d={d} />}</Page>;
