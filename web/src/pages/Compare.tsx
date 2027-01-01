import { posLabel } from "../lib/position";
import { ActionIcon, Anchor, Group, Select, SimpleGrid, Stack, Text, Title } from "@mantine/core";
import { IconArrowsLeftRight } from "@tabler/icons-react";
import { useMemo, type ReactNode } from "react";
import { HeadTip } from "../components/HeadTip";
import { Link, useSearchParams } from "react-router";
import { loadCsv, seasonLabel, useLoad, useMeta, type PlayerInfo, type RatingRow, type SkaterRow } from "../data";
import { mmss, niceDate, useConfidence } from "../format";
import { strength } from "../lib/confidence";
import { ColumnGuide } from "../components/Guide";
import { Answer, KeyLine } from "../components/Answer";
import { BAR_GROUPS } from "../components/PercentileBars";
import { LoadError, Loading } from "../components/States";
import { TeamSplits } from "../components/GameStats";
import { GameByGame } from "../components/GameStrip";
import { CompareShape, compareKey } from "../components/CompareShape";
import { metricsOf, poolOf, shapes, type Shape } from "../lib/leagueShape";
import { ContextPanel } from "../components/ContextPanel";
import {
  defaultMinToi, formatValue, gamesWord, gap, mergeRatings, metric, ordinal, percentiles, posGroup, qualifies, typicalEvPerGame, typicalToiPerGame, verdictOf,
  type Metric, type Percentiles, type Skater,
} from "../lib/skaters";

function age(birth: string | null | undefined, on: string): number | null {
  if (!birth) return null;
  const b = new Date(birth), d = new Date(on);
  let a = d.getFullYear() - b.getFullYear();
  if (d < new Date(d.getFullYear(), b.getMonth(), b.getDate())) a -= 1;
  return a;
}

/** Short names for the bar labels: last names, or full names when they share one (the Hughes brothers). */
export function shortNames(a: string, b: string): [string, string] {
  const last = (n: string) => n.split(" ").slice(1).join(" ") || n;
  return last(a) === last(b) ? [a, b] : [last(a), last(b)];
}

