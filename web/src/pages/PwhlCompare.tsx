// The NHL Compare page on PWHL data: two skaters stat by stat. Goalies, and a skater with a goalie, go side by side.
import { ActionIcon, Anchor, Group, Select, SimpleGrid, Text, Title } from "@mantine/core";
import { IconArrowsLeftRight } from "@tabler/icons-react";
import type { ReactNode } from "react";
import { Link, useSearchParams } from "react-router";
import { Answer, KeyLine } from "../components/Answer";
import { UsagePanel } from "../components/FormUsage";
import { ColumnGuide } from "../components/Guide";
import { mmss, niceDate } from "../format";
import { getLevel } from "../lib/confidence";
import { posLabel } from "../lib/position";
import { season, usePwhlNights, type Pwhl } from "../lib/pwhl";
import { minToiFor, PWHL_METRICS, pwhlMetricFor, skaterRows, type PwhlSkater } from "../lib/pwhlSkaters";
import { gap, percentiles, posGroup, qualifies } from "../lib/skaters";
import { compareKey } from "../components/CompareShape";
import { metricsOf, poolOf, shapes, type Shape } from "../lib/leagueShape";
import { Block, shortNames } from "./Compare";
import { Note, Page } from "./Pwhl";
import { PwhlPlayerBlock } from "./PwhlPlayer";

const GROUPS = [{ title: "Scoring", keys: ["g", "a", "pts"] }, { title: "Shooting", keys: ["ixg_per60", "ixg", "isog", "att60", "g_minus_ixg", "finish"] }, { title: "On-ice 5v5", keys: ["xgf60", "xga60", "xgf_pct", "rel_xgf", "gf_ga"] }];

