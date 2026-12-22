import NotFound from "./NotFound";
// PWHL preview pages. Same shell, tables, bars, colour key and wording as the NHL pages, with separate data.
import { ActionIcon, Anchor, Button, Group, Select, SegmentedControl, Stack, Switch, Table, Text, TextInput, Title } from "@mantine/core";
import { IconDownload, IconSearch, IconX } from "@tabler/icons-react";
import { DataTable, type DataTableSortStatus } from "mantine-datatable";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router";
import { ColumnGuide, type Term } from "../components/Guide";
import { Answer, EloRows, Glyph, KeyLine, ResultList, SlateList, CLEAR_FAVOURITE } from "../components/Answer";
import { gameVerdict, type NightGame } from "../lib/overview";
import { getLevel } from "../lib/confidence";
import { withTips } from "../components/HeadTip";
import { Loading } from "../components/States";
import { TeamChip, TeamStripe } from "../components/TeamStripe";
import { VerdictBar } from "../components/VerdictBar";
import { niceDate, pct, Signed, useConfidence, z } from "../format";
import { strength } from "../lib/confidence";
import { tipsFrom } from "../lib/glossary";
import { CLEAR_WORDS } from "../lib/overview";
import { call, getPwhlTeam, rate, season, setPwhlTeam, subscribePwhlTeam, teamCall, teamMargin, usePwhl, type Pwhl, type PwhlGame, type PwhlPlayer, type PwhlTeam } from "../lib/pwhl";

/** "last season (2025-26)" while the share still comes from the previous season, else just the season. */
export const xgWhen = (d: Pwhl) => d.xg_season < d.current_season ? `last season (${season(d.xg_season)})` : `${season(d.xg_season)}`;
const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
export const shortSeason = (d: Pwhl) => `The season is only 30 games, so a team gets an expected-goal share after just ${d.min_games} games. That is early: expect wide ranges and plenty of grey.`;
export const UNSTABLE = "We build on an undocumented API and data that can change or contain errors. The ranges don't show that extra uncertainty.";

export function downloadCsv(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function Page({ children }: { children: (d: Pwhl) => ReactNode }) {
  const d = usePwhl();
  useConfidence();   // redraw when the reader changes the level
  if (d.error) return <NotFound />;   // no data file: the PWHL side isn't published
  return d.data ? <Stack gap="md">{children(d.data)}</Stack> : <Loading />;
}

export const Head = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="prose"><Title order={1}>{title}</Title><Text c="dimmed" size="sm">{children}</Text></div>
);

export const Note = () => <Text size="xs" c="dimmed" className="prose"><b>Early days.</b> {UNSTABLE}</Text>;

export const Chip = ({ code }: { code: string }) => <TeamChip pwhl code={code} />;

export function TeamBar({ t }: { t: PwhlTeam }) {
  if (t.share == null) return <span className="num">–</span>;
  const cls = teamCall(t);
  return <VerdictBar v={t.share - 0.5} margin={teamMargin(t.se!, t.gp)} span={0.12} cls={cls} text={<span className={`num ${cls}`}>{pct(t.share)}</span>}
    label={`xG share ${pct(t.share)} against 50%`} />;
}

function Counts({ teams }: { teams: PwhlTeam[] }) {
  const level = useConfidence();
  const s = strength(level).toLowerCase();
  const rated = teams.filter((t) => t.share != null);
  const groups = [["bad", `${s} worse`], ["even", "can't tell yet"], ["good", `${s} better`]] as const;
  return (
    <div className="panel play-counts">
      <Text fw={600} ff="heading">xG share, {rated.length} teams</Text>
      <div className="play-bar" aria-hidden="true">
        {groups.map(([v]) => { const n = rated.filter((t) => teamCall(t) === v).length;
          return n ? <span key={v} className={`play-part ${v}`} style={{ flexGrow: n }}><span /></span> : null; })}
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 4 }}>
        {groups.map(([v, label]) => <span key={v} className={`play-label ${v}`}><b>{rated.filter((t) => teamCall(t) === v).length}</b> {label}</span>)}
      </div>
    </div>
  );
}

