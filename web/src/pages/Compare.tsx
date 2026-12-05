import { posLabel } from "../lib/position";
import { ActionIcon, Anchor, Group, Select, SimpleGrid, Stack, Text, Title } from "@mantine/core";
import { IconArrowsLeftRight } from "@tabler/icons-react";
import { useMemo } from "react";
import { HeadTip } from "../components/HeadTip";
import { Link, useSearchParams } from "react-router";
import { loadCsv, seasonLabel, useLoad, useMeta, type PlayerInfo, type RatingRow, type SkaterRow } from "../data";
import { mmss, niceDate, useConfidence } from "../format";
import { strength } from "../lib/confidence";
import { ColourKey, ColumnGuide, ConfidencePicker } from "../components/Guide";
import { BAR_GROUPS } from "../components/PercentileBars";
import { LoadError, Loading } from "../components/States";
import { TeamSplits } from "../components/GameStats";
import { GameByGame } from "../components/GameStrip";
import { ContextGuide, ContextPanel } from "../components/ContextPanel";
import {
  defaultMinToi, formatValue, gamesWord, gap, mergeRatings, metric, ordinal, percentiles, posGroup, qualifies, regularWord, typicalEvPerGame, typicalToiPerGame, verdictOf,
  type Percentiles, type Skater,
} from "../lib/skaters";

function age(birth: string | null | undefined, on: string): number | null {
  if (!birth) return null;
  const b = new Date(birth), d = new Date(on);
  let a = d.getFullYear() - b.getFullYear();
  if (d < new Date(d.getFullYear(), b.getMonth(), b.getDate())) a -= 1;
  return a;
}

/** Short names for the bar labels: last names, or full names when they share one (the Hughes brothers). */
function shortNames(a: string, b: string): [string, string] {
  const last = (n: string) => n.split(" ").slice(1).join(" ") || n;
  return last(a) === last(b) ? [a, b] : [last(a), last(b)];
}

function Row({ who, k, r, pct, wins, leans }: { who: string; k: string; r: Skater; pct: Percentiles; wins: boolean; leans: boolean }) {
  const m = metric(k)!;
  const p = pct.get(r.player_id)?.[k];
  const tooFew = m.tooFew?.(r);
  const vd = verdictOf(m, r);
  const cls = vd === "good" || vd === "bad" ? vd : "even";
  const value = formatValue(m, m.get(r));
  const label = (tooFew ? `${who}, ${m.label}: too few minutes to rate` : `${who}, ${m.label} ${value}${p != null ? `, ${ordinal(p)} percentile` : ""}`)
    + (wins ? ", clearly better of the two" : leans ? ", probably better of the two" : "");
  return (
    <div className={wins ? "cmp-row cmp-win" : leans ? "cmp-row cmp-lean" : "cmp-row"} title={label} aria-label={label} role="img">
      <Text fz={12} fw={wins ? 600 : 400} truncate className="cmp-who">{who}</Text>
      <div className="pbar-track" aria-hidden>
        <div className="pbar-mid" />
        {!tooFew && p != null && <div className={`pbar-fill ${cls}`} style={{ width: `${Math.max(p, 1.5)}%` }} />}
      </div>
      <Text fz={12} fw={600} className="num cmp-pct">{tooFew || p == null ? "–" : ordinal(p)}</Text>
      <Text fz={12} className={`num cmp-val ${vd === "none" ? "" : vd}`}>{tooFew ? "too few min" : value}</Text>
    </div>
  );
}

