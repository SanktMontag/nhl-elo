import { Anchor, Button, Group, SegmentedControl, Stack, Text } from "@mantine/core";
import { DataTable, type DataTableSortStatus } from "mantine-datatable";
import { useMemo, useState } from "react";
import { Link } from "react-router";
import { loadCsv, seasonLabel, useLoad, useMeta, type PlayerInfo, type RatingRow } from "../data";
import { fmt, Signed, z } from "../format";
import { getLevel } from "../lib/confidence";
import { franchiseLeaders, pickLeaders, sortLeaders, type FranchiseRow, type GameLine, type Leader, type LeaderKey } from "../lib/franchiseLeaders";
import { posLabel } from "../lib/position";
import type { EloTeam } from "../lib/teams";
import { Answer } from "./Answer";
import { withTips } from "./HeadTip";

const TOP = 10;
const FIRST = 20102011;   // the data's first season
const TIPS = new Map([
  ["GP", "Regular-season games with this franchise."],
  ["G", "Goals, all situations."],
  ["A", "Assists, all situations."],
  ["PTS", "Points: goals plus assists, all situations."],
  ["PTS/GP", "Points per game."],
  ["ixG", "Expected goals: what an average shooter would score on his shots."],
  ["G − ixG", "Goals above what an average shooter would score on his shots (penalty-shot goals count, with no ixG). Blue or red only when the gap is bigger than luck alone usually produces."],
  ["Off Impact", "Expected goals he added to the team's attack at 5v5 against an average skater, adjusted for linemates and opponents: each season's rating times his minutes, added up."],
  ["Def Impact", "Expected goals he kept opponents from getting at 5v5 against an average skater, adjusted and added up the same way. Positive: fewer chances against."],
  ["5v5 Impact", "Off Impact plus Def Impact: expected goals added and prevented at 5v5 against an average skater."],
]);
/** Franchises that moved inside the data: their earlier home counts too, as in Franchise history. */
const MOVED: Record<string, string> = { UTA: " Counts Phoenix and Arizona too.", WPG: " Counts 2010-11 in Atlanta too." };
const nextSeason = (s: number) => s + 10001;
const years = (r: Leader) => `${Math.floor(r.first / 10000)}–${r.here ? "now" : String(r.last % 100).padStart(2, "0")}`;