/** One night of results as rows, with the night's answer. */
export function Night({ date, games, more }: { date: string; games: PwhlGame[]; more?: boolean }) {
  const rows = games.map(pwhlNight);
  const carried = rows.filter((g) => g.verdict === "earned").length, against = rows.filter((g) => g.verdict === "stole").length;
  return (
    <Stack gap={6}>
      <Answer small kicker={`${more ? "Latest games · " : ""}${niceDate(date, false)}`} to={more ? "/pwhl/games" : undefined} more="All games"
        title={carried + against === 0 ? `${rows.length === 1 ? "Close" : `All ${rows.length} close`} on the chances.` : `${carried} ${carried === 1 ? "winner" : "winners"} carried the play; ${against} won against it.`} />
      <ResultList games={rows} pwhl />
    </Stack>
  );
}
export function UpcomingRows({ games }: { games: Pwhl["schedule"] }) {
  if (!games.length) return null;
  const rows = games.map((g) => ({ id: `${g.date}-${g.home}`, away: g.away, home: g.home, awayChance: 1 - g.home_chance, projected: false }));
  const days = [...new Set(games.map((g) => g.date))];
  return (
    <Stack gap={6}>
      {days.map((d) => (
        <div key={d}>
          <div className="day-head">{niceDate(d, false)}</div>
          <SlateList pwhl games={rows.filter((r) => r.id.startsWith(d))} />
        </div>
      ))}
    </Stack>
  );
}
function FullSchedule({ games }: { games: Pwhl["schedule"] }) {
  const [all, setAll] = useState(false);
  const first = games.slice(0, 6);
  return (
    <Stack gap={6}>
      <Answer small kicker="Coming up" title={`${games.length} games left on the schedule.`} sub="Chances from ELO and home ice only: no lineups yet." />
      <UpcomingRows games={all ? games : first} />
      {games.length > 6 && <Button variant="default" size="xs" onClick={() => setAll(!all)} w="fit-content">{all ? "Show fewer" : `Show all ${games.length} upcoming games`}</Button>}
      <SlateKey />
    </Stack>
  );
}
export const CardKey = () => null;
/** A PWHL game as the NHL pages' game row. */
export function pwhlNight(g: PwhlGame): NightGame {
  const homeWon = g.home_goals > g.away_goals;
  return { id: g.id, date: g.date, away: g.away, home: g.home, awayName: g.away, homeName: g.home, awayGoals: g.away_goals, homeGoals: g.home_goals,
    extra: g.extra ?? "", awayXg: g.away_xg, homeXg: g.home_xg, winner: homeWon ? g.home : g.away, loser: homeWon ? g.away : g.home,
    winnerChance: homeWon ? g.home_chance : 1 - g.home_chance, verdict: homeWon ? gameVerdict(g.home_xg, g.away_xg) : gameVerdict(g.away_xg, g.home_xg) };
}
export const GameKey = () => <KeyLine items={[["xG", "expected goals: the chances each side made (shots on goal; empty nets left out)"], ["Carried play", `wins ${CLEAR_WORDS}+ replays of those chances`], ["Close", "neither does; most games"]]} />;
export const SlateKey = () => <KeyLine items={[["Bar", "win chance from ELO and home ice only"], ["Ink", `clear favourite, ${CLEAR_FAVOURITE}%+`]]} />;
export const nights = (games: PwhlGame[]) => [...new Set(games.map((g) => g.date))].map((date) => ({ date, games: games.filter((g) => g.date === date) }));

function TeamPicker({ teams, value, size = "sm" }: { teams: PwhlTeam[]; value: string | null; size?: "xs" | "sm" }) {
  return (
    <Select aria-label="Your team" placeholder="Pick your team" size={size} w={220} searchable value={value}
      data={[...teams].sort((a, b) => a.name.localeCompare(b.name)).map((t) => ({ value: t.code, label: t.name }))}
      onChange={(v) => setPwhlTeam(v)} comboboxProps={{ withinPortal: true }} />
  );
}