function Row({ who, k, m, r, pct, wins, leans }: { who: string; k: string; m: Metric; r: Skater; pct: Percentiles; wins: boolean; leans: boolean }) {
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

export function Block({ k, m = metric(k)!, a, b, names, pct, s }: { /** the league's spread; none for a forward and a defenceman, who share no group */ s?: Shape; k: string; /** the stat, if not the NHL definition */ m?: Metric; a: Skater; b: Skater; names: [string, string]; pct: Percentiles }) {
  if (s) return <CompareShape m={m} a={a} b={b} names={names} pct={pct} s={s} />;
  const g = gap(m, a, b);
  const winner = g?.better === "a" ? names[0] : g?.better === "b" ? names[1] : null;
  return (
    <div className="panel cmp-block">
      <Text fz={13} fw={600} ff="heading"><HeadTip label={m.label} tip={m.def} /></Text>
      <Row who={names[0]} k={k} m={m} r={a} pct={pct} wins={g?.better === "a"} leans={g?.lean === "a"} />
      <Row who={names[1]} k={k} m={m} r={b} pct={pct} wins={g?.better === "b"} leans={g?.lean === "b"} />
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
  const pool = (r: Skater) => {
    const g = posGroup(r.pos);
    const n = league.filter((x) => posGroup(x.pos) === g && qualifies(x, minToi)).length;
    return `${n} ${g === "D" ? "defencemen" : "forwards"}`;
  };

  const header = (r: Skater) => {
    const i = data.data!.info.get(r.player_id);
    const yrs = age(i?.birth_date, meta.data!.as_of);
    return (
      <div className="panel cmp-head">
        <Anchor component={Link} to={`/player/${r.player_id}`} fw={600} ff="heading" fz={16}>{r.name}</Anchor>
        <Text size="xs" c="dimmed" className="cmp-head-meta">
          {r.teams} · {posLabel(r.pos)}{yrs != null && ` · age ${yrs}`} · {r.gp} GP · {mmss(r.toi / r.gp)} a game
        </Text>
        {!qualifies(r, minToi) && <Text size="xs" c="dimmed">Under the {minToi}-minute minimum ({Math.round(r.toi)} min): read his ranks with care.</Text>}
      </div>
    );
  };

  return (
    <Stack gap="md">
      <div>
        <Title order={1}>Compare skaters</Title>
        <Text c="dimmed" size="sm" className="prose">{seasonLabel(season)}, through {niceDate(meta.data.last_game, false)}. Is the gap between two skaters bigger than the uncertainty?</Text>
      </div>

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
        const same = posGroup(A.pos) === posGroup(B.pos);
        const drawn = same ? shapes(metricsOf(BAR_GROUPS.flatMap((g) => g.keys)), poolOf(league, A, minToi), [A, B]) : new Map<string, Shape>();
        const gaps = BAR_GROUPS.flatMap((g) => g.keys).map((k) => gap(metric(k)!, A, B)).filter((g) => g && g.better);
        const tally = { a: 0, b: 0, even: 0, la: 0, lb: 0 };
        for (const g of gaps) {
          tally[g!.better as "a" | "b" | "even"] += 1;
          if (g!.lean === "a") tally.la += 1;
          if (g!.lean === "b") tally.lb += 1;
        }
        return (
          <>
            <SimpleGrid cols={2} spacing="xs">{header(A)}{header(B)}</SimpleGrid>
            {(() => {
              const pg = gap(metric("pelo")!, A, B);
              const close = tally.even - tally.la - tally.lb;
              const lead = tally.a >= tally.b ? 0 : 1, nLead = Math.max(tally.a, tally.b), nOther = Math.min(tally.a, tally.b);
              const sg = (v: number | null) => (v == null ? "–" : `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(0)}`);
              return (
                <Answer kicker={`${pool(A) === pool(B) ? `Ranked among ${pool(A)}` : "Each ranked in his own position group"} · ${level}% margins`}
                  title={nLead === 0 ? `Too close to call: neither is clearly better at anything (${gaps.length} stats).` : `${names[lead]} clearly better in ${nLead} of ${gaps.length}; ${names[1 - lead]} in ${nOther}.`}
                  sub={`pELO ${names[0]} ${sg(metric("pelo")!.get(A))}, ${names[1]} ${sg(metric("pelo")!.get(B))}: ${!pg || !pg.better ? "no gap to judge" : pg.better === "even" ? (pg.lean ? `${pg.lean === "a" ? names[0] : names[1]} probably ahead, inside the margin` : "can't tell them apart") : `${pg.better === "a" ? names[0] : names[1]} clearly ahead`}. ${close} of ${gaps.length} too close to call${level > 68 && tally.la + tally.lb ? `; ${tally.la + tally.lb} ${tally.la + tally.lb === 1 ? "leans" : "lean"} one way` : ""}.`} />
              );
            })()}
            {posGroup(A.pos) !== posGroup(B.pos) && (
              <Text size="sm" c="dimmed" className="prose">A forward and a defenceman: each is ranked in his own group, so the bars compare ranks, not like for like.</Text>
            )}
            {BAR_GROUPS.map((g) => (
              <div key={g.title}>
                <Title order={3} mb={6}>{g.title}</Title>
                <SimpleGrid cols={{ base: 1, xs: 2, lg: 3 }} spacing="xs">
                  {g.keys.map((k) => <Block key={k} k={k} a={A} b={B} names={names} pct={pct} s={drawn.get(k)} />)}
                </SimpleGrid>
              </div>
            ))}
            {same ? <KeyLine items={compareKey(names, `all ${pool(A)} (${minToi}+ min)`, level)} /> : <KeyLine items={[["Bar", "percentile in his position group; middle tick = 50th, further right is better"],
              [<span className="cmp-key cmp-win">Dark</span>, `clearly better of the two (${sure}%+ sure)`],
              ...(level > 68 ? [[<span className="cmp-key cmp-lean">Light</span>, "probably better"] as [ReactNode, string]] : [])]} />}
            <div>
              <Title order={2} mb={6}>What's behind their on-ice numbers</Title>
              <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md">
                {[A, B].map((p, i) => (
                  <div key={p.player_id}>
                    <Text fw={700} ff="heading" mb={2}>{names[i]}</Text>
                    <ContextPanel id={p.player_id} name={p.name} teams={p.teams} season={season} guide={false} evPerGame={typicalEvPerGame(league, posGroup(p.pos))} answer />
                  </div>
                ))}
              </SimpleGrid>
            </div>
            <div>
              <Title order={2} mb={6}>Game by game</Title>
              <GameByGame key={`${A.player_id}-${B.player_id}`} season={season} who={[{ id: A.player_id, name: names[0], teams: A.teams }, { id: B.player_id, name: names[1], teams: B.teams }]} />
            </div>
            {(A.teams.includes("/") || B.teams.includes("/")) && (
              <div>
                <Title order={2} mb={6}>This season, by team</Title>
                <TeamSplits season={season} who={[{ id: A.player_id, name: names[0], teams: A.teams }, { id: B.player_id, name: names[1], teams: B.teams }]} />
              </div>
            )}
            <ColumnGuide title="What the numbers mean" terms={[
              ...BAR_GROUPS.flatMap((g) => g.keys).map((k) => ({ term: metric(k)!.label, def: metric(k)!.def })),
              { term: "Gap", def: "First player's value minus the second's. For ratings and for G − ixG and GF − GA it comes with a margin at the chosen confidence level (90% by default), √(margin₁² + margin₂²). A gap bigger than that is clear; above 68%, a gap of at least one standard error but inside the margin says probably better; anything smaller is too close to call. On-ice rates (xGF/60, xGA/60, xGF%, Rel xGF%) use each player's game-to-game swings. That margin treats the two players' numbers as independent, which understates it for linemates. Shot counts have no margin, so their gaps aren't judged." },
              { term: "Percentile", def: `Where he ranks among skaters of his position group with ${minToi}+ minutes this season (${gamesWord(minToi, perGame("F"))} for a regular forward, ${gamesWord(minToi, perGame("D"))} for a defenceman), 0 to 100. Higher is always better (for xGA/60, fewer chances against ranks higher).` },
            ]} />
          </>
        );
      })()}
    </Stack>
  );
}