function Block({ k, a, b, names, pct }: { k: string; a: Skater; b: Skater; names: [string, string]; pct: Percentiles }) {
  const m = metric(k)!;
  const g = gap(m, a, b);
  const winner = g?.better === "a" ? names[0] : g?.better === "b" ? names[1] : null;
  return (
    <div className="panel cmp-block">
      <Text fz={13} fw={600} ff="heading"><HeadTip label={m.label} tip={m.def} /></Text>
      <Row who={names[0]} k={k} r={a} pct={pct} wins={g?.better === "a"} leans={g?.lean === "a"} />
      <Row who={names[1]} k={k} r={b} pct={pct} wins={g?.better === "b"} leans={g?.lean === "b"} />
      <Text fz={11} c="dimmed" lh={1.3}>
        {!g ? "No gap to compare"
          : g.better === null ? <>Gap <span className="num">{g.text}</span> (a count, not judged)</>
          : winner ? <>Gap <span className="num">{g.text}</span>: <span className="good">{winner} {strength().toLowerCase()} better</span></>
          : g.lean ? <>Gap <span className="num">{g.text}</span>: {g.lean === "a" ? names[0] : names[1]} probably better, within the margin</>
          : <>Gap <span className="num">{g.text}</span>: can't tell them apart{Number.isFinite(g.margin) ? <> (±<span className="num">{formatValue({ ...m, signed: false, format: m.format === "mult" ? "dec2" : m.format === "pct" ? "pts" : m.format }, g.margin).replace(/^[+−]/, "")}</span>)</> : ""}</>}
      </Text>
    </div>
  );
}

export default function Compare() {
  const meta = useMeta();
  const level = useConfidence();
  const sure = Math.round((1 + level / 100) / 2 * 1000) / 10;   // one-sided chance the leader is truly better
  const [params, setParams] = useSearchParams();
  const a = Number(params.get("a")) || null;
  const b = Number(params.get("b")) || null;
  const season = meta.data ? String(meta.data.current_season) : "";

  const data = useLoad(`compare-${season}`, async () => {
    if (!season) return null;
    const [sk, ratings, info] = await Promise.all([
      loadCsv<SkaterRow>(`skaters_${season}.csv`), loadCsv<RatingRow>("ratings.csv"), loadCsv<PlayerInfo>("player_info.csv"),
    ]);
    return { league: mergeRatings(sk, ratings, meta.data!.seasons[season]?.league_avg?.xgf60_5v5), info: new Map(info.map((p) => [p.player_id, p])) };
  });

  const league = data.data?.league ?? [];
  const minToi = defaultMinToi(meta.data?.seasons[season]?.games ?? 0);
  const pct = useMemo(() => percentiles(league, minToi, undefined, new Set([a ?? 0, b ?? 0])), [league, minToi, a, b]);
  const options = useMemo(() => [...league].sort((x, y) => x.name.localeCompare(y.name))
    .map((r) => ({ value: String(r.player_id), label: `${r.name} (${r.teams}, ${posLabel(r.pos)})` })), [league]);

  if (meta.error || data.error) return <LoadError message={(meta.error ?? data.error)!} />;
  if (!meta.data || !data.data) return <Loading />;

  const A = league.find((r) => r.player_id === a);
  const B = league.find((r) => r.player_id === b);
  const set = (k: "a" | "b", v: string | null) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v); else next.delete(k);
    setParams(next, { replace: true });
  };
  const perGame = (g: "F" | "D") => typicalToiPerGame(league, g);
  const games = (r: Skater) => `${gamesWord(minToi, perGame(posGroup(r.pos)))} for a regular ${regularWord(posGroup(r.pos))}`;
  const evPerGame = typicalEvPerGame(league, A && B && posGroup(A.pos) === posGroup(B.pos) ? posGroup(A.pos) : undefined);
  const pool = (r: Skater) => {
    const g = posGroup(r.pos);
    const n = league.filter((x) => posGroup(x.pos) === g && qualifies(x, minToi)).length;
    return `${n} ${g === "D" ? "defencemen" : "forwards"}`;
  };

  const header = (r: Skater) => {
    const i = data.data!.info.get(r.player_id);
    const yrs = age(i?.birth_date, meta.data!.as_of);
    return (
      <div className="panel" style={{ padding: "8px 10px" }}>
        <Anchor component={Link} to={`/player/${r.player_id}`} fw={600} ff="heading" fz={18}>{r.name}</Anchor>
        <Text size="xs" c="dimmed" className="num">
          {r.teams} · {posLabel(r.pos)}{yrs != null && ` · age ${yrs}`} · {r.gp} GP · {mmss(r.toi / r.gp)} a game
        </Text>
        <Text size="xs" c="dimmed">
          Ranked among {pool(r)} with {minToi}+ min ({games(r)}){!qualifies(r, minToi) && `. He has ${Math.round(r.toi)} minutes in ${r.gp} games: under the minimum, so read his ranks with caution`}
        </Text>
      </div>
    );
  };

  return (
    <Stack gap="md">
      <div>
        <Title order={1}>Compare skaters</Title>
        <Text c="dimmed" size="sm" className="prose">
          Regular season {seasonLabel(season)}, through {niceDate(meta.data.last_game)}. Pick two skaters to see where
          each ranks and whether the gap between them is bigger than the uncertainty.
        </Text>
      </div>
      <ConfidencePicker />

      <Group gap="sm" wrap="wrap" align="flex-end">
        <Select label="First player" placeholder="Search a name" searchable clearable limit={40} w={{ base: "100%", xs: 280 }}
          data={options} value={a ? String(a) : null} onChange={(v) => set("a", v)} nothingFoundMessage="No skater by that name" />
        <ActionIcon variant="subtle" color="gray" size="lg" mb={2} aria-label="Swap the two players" title="Swap"
          onClick={() => { const next = new URLSearchParams(params); if (b) next.set("a", String(b)); else next.delete("a"); if (a) next.set("b", String(a)); else next.delete("b"); setParams(next, { replace: true }); }}>
          <IconArrowsLeftRight size={18} />
        </ActionIcon>
        <Select label="Second player" placeholder="Search a name" searchable clearable limit={40} w={{ base: "100%", xs: 280 }}
          data={options} value={b ? String(b) : null} onChange={(v) => set("b", v)} nothingFoundMessage="No skater by that name" />
      </Group>

      {(a && !A) || (b && !B) ? (
        <Text size="sm">One of these players hasn't played this season. Pick another skater.</Text>
      ) : !A || !B ? (
        <Text size="sm" c="dimmed">Pick two skaters to compare.</Text>
      ) : (() => {
        const names = shortNames(A.name, B.name);
        const gaps = BAR_GROUPS.flatMap((g) => g.keys).map((k) => gap(metric(k)!, A, B)).filter((g) => g && g.better);
        const tally = { a: 0, b: 0, even: 0, la: 0, lb: 0 };
        for (const g of gaps) {
          tally[g!.better as "a" | "b" | "even"] += 1;
          if (g!.lean === "a") tally.la += 1;
          if (g!.lean === "b") tally.lb += 1;
        }
        return (
          <>
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">{header(A)}{header(B)}</SimpleGrid>
            <Text size="sm">
              <b>{strength(level)} better:</b> {names[0]} <span className="num">{tally.a}</span> · {names[1]}{" "}
              <span className="num">{tally.b}</span>.{level > 68 && <> <b>Probably better:</b> {names[0]} <span className="num">{tally.la}</span>{" "}
              · {names[1]} <span className="num">{tally.lb}</span>.</>} <b>Can't tell apart:</b>{" "}
              <span className="num">{tally.even - tally.la - tally.lb}</span>
              <Text span size="xs" c="dimmed"> (of the {gaps.length} stats with a margin; shot counts aren't judged)</Text>
            </Text>
            {posGroup(A.pos) !== posGroup(B.pos) && (
              <Text size="sm" className="prose">
                One is a forward and one a defenceman, so each is ranked within his own position group: the bars compare
                ranks, not like for like.
              </Text>
            )}
            <div>
              <Title order={2} mb={6}>Game by game</Title>
              <GameByGame key={`${A.player_id}-${B.player_id}`} season={season} who={[{ id: A.player_id, name: names[0], teams: A.teams }, { id: B.player_id, name: names[1], teams: B.teams }]} />
            </div>
            <div>
              <Title order={2} mb={6}>This season, by team</Title>
              <TeamSplits season={season} who={[{ id: A.player_id, name: names[0], teams: A.teams }, { id: B.player_id, name: names[1], teams: B.teams }]} />
            </div>
            <div>
              <Title order={2} mb={6}>What's behind their on-ice numbers</Title>
              <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md">
                {[A, B].map((p, i) => (
                  <div key={p.player_id}>
                    <Text fw={600} mb={4}>{names[i]}</Text>
                    <ContextPanel id={p.player_id} name={p.name} teams={p.teams} season={season} guide={false} evPerGame={typicalEvPerGame(league, posGroup(p.pos))} />
                  </div>
                ))}
              </SimpleGrid>
              <div style={{ marginTop: 8 }}>
                <ContextGuide evPerGame={evPerGame} group={posGroup(A.pos) === posGroup(B.pos) ? (posGroup(A.pos) === "D" ? "defencemen" : "forwards") : "players in his position group"} />
              </div>
            </div>
            {BAR_GROUPS.map((g) => (
              <div key={g.title}>
                <Title order={2} mb={6}>{g.title}</Title>
                <SimpleGrid cols={{ base: 1, xs: 2, lg: 3 }} spacing="xs">
                  {g.keys.map((k) => <Block key={k} k={k} a={A} b={B} names={names} pct={pct} />)}
                </SimpleGrid>
              </div>
            ))}
            <div className="panel cmp-howto">
              <Text fz={13} fw={600} ff="heading" mb={4}>How to read the rating bars</Text>
              <ul className="cmp-howto-list">
                <li>
                  <b>Length = rank.</b> Each bar is the player's percentile among his position group (0 to 100). The tick
                  in the middle is the 50th: <b>past the tick (to the right) is better</b> than the typical player,{" "}
                  <b>short of it is worse</b>. Further right is always better, including chances against (xGA/60), where
                  fewer ranks higher.
                </li>
                <li>
                  <b>Colour = how sure.</b> <span className="good">Blue</span> is {strength(level).toLowerCase()} better than
                  average, <span className="bad">red</span> {strength(level).toLowerCase()} worse, <span className="even">grey</span>{" "}
                  can't tell yet at {level}%. A long grey bar means good so far, but not enough evidence to be sure.
                </li>
                <li>
                  <b>Shading = who's better of the two.</b>{" "}
                  <span className="cmp-key cmp-win">Dark</span> {strength(level).toLowerCase()} better: the gap beats the {level}% margin
                  (at least a {sure}% chance he's truly better).{" "}
                  {level > 68 && <><span className="cmp-key cmp-lean">Light</span> probably better (about 84–{sure}%). </>}
                  No shading: too close to call.
                </li>
              </ul>
              <Text fz={11} c="dimmed" mt={4}>Season totals cover every team each player played for this season.</Text>
            </div>
            <ColourKey />
            <ColumnGuide title="What the numbers mean" terms={[
              ...BAR_GROUPS.flatMap((g) => g.keys).map((k) => ({ term: metric(k)!.label, def: metric(k)!.def })),
              { term: "Gap", def: "First player's value minus the second's. For ratings and for G − ixG and GF − GA it comes with a margin at the chosen confidence level (90% by default), √(margin₁² + margin₂²). A gap bigger than that gets dark shading; above 68%, a gap of at least one standard error but inside the margin says probably better (light shading); anything smaller is too close to call. On-ice rates (xGF/60, xGA/60, xGF%, Rel xGF%) use each player's game-to-game swings. That margin treats the two players' numbers as independent, which understates it for linemates. Shot counts have no margin, so their gaps aren't judged." },
              { term: "Percentile", def: `Where he ranks among skaters of his position group with ${minToi}+ minutes this season (${gamesWord(minToi, perGame("F"))} for a regular forward, ${gamesWord(minToi, perGame("D"))} for a defenceman), 0 to 100. The bar's middle tick is the 50th: past it is better than the typical player, short of it worse. Higher is always better (for xGA/60, fewer chances against ranks higher).` },
            ]} />
          </>
        );
      })()}
    </Stack>
  );
}