function YourTeam({ d, t }: { d: Pwhl; t: PwhlTeam }) {
  const mine = d.games.filter((g) => g.home === t.code || g.away === t.code);   // newest first
  const result = (g: PwhlGame) => {
    const home = g.home === t.code;
    const gf = home ? g.home_goals : g.away_goals, ga = home ? g.away_goals : g.home_goals;
    return { home, gf, ga, won: gf > ga, opp: home ? g.away : g.home, chance: home ? g.home_chance : 1 - g.home_chance };
  };
  const reg = mine.filter((g) => g.regular).map((g) => ({ ...result(g), extra: g.extra }));
  const w = reg.filter((r) => r.won && !r.extra).length, otw = reg.filter((r) => r.won && r.extra).length;
  const otl = reg.filter((r) => !r.won && r.extra).length, l = reg.length - w - otw - otl;
  const last = mine[0] && result(mine[0]);
  const rank = 1 + d.teams.filter((x) => x.elo > t.elo).length;
  const cls = teamCall(t);
  return (
    <div className="panel your-team">
      <Group justify="space-between" wrap="wrap" gap="xs">
        <Group gap={8} align="baseline" wrap="nowrap">
          <Text size="xs" c="dimmed" tt="uppercase" fw={600} style={{ letterSpacing: "0.06em" }}>Your team</Text>
          <span><TeamStripe pwhl code={t.code} h={22} /><Anchor component={Link} to={`/pwhl/teams/${t.code}`} fw={700} ff="heading" size="lg">{t.name}</Anchor></span>
        </Group>
        <Group gap={6} wrap="nowrap">
          <TeamPicker teams={d.teams} value={t.code} size="xs" />
          <ActionIcon variant="subtle" color="gray" aria-label="Stop following this team" onClick={() => setPwhlTeam(null)}><IconX size={16} /></ActionIcon>
        </Group>
      </Group>
      <Text size="sm" mt={6} className="num" style={{ whiteSpace: "normal" }}>
        <b>ELO {t.elo}</b> (#{rank} of {d.teams.length}) · {w}-{otw}-{otl}-{l}, {3 * w + 2 * otw + otl} pts
        {last && <> · last: {last.won ? "won" : "lost"} {last.gf}–{last.ga} {last.home ? "vs" : "at"} {last.opp} ({Math.round(last.chance * 100)}% going in)</>}
        {d.odds && <> · playoffs {Math.round((d.odds.rows.find((r) => r.code === t.code)?.playoffs ?? 0) * 100)}% (67% = no information)</>}
      </Text>
      {t.share != null ? (
        <div style={{ marginTop: 12 }}>
          <Text size="sm">{cap(xgWhen(d))} expected-goal share: {cls === "even" ? "still in the grey area" : cls === "good" ? "clearly above 50%" : "clearly below 50%"}</Text>
          <div style={{ width: "fit-content", marginTop: 4 }}><TeamBar t={t} /></div>
        </div>
      ) : <Text size="xs" c="dimmed" mt={12}>{d.xg_season < d.current_season ? "New this season, so no expected-goal share from last season yet." : "Too few games this season for an expected-goal share yet."}</Text>}
    </div>
  );
}

export function PwhlOverview() {
  const mine = useSyncExternalStore(subscribePwhlTeam, getPwhlTeam, () => null);
  return <Page>{(d) => {
    const t = d.teams.find((x) => x.code === mine);
    const night = nights(d.games)[0];
    return (
      <>
        <div className="hero">
          <Title order={1} className="hero-title">PWHL: early days</Title>
          <Text size="sm" mt={6} className="prose">A short history and big roster changes: treat these as first looks. {UNSTABLE}</Text>
        </div>
        {(() => {
          const rated = d.teams.filter((x) => x.share != null);
          const n = (v: string) => rated.filter((x) => teamCall(x) === v).length;
          return (
            <Stack gap={6}>
              <Answer kicker={`Real or grey? · ${xgWhen(d)} chances`}
                title={`${n("good")} ${n("good") === 1 ? "team clearly wins" : "teams clearly win"} the chances; ${n("bad")} clearly ${n("bad") === 1 ? "loses" : "lose"} them.`}
                sub={`The other ${n("even")} are still in the grey area. ${d.xg_season < d.current_season ? `Last season's chances; this season is too young to rate. Games through ${niceDate(d.through, false)}.` : `Through ${niceDate(d.through, false)}.`}`} />
              <Counts teams={d.teams} />
              <Text size="xs" c="dimmed">{shortSeason(d)}</Text>
            </Stack>
          );
        })()}
        {t ? <YourTeam d={d} t={t} /> : (
          <Group gap="sm" wrap="wrap">
            <Text size="sm" fw={500}>Follow your team:</Text>
            <TeamPicker teams={d.teams} value={null} />
          </Group>
        )}
        <div className="home-pair">
          {night && <Stack gap={6}><Night {...night} more /><GameKey /></Stack>}
          {d.schedule.length > 0 && (
            <Stack gap={6}>
              <Answer small kicker={`Next up · ${niceDate(d.schedule[0].date, false)}`} title={(() => {
                const next = d.schedule.filter((g) => g.date === d.schedule[0].date);
                const clear = next.filter((g) => Math.abs(g.home_chance - 0.5) * 100 >= CLEAR_FAVOURITE - 50).length;
                return clear === 0 ? "No clear favourite." : `${clear} of ${next.length} ${next.length === 1 ? "game has" : "games have"} a clear favourite.`;
              })()} />
              <UpcomingRows games={d.schedule.filter((g) => g.date === d.schedule[0].date)} />
              <SlateKey />
            </Stack>
          )}
        </div>
      </>
    );
  }}</Page>;
}

const MINS = { skaters: [0, 20, 40, 60, 100, 150, 200], goalies: [0, 50, 100, 200, 400, 800] };
const DEFAULT_MIN = { skaters: { all: 0, one: 0 }, goalies: { all: 0, one: 0 } };   // everyone listed for now

function Players({ kind }: { kind: "skaters" | "goalies" }) {
  const [sort, setSort] = useState<DataTableSortStatus<PwhlPlayer>>({ columnAccessor: "rating", direction: "desc" });
  const [params, setParams] = useSearchParams();
  const set = (next: Record<string, string | null>) => setParams((p) => {
    for (const [k, v] of Object.entries(next)) if (v) p.set(k, v); else p.delete(k);
    return p;
  }, { replace: true });
  const goalie = kind === "goalies";
  return <Page>{(d) => {
    const years = [...new Set(d[kind].flatMap((p) => Object.keys(p.by).map(Number)))].sort((a, b) => b - a);
    // this season unless the reader picks another, or all of them
    const asked = params.get("season");
    const year = asked === "all" ? null : years.find((y) => String(y) === asked) ?? years.find((y) => y === d.current_season) ?? null;
    const pos = params.get("pos") ?? "all", team = params.get("team"), q = params.get("q") ?? "";
    const rookies = params.get("rookie") === "1";
    const auto = DEFAULT_MIN[kind][year == null ? "all" : "one"];
    const min = params.get("min") != null ? Number(params.get("min")) : auto;
    // a rookie is in her first season here; the league's first season would make everyone one
    const debut = year ?? d.current_season;
    const canRookie = debut > Math.min(...years);
    const all = rate(d, kind, year);
    const needle = q.trim().toLowerCase();
    const k = sort.columnAccessor as keyof PwhlPlayer, dir = sort.direction === "asc" ? 1 : -1;
    const rows = all.filter((r) => r.shots >= min && (pos === "all" || r.pos === pos) && (!team || r.team === team)
      && (!rookies || !canRookie || r.first === debut) && (!needle || `${r.name} ${r.former ?? ""}`.toLowerCase().includes(needle)))
      .sort((a, b) => (a[k]! < b[k]! ? -1 : a[k]! > b[k]! ? 1 : 0) * dir);
    const clear = rows.filter((r) => call(r.rating, r.se) !== "even").length;
    const unit = goalie ? "shots faced" : "shots on goal";
    const guide: Term[] = [
      { term: "Rating", def: `Goals ${goalie ? "saved" : "scored"} above expected per 100 shots on goal, against the average rated ${goalie ? "goalie" : "shooter"}. Pulled toward average until there's enough evidence. Grey when its range at the chosen confidence level (90% by default) still includes average.` },
      { term: "Own record", def: "How much of the rating comes from the player's own shots; the rest is the average." },
      { term: goalie ? "GA, xGA" : "G, xG", def: goalie ? "Goals allowed, and the goals an average goalie would allow on the same shots on goal." : "Goals, and the goals an average shooter would score from the same shots on goal." },
      { term: "Shots", def: `Shots on goal in the chosen seasons. Empty-net shots left out; the feed has no missed shots. The minimum ${unit} decides who is listed, not how anyone is rated.` },
      ...(goalie ? [] : [{ term: "Rookies", def: "First season in this data. Not offered for 2023-24, the league's first season." }]),
    ];
    const csv = () => downloadCsv(`pwhl_${kind}_${year ? season(year) : "all"}.csv`, [
      "name,team,position,shots,goals,xg,rating,margin,own",
      ...rows.map((r) => [`"${r.name}"`, r.team, r.pos, r.shots, r.goals, r.xg.toFixed(2), r.rating.toFixed(3), (z() * r.se).toFixed(3), r.own.toFixed(3)].join(",")),
    ].join("\n"));
    return (
      <>
        <Head title={goalie ? "Goalies" : "Skaters"}>
          {goalie ? "Few goalies qualify, and we can't yet say how well these hold up." : "Shooting only: results have barely repeated between seasons, and on-ice impact isn't rated yet."}
        </Head>
        <Note />
        <Group gap="sm" wrap="wrap">
          <Select aria-label="Season" w={150} allowDeselect={false} value={year == null ? "all" : String(year)}
            data={[{ value: "all", label: "All seasons" }, ...years.map((y) => ({ value: String(y), label: season(y) }))]}
            onChange={(v) => set({ season: v === String(d.current_season) ? null : v, min: null })} />
          {!goalie && (
            <SegmentedControl value={pos} onChange={(v) => set({ pos: v === "all" ? null : v })}
              data={[{ value: "all", label: "All" }, { value: "F", label: "Forwards" }, { value: "D", label: "Defence" }]} />
          )}
          {!goalie && <Switch size="sm" label="Rookies" checked={rookies && canRookie} disabled={!canRookie} onChange={(e) => set({ rookie: e.currentTarget.checked ? "1" : null })} />}
          <Select aria-label="Team" placeholder="All teams" w={130} clearable searchable value={team}
            data={[...new Set(all.map((r) => r.team))].sort()} onChange={(v) => set({ team: v })} />
          <Select aria-label={`Minimum ${unit}`} w={190} allowDeselect={false} value={String(min)}
            data={MINS[kind].map((m) => ({ value: String(m), label: m === 0 ? "Any shots" : `${m}+ ${goalie ? "faced" : "shots"}` }))}
            onChange={(v) => set({ min: Number(v) === auto ? null : v })} />
          <TextInput placeholder="Player" aria-label="Search players" leftSection={<IconSearch size={16} />}
            value={q} onChange={(e) => set({ q: e.currentTarget.value || null })} w={{ base: "100%", xs: 200 }} />
        </Group>
        <Group gap="md" wrap="wrap" justify="flex-end">
          <Button size="xs" variant="default" leftSection={<IconDownload size={14} />} onClick={csv} disabled={!rows.length}>CSV</Button>
        </Group>
        <Answer small kicker={`${rows.length} ${goalie ? "goalies" : "skaters"} · ${min ? `${min}+ ${unit}` : "any shots"} · ${year ? season(year) : "all seasons"}`}
          title={clear === 0 ? `None clearly ${goalie ? "saves" : "scores"} more or less than expected yet.` : `${clear} clearly ${goalie ? "save" : "score"} more or less than expected; the rest are in the grey area.`}
          sub={`Rating: goals ${goalie ? "saved" : "scored"} above expected per 100 shots on goal.`} />
        <DataTable<PwhlPlayer>
          withTableBorder borderRadius="sm" striped highlightOnHover pinFirstColumn verticalSpacing={6} fz="sm"
          records={rows} sortStatus={sort} onSortStatusChange={setSort} noRecordsText="No one matches these filters" minHeight={rows.length ? undefined : 160}
          columns={withTips([
            { accessor: "name", title: goalie ? "Goalie" : "Skater", sortable: true, width: 140,
              render: (r: PwhlPlayer) => <Anchor component={Link} to={`/pwhl/player/${r.id}`} size="sm">{r.name}</Anchor> },
            { accessor: "rating", title: "Rating", sortable: true, textAlign: "right" as const,
              render: (r: PwhlPlayer) => <VerdictBar v={r.rating} margin={z() * r.se} span={goalie ? 2.5 : 5} cls={call(r.rating, r.se)}
                text={<Signed v={r.rating} digits={1} margin={z() * r.se} />} label={`rating ${r.rating.toFixed(1)} against average`} /> },
            { accessor: "team", title: "Team", sortable: true, render: (r: PwhlPlayer) => <TeamChip pwhl home code={r.team} /> },
            ...(goalie ? [] : [{ accessor: "pos", title: "Pos", sortable: true }]),
            { accessor: "shots", title: "Shots", sortable: true, textAlign: "right" as const },
            { accessor: "goals", title: goalie ? "GA" : "G", sortable: true, textAlign: "right" as const },
            { accessor: "xg", title: goalie ? "xGA" : "xG", sortable: true, textAlign: "right" as const, render: (r: PwhlPlayer) => <span className="num">{r.xg.toFixed(1)}</span> },
            { accessor: "own", title: "Own record", sortable: true, textAlign: "right" as const, render: (r: PwhlPlayer) => <span className="num">{Math.round(r.own * 100)}%</span> },
          ], tipsFrom(guide))}
        />
        <KeyLine items={[[<Glyph kind="range" />, `rating, ${getLevel()}% range; centre line = average`]]} />
        <ColumnGuide terms={guide} />
      </>
    );
  }}</Page>;
}
export const PwhlSkaters = () => <Players key="s" kind="skaters" />;
export const PwhlGoalies = () => <Players key="g" kind="goalies" />;

export function PwhlTeams() {
  const [sort, setSort] = useState<DataTableSortStatus<PwhlTeam>>({ columnAccessor: "elo", direction: "desc" });
  return <Page>{(d) => {
    const k = sort.columnAccessor as keyof PwhlTeam, dir = sort.direction === "asc" ? 1 : -1;
    const rows = [...d.teams].sort((a, b) => { const x = a[k], y = b[k]; return x == null ? 1 : y == null ? -1 : (x < y ? -1 : x > y ? 1 : 0) * dir; });
    const guide: Term[] = [
      { term: "ELO", def: "A running strength rating; 1500 is the starting mark. It moves with results and margins. No range yet, so no colour. Roster moves aren't counted." },
      { term: "xG%", def: `Share of expected goals, all situations, ${season(d.xg_season)} regular season${d.xg_season < d.current_season ? " (last season)" : ""}. Blue or red only when clear of 50% at the chosen confidence level. ${shortSeason(d)} A dash means ${d.xg_season < d.current_season ? "the team didn't play that season" : "too few games so far"}.` },
      { term: "xGF, xGA", def: "Expected goals for and against per game." },
    ];
    return (
      <>
        <Head title="Teams">ELO is results over several seasons; xG share is {xgWhen(d)} only, so they can disagree.</Head>
        <Note />
        {(() => {
          const byElo = [...d.teams].sort((a, b) => b.elo - a.elo);
          return (
            <Stack gap={6}>
              <Answer kicker="ELO ranking" title={`${byElo[0].name} on top at ${byElo[0].elo}, ${byElo[0].elo - byElo[1].elo} ahead of ${byElo[1].code}.`}
                sub="No range yet, so the ratings aren't coloured. Roster moves aren't counted." />
              <EloRows pwhl teams={byElo.map((x, i) => ({ code: x.code, rank: i + 1, elo: x.elo, delta: null, record: x.share != null ? `xG share ${(x.share * 100).toFixed(1)}%` : d.xg_season < d.current_season ? "new: no xG share" : "too few games for xG share", pts: null }))} />
              <KeyLine items={[["Bar", "ELO from 1500"], ["Small", `${xgWhen(d)} xG share`]]} />
            </Stack>
          );
        })()}
        <Title order={3}>xG share and the rest</Title>
        <DataTable<PwhlTeam>
          withTableBorder borderRadius="sm" striped highlightOnHover pinFirstColumn verticalSpacing={6} fz="sm"
          idAccessor="code" records={rows} sortStatus={sort} onSortStatusChange={setSort}
          columns={withTips([
            { accessor: "name", title: "Team", sortable: true, render: (r: PwhlTeam) => <><Text span hiddenFrom="sm"><TeamChip pwhl to code={r.code} /></Text><Text span visibleFrom="sm" size="sm" fw={500}><TeamStripe pwhl code={r.code} /><Anchor component={Link} to={`/pwhl/teams/${r.code}`} size="sm">{r.name}</Anchor></Text></> },
            { accessor: "share", title: "xG%", sortable: true, textAlign: "right" as const, render: (r: PwhlTeam) => <TeamBar t={r} /> },
            { accessor: "elo", title: "ELO", sortable: true, textAlign: "right" as const },
            { accessor: "xgf", title: "xGF", sortable: true, textAlign: "right" as const, render: (r: PwhlTeam) => <span className="num">{r.xgf?.toFixed(1) ?? "–"}</span> },
            { accessor: "xga", title: "xGA", sortable: true, textAlign: "right" as const, render: (r: PwhlTeam) => <span className="num">{r.xga?.toFixed(1) ?? "–"}</span> },
          ], tipsFrom(guide))}
        />
        <ColumnGuide terms={guide} />
      </>
    );
  }}</Page>;
}

export const PwhlGames = () => <Page>{(d) => (
  <>
    <Head title="Games">{season(d.current_season)}, through {niceDate(d.through, false)}.</Head>
    <Note />
    {d.schedule.length ? <FullSchedule games={d.schedule} /> : <Text size="sm" c="dimmed">No upcoming schedule: our data source only has played games.</Text>}
    <Title order={2}>Results</Title>
    {nights(d.games).map((n) => <Night key={n.date} {...n} />)}
    <GameKey />
  </>
)}</Page>;

export const PwhlAccuracy = () => <Page>{(d) => (
  <>
    <Head title="Model accuracy">How the PWHL models did on games and shots they hadn't seen. Log loss: lower is better.</Head>
    <Note />
    <Answer title={d.elo_test.elo < d.elo_test.home_only ? "ELO beats home advantage alone, but only just." : "ELO doesn't yet beat home advantage alone."}
      sub={`Over ${d.elo_test.games} games: ELO ${d.elo_test.elo.toFixed(3)}, home advantage only ${d.elo_test.home_only.toFixed(3)}, coin flip ${d.elo_test.coin.toFixed(3)}. Our xG ${d.xg_test.log_loss.toFixed(3)} against ${d.xg_test.base_log_loss.toFixed(3)} for the league average on every shot.`} />
    <Title order={2}>Win forecasts ({d.elo_test.games} games)</Title>
    <Table withTableBorder fz="sm"><Table.Tbody>
      {[["ELO", d.elo_test.elo], ["Home advantage only", d.elo_test.home_only], ["Coin flip", d.elo_test.coin]].map(([l, v]) =>
        <Table.Tr key={l}><Table.Td>{l}</Table.Td><Table.Td ta="right" className="num">{(v as number).toFixed(3)}</Table.Td></Table.Tr>)}
    </Table.Tbody></Table>
    <Text size="sm" className="prose">ELO's edge over home advantage is small enough that chance could produce it.</Text>
    <Title order={2}>Expected goals ({d.xg_test.shots.toLocaleString("en-US")} shots)</Title>
    <Table withTableBorder fz="sm"><Table.Tbody>
      <Table.Tr><Table.Td>Our xG</Table.Td><Table.Td ta="right" className="num">{d.xg_test.log_loss.toFixed(3)}</Table.Td></Table.Tr>
      <Table.Tr><Table.Td>League average for every shot</Table.Td><Table.Td ta="right" className="num">{d.xg_test.base_log_loss.toFixed(3)}</Table.Td></Table.Tr>
    </Table.Tbody></Table>
  </>
)}</Page>;

export const PwhlAbout = () => <Page>{() => (
  <>
    <Head title="About the numbers">What the PWHL numbers mean, and what they can't tell you yet.</Head>
    <Note />
    <Title order={2}>Blue, red and grey</Title>
    <Text className="prose">Blue means clearly better than average, red clearly worse, and grey that we can't tell. Grey doesn't mean average: it means there isn't enough to go on. Team colours only say who is who, and one game is never coloured blue or red.</Text>
    <Title order={2}>Expected goals (xG)</Title>
    <Text className="prose">The chance that a shot on goal like this one scores, from where and how it was taken. Adding them up shows who had the better chances, which isn't always who won. Missed and blocked shots aren't counted, and neither are empty-net shots.</Text>
    <Title order={2}>Players</Title>
    <Text className="prose">Shooters are rated on goals above what their shots were expected to produce, goalies on goals saved above it, per 100 shots on goal. With few shots, a rating is pulled toward average. These measure finishing and stopping only, not passing, defence or anything else away from the shot.</Text>
    <Title order={2}>Teams and playoff odds</Title>
    <Text className="prose">ELO moves with results and starts each season partway back to average. It doesn't know who changed teams. Playoff odds play out the rest of the schedule many times; when we tested past seasons, they only became useful around halfway.</Text>
    <Title order={2}>What's missing</Title>
    <Text className="prose">No on-ice impact, lineups, injuries, game previews or awards: the data we have can't support them. The league is young, seasons are short and rosters have changed a lot, so expect wide ranges and plenty of grey.</Text>
    <Text className="prose">More detail: <Anchor component={Link} to="/pwhl/model">how the model works</Anchor>.</Text>
  </>
)}</Page>;

export const PwhlModel = () => <Page>{() => (
  <>
    <Head title="How the model works">The PWHL side is a smaller, earlier version of the NHL model.</Head>
    <Title order={2}>The data, and why to be careful</Title>
    <Text className="prose">
      The league has no documented public API. We use SportsDataverse's copy of the HockeyTech feed behind the league's website.
      Its fields can change without notice and it can contain errors: for example, that copy's lists of who was on the ice
      don't match the official goal records, so we don't use them or rate on-ice impact. {UNSTABLE}
    </Text>
    <Title order={2}>Team ELO</Title>
    <Text className="prose">NHL-like settings: K 6, 30 points of home ice, a third of the way back to 1500 each season, an overtime or shootout win counts as three quarters. Unlike the NHL model, no shot or lineup layer: shots made no measurable difference to forecasts.</Text>
    <Title order={2}>Expected goals</Title>
    <Text className="prose">A logistic model of shots on goal using distance, angle, shot type, rebounds and skater advantage. No missed shots (the feed has none) and no empty-net shots.</Text>
    <Title order={2}>Skaters and goalies</Title>
    <Text className="prose">Goals above or saved above expected, pulled toward the average rated player. Ranges leave out error in the xG model, so treat them as a little narrow.</Text>
  </>
)}</Page>;