/** Every skater's totals with the franchise since 2010-11, sortable (follows relocations and renames, like Franchise history). */
export function FranchiseLeaders({ code, roster }: { code: string; roster: Set<number> }) {
  const meta = useMeta();
  const current = meta.data?.current_season;
  const d = useLoad(`franchise-leaders-${code}-${current}`, async () => {
    if (!current) return null;
    const [teams, ratings, info] = await Promise.all([loadCsv<EloTeam>("elo_ratings.csv"), loadCsv<RatingRow>("ratings.csv"), loadCsv<PlayerInfo>("player_info.csv")]);
    const rows = await loadCsv<FranchiseRow>(`franchise_skaters_${teams.find((t) => t.Abbrev === code)?.franchise}.csv`);
    const later: number[] = [];
    for (let s = nextSeason(rows[0].through); s <= Number(current); s = nextSeason(s)) later.push(s);
    const games = await Promise.all(later.map(async (s): Promise<[number, GameLine[]]> => [s, (await loadCsv<GameLine>(`games_${s}_${code}.csv`)).filter((g) => g.team === code)]));
    return { rows, games, ratings: ratings.filter((r) => r.pos_group === "S"), known: new Set(info.map((p) => p.player_id)) };
  });
  const [sort, setSort] = useState<DataTableSortStatus<Leader>>({ columnAccessor: "pts", direction: "desc" });
  const [pos, setPos] = useState<"all" | "F" | "D">("all");
  const [min, setMin] = useState("82");
  const [all, setAll] = useState(false);
  const leaders = useMemo(() => (d.data ? franchiseLeaders(d.data.rows, d.data.games, d.data.ratings, roster) : []), [d.data, roster]);
  const rows = useMemo(() => sortLeaders(pickLeaders(leaders, pos, Number(min)), sort.columnAccessor as LeaderKey, sort.direction), [leaders, pos, min, sort]);
  if (d.error) return <Text size="sm" c="dimmed">The franchise leaders aren't available right now.</Text>;
  if (!d.data || !leaders.length) return <Text size="sm" c="dimmed">Loading the franchise leaders…</Text>;

  const start = Math.min(...leaders.map((r) => r.first));
  const regulars = pickLeaders(leaders, "all", 82);
  const p = sortLeaders(regulars, "pts", "desc")[0], o = sortLeaders(regulars, "off", "desc")[0];
  const since = start > FIRST ? `Every season since the first, ${seasonLabel(start)}` : "Earlier seasons aren't in our data";
  const impact = (k: "off" | "def" | "net", title: string) => ({
    accessor: k, title, sortable: true, textAlign: "right" as const,
    render: (r: Leader) => {
      const se = r[`${k}_se`];
      return <span style={{ whiteSpace: "nowrap" }}><Signed v={r[k]} digits={1} margin={se == null ? null : z() * se} />
        {se != null && <Text span size="xs" c="dimmed" className="num"> ± {fmt(z() * se, 1)}</Text>}</span>;
    },
  });
  const num = (accessor: LeaderKey, title: string, digits = 0) => ({
    accessor, title, sortable: true, textAlign: "right" as const, render: (r: Leader) => <span className="num">{fmt(r[accessor] as number, digits)}</span>,
  });

  return (
    <Stack gap="sm">
      {p && <Answer small title={`${p.name} leads with ${p.pts} points${start > FIRST ? "" : ` since ${seasonLabel(start)}`}${o?.off == null || o.off <= 0 ? "" : o.player_id === p.player_id ? " and the top Off Impact" : `; ${o.name} has the top Off Impact`}.`}
        sub={`${since}. Regular season, games with this franchise only.${MOVED[code] ?? ""}`} />}
      <Group gap="sm" wrap="wrap">
        <SegmentedControl aria-label="Position" value={pos} onChange={(v) => setPos(v as typeof pos)}
          data={[{ value: "all", label: "All" }, { value: "F", label: "Forwards" }, { value: "D", label: "Defence" }]} />
        <SegmentedControl aria-label="Minimum games" value={min} onChange={setMin}
          data={[{ value: "82", label: "82+ GP" }, { value: "20", label: "20+" }, { value: "1", label: "Everyone" }]} />
      </Group>
      <DataTable<Leader>
        withTableBorder borderRadius="sm" striped highlightOnHover pinFirstColumn verticalSpacing={6} fz="sm"
        idAccessor="player_id" records={all ? rows : rows.slice(0, TOP)} noRecordsText="No skaters match these filters" sortStatus={sort}
        onSortStatusChange={(x) => setSort(x.columnAccessor === sort.columnAccessor ? x : { ...x, direction: x.columnAccessor === "name" ? "asc" : "desc" })}
        columns={withTips<Leader>([
          { accessor: "name", title: "Player", sortable: true, width: 150, render: (r) => <>
            {d.data!.known.has(r.player_id) ? <Anchor component={Link} to={`/player/${r.player_id}`} size="sm" fw={r.here ? 700 : 500}>{r.name}</Anchor> : r.name}
            <Text size="xs" c="dimmed" style={{ whiteSpace: "nowrap" }}>{posLabel(r.pos)} · {years(r)}</Text></> },
          num("gp", "GP"), num("g", "G"), num("a", "A"), num("pts", "PTS"), num("ppg", "PTS/GP", 2), num("ixg", "ixG", 1),
          { accessor: "fin", title: "G − ixG", sortable: true, textAlign: "right", render: (r) => <Signed v={r.fin} digits={1} margin={z() * Math.sqrt(Math.max(r.ixg, 0))} /> },
          impact("off", "Off Impact"), impact("def", "Def Impact"), impact("net", "5v5 Impact"),
        ], TIPS)}
      />
      {rows.length > TOP && <Button variant="default" size="xs" style={{ alignSelf: "flex-start" }} onClick={() => setAll((v) => !v)}>
        {all ? `Show top ${TOP}` : `Show all ${rows.length} skaters`}</Button>}
      <Text size="xs" c="dimmed" className="prose">
        Tap a heading to sort, again to reverse. Bold name: on the team now. Years are the seasons counted here. Impact is in expected goals, with its {getLevel()}% range;
        coloured only when clear of average. It starts in 2011-12 and skips finished seasons under 200 5v5 minutes.
      </Text>
    </Stack>
  );
}