function Body({ d }: { d: Pwhl }) {
  const [params, setParams] = useSearchParams(), nights = usePwhlNights(), level = getLevel();
  const a = Number(params.get("a")) || null, b = Number(params.get("b")) || null;
  const set = (next: Record<string, string | null>) => setParams((p) => { for (const [k, v] of Object.entries(next)) if (v) p.set(k, v); else p.delete(k); return p; }, { replace: true });
  const options = [...d.skaters, ...d.goalies].map((p) => ({ value: String(p.id), label: `${p.name} (${p.team}, ${p.pos === "G" ? "G" : posLabel(p.spot ?? p.pos)})` })).sort((x, y) => x.label.localeCompare(y.label));
  const league = skaterRows(d, d.current_season), A = league.find((r) => r.player_id === a), B = league.find((r) => r.player_id === b), min = minToiFor(d, d.current_season);
  const pct = percentiles(league, min, PWHL_METRICS, new Set([a ?? 0, b ?? 0]));
  const of = pwhlMetricFor(d), m = (k: string) => of(k)!;
  const pick = (k: "a" | "b", label: string) => (
    <Select label={label} placeholder="Search a name" searchable clearable limit={40} w={{ base: "100%", xs: 280 }} data={options} value={params.get(k)} onChange={(v) => set({ [k]: v })} nothingFoundMessage="Nobody by that name" />
  );
  const header = (r: PwhlSkater) => (
    <div className="panel cmp-head">
      <Anchor component={Link} to={`/pwhl/player/${r.player_id}`} fw={600} ff="heading" fz={16}>{r.name}</Anchor>
      <Text size="xs" c="dimmed" className="cmp-head-meta">{r.teams} · {posLabel(r.pos)}{r.age != null && ` · age ${r.age}`} · {r.gp} GP · {mmss(r.toi / r.gp)} a game</Text>
      {!qualifies(r, min) && <Text size="xs" c="dimmed">Under the {min}-minute minimum ({Math.round(r.toi)} min): read her ranks with care.</Text>}
    </div>
  );
  const body = () => {
    if (!a && !b) return <Text size="sm" c="dimmed">Pick two players to compare.</Text>;
    if (!A || !B) return (
      <>
        {a && b && <Text size="sm" c="dimmed">Stat by stat needs two skaters who have played this season, so here they are side by side.</Text>}
        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="lg">{[a, b].map((id, i) => <div key={i} style={{ display: "grid", gap: 10, alignContent: "start" }}>{id && <PwhlPlayerBlock d={d} id={id} />}</div>)}</SimpleGrid>
      </>
    );
    const names = shortNames(A.name, B.name), judged = GROUPS.flatMap((g) => g.keys).flatMap((k) => { const g = gap(m(k), A, B); return g?.better ? [{ k, g }] : []; });
    const count = (v: string) => judged.filter((x) => x.g.better === v).length, wins = [count("a"), count("b")], lead = wins[0] >= wins[1] ? 0 : 1, leans = judged.filter((x) => x.g.lean).length;
    const cg = gap(m("ixg_per60"), A, B), word = (r: PwhlSkater) => (posGroup(r.pos) === "D" ? "defenders" : "forwards");
    const same = posGroup(A.pos) === posGroup(B.pos), pool = league.filter((x) => word(x) === word(A) && qualifies(x, min)).length;
    const drawn = same ? shapes(metricsOf(GROUPS.flatMap((g) => g.keys), of), poolOf(league, A, min), [A, B]) : new Map<string, Shape>();
    return (
      <>
        <SimpleGrid cols={2} spacing="xs">{header(A)}{header(B)}</SimpleGrid>
        <Answer kicker={`${same ? `Ranked among ${pool} ${word(A)}` : "Each ranked in her own position group"} · ${level}% margins`}
          title={wins[lead] === 0 ? `Too close to call: neither is clearly better at any of the ${judged.length} stats we can judge.` : `${names[lead]} clearly better in ${wins[lead]} of ${judged.length}; ${names[1 - lead]} in ${wins[1 - lead]}.`}
          sub={`Chance creation: ${names[0]} ${A.ixg_per60?.toFixed(2) ?? "–"} ixG/60, ${names[1]} ${B.ixg_per60?.toFixed(2) ?? "–"}: ${!cg?.better ? "no gap to judge" : cg.better !== "even" ? `${names[cg.better === "a" ? 0 : 1]} clearly ahead` : cg.lean ? `${names[cg.lean === "a" ? 0 : 1]} probably ahead, inside the margin` : "can't tell them apart"}.${level > 68 && leans ? ` ${leans} ${leans === 1 ? "leans" : "lean"} one way.` : ""}`} />
        {!same && <Text size="sm" c="dimmed" className="prose">A forward and a defender: each is ranked in her own group, so the bars compare ranks, not like for like.</Text>}
        {GROUPS.map((g) => (
          <div key={g.title}><Title order={3} mb={6}>{g.title}</Title>
            <SimpleGrid cols={{ base: 1, xs: 2, lg: 3 }} spacing="xs">{g.keys.map((k) => <Block key={k} k={k} m={m(k)} a={A} b={B} names={names} pct={pct} s={drawn.get(k)} />)}</SimpleGrid></div>
        ))}
        {same ? <KeyLine items={compareKey(names, `all ${pool} ${word(A)} (${min}+ min)`, level)} /> : <KeyLine items={[["Bar", "percentile in her position group; middle tick = 50th, further right is better"], [<span className="cmp-key cmp-win">Dark</span>, `clearly better of the two (${Math.round(((1 + level / 100) / 2) * 1000) / 10}%+ sure)`],
          ...(level > 68 ? [[<span className="cmp-key cmp-lean">Light</span>, "probably better"] as [ReactNode, string]] : [])]} />}
        {nights.data && (
          <div><Title order={2} mb={6}>Ice time</Title>
            <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md">{[A, B].map((p, i) => <div key={p.player_id}><Text fw={700} ff="heading" mb={2}>{names[i]}</Text>
              <UsagePanel games={nights.data!.rows.filter((r) => r.player_id === p.player_id)} teamRows={nights.data!.rows} id={p.player_id} pos={p.pos} compact /></div>)}</SimpleGrid></div>
        )}
        <ColumnGuide title="What the numbers mean" terms={[...GROUPS.flatMap((g) => g.keys).map((k) => ({ term: m(k).label, def: m(k).def })),
          { term: "Gap", def: "First player's value minus the second's. ixG/60, G − ixG, finishing and the on-ice numbers come with a margin at the chosen confidence level (90% by default), √(margin₁² + margin₂²). A gap bigger than that is clear; a smaller one is too close to call. Counts and attempts have no margin, so their gaps aren't judged." },
          { term: "Percentile", def: `Where she ranks among skaters of her position group with ${min}+ minutes this season, 0 to 100.` }]} />
      </>
    );
  };
  return (
    <>
      <div><Title order={1}>Compare players</Title>
        <Text c="dimmed" size="sm" className="prose">{season(d.current_season)}, through {niceDate(d.through, false)}. Is the gap between two skaters bigger than the uncertainty?</Text></div>
      <Note />
      <Group gap="sm" wrap="wrap" align="flex-end">
        {pick("a", "First player")}
        <ActionIcon variant="subtle" color="gray" size="lg" mb={2} aria-label="Swap the two players" title="Swap" onClick={() => set({ a: params.get("b"), b: params.get("a") })}><IconArrowsLeftRight size={18} /></ActionIcon>
        {pick("b", "Second player")}
      </Group>
      {body()}
    </>
  );
}
export const PwhlCompare = () => <Page>{(d) => <Body d={d} />}</Page>;
