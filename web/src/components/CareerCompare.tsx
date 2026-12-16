import { SegmentedControl, Stack, Text, Title } from "@mantine/core";
import { useState } from "react";
import { loadCsv, loadJson, useLoad } from "../data";
import { gameFiles } from "../lib/games";
import { LoadError, Loading } from "./States";
import { comparisons, curve, DEFENCEMEN, FORWARDS, latestImpact, type CareerFile, type Comparison, type Impact, type Now, type Point } from "../lib/career";
import { z } from "../format";
import { ordinal } from "../lib/skaters";

type SkaterLine = { player_id: number; gp: number; g: number; a: number; toi: number; ixg: number };
type GameLine = { game_id: number; date: string; player_id: number; toi: number; g: number; a: number; ixg: number };

/** This season from the site's own files. League ixG is scaled to league goals, as the comparison groups are. */
async function loadNow(id: number, season: number, teams: string | null, impact: Now["impact"]): Promise<Now | null> {
  if (!teams) return null;
  const league = await loadCsv<SkaterLine>(`skaters_${season}.csv`);
  const me = league.find((r) => r.player_id === id);
  if (!me) return null;
  const k = league.reduce((t, r) => t + r.g, 0) / league.reduce((t, r) => t + r.ixg, 0);
  const rows = (await Promise.all(gameFiles(String(season), teams).map((f) => loadCsv<GameLine>(f)))).flat();
  const mine = [...new Map(rows.filter((r) => r.player_id === id && r.toi > 0).map((r) => [r.game_id, r])).values()];
  return {
    season, impact, gp: me.gp, pts: me.g + me.a, minutes: me.toi, x: me.ixg * k,
    games: mine.map((r) => ({ date: r.date, minutes: r.toi, pts: r.g + r.a, x: r.ixg * k })),
  };
}

const rank = (p: number) => ordinal(Math.min(Math.max(p, 1), 99));

/** One group: a track with both percentiles on it, and a key listed in the order the dots appear. */
function Row({ c }: { c: Comparison }) {
  const points = <Text key="p" fz={12}>● Points {c.p60.toFixed(2)} · <b>{rank(c.pPct)}</b></Text>;
  const ixg = <Text key="x" fz={12}><span className="career-ring">○</span> ixG {c.x60.toFixed(2)} · <b>{rank(c.xPct)}</b></Text>;
  return (
    <div className="career-row" role="img" aria-label={`${c.title}, against ${c.who}: points per 60 ${c.p60.toFixed(2)}, ${rank(c.pPct)} percentile; ixG per 60 ${c.x60.toFixed(2)}, ${rank(c.xPct)} percentile`}>
      <Text size="sm" fw={600} ff="heading">{c.title}</Text>
      <Text size="xs" c="dimmed">vs {c.who}</Text>
      <div className="career-track" aria-hidden>
        <div className="career-mid" />
        <div className="career-dot ixg" style={{ left: `${c.xPct}%` }} />
        <div className="career-dot" style={{ left: `${c.pPct}%` }} />
      </div>
      <div className="career-key">{c.xPct <= c.pPct ? [ixg, points] : [points, ixg]}</div>
    </div>
  );
}

const signed = (v: number) => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(2)}`;

/** 5v5 Impact against his age: one dot, with words for whether it can be told from average at all. */
function ImpactRow({ s, one }: { s: Impact; one: string }) {
  const m = z() * s.se;
  const verdict = s.v - m > 0 ? "clearly above average" : s.v + m < 0 ? "clearly below average" : "can't tell from average";
  return (
    <div className="career-row">
      <Text size="sm" fw={600} ff="heading">Age {s.age} season, 5v5 Impact</Text>
      <Text size="xs" c="dimmed">vs {s.pool} {one} seasons at age {s.age}</Text>
      <div className="career-track" aria-hidden>
        <div className="career-mid" />
        <div className="career-dot" style={{ left: `${s.pct}%` }} />
      </div>
      <Text fz={12}>{signed(s.v)} ± {m.toFixed(2)} goals per 60 · <b>{rank(s.pct)}</b> · {verdict}</Text>
    </div>
  );
}

function Chart({ pts, by, end, many }: { pts: Point[]; by: "games" | "age" | "impact"; end: number | undefined; many: string }) {
  const W = 350, H = 230, L = 26, R = 14, B = 24;
  const values = pts.flatMap((p) => [p.mine, p.high, p.low]);
  const impact = by === "impact";   // Impact runs either side of zero, in tenths
  const top = impact ? Math.ceil(Math.max(0.2, ...values) * 5 + 0.25) / 5 : Math.max(1.5, Math.ceil(Math.max(...values) * 1.1 * 2) / 2);
  const bottom = impact ? Math.floor(Math.min(-0.2, ...values) * 5 - 0.25) / 5 : 0;
  const x0 = pts[0].x, x1 = pts[pts.length - 1].x;
  const X = (v: number) => x1 === x0 ? (L + W - R) / 2 : L + (v - x0) / (x1 - x0) * (W - L - R);
  const Y = (v: number) => 10 + (top - v) / (top - bottom) * (H - 10 - B);
  const mark = end !== undefined && end > x0 && end < x1;   // where the typical career ends, if the chart spans it
  const line = (get: (p: Point) => number) => pts.map((p) => `${X(p.x).toFixed(1)},${Y(get(p)).toFixed(1)}`).join(" ");
  const last = pts[pts.length - 1];
  const step = impact ? 0.2 : top > 6 ? 2 : top > 3 ? 1 : 0.5;
  const grid = Array.from({ length: Math.round((top - bottom) / step) + 1 }, (_, i) => Math.round((bottom + i * step) * 10) / 10);
  // at most about eight x labels, evenly spaced, so long careers don't crowd the axis
  const span = x1 - x0;
  const gap = [1, 2, 5, 10, 20, 50, 100, 200, 250].find((g) => span / g <= 7) ?? 500;
  const ticks = span === 0 ? [x0] : Array.from({ length: Math.floor(x1 / gap) - Math.ceil(x0 / gap) + 1 }, (_, i) => (Math.ceil(x0 / gap) + i) * gap);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ maxWidth: 480, fontSize: 11 }} role="img"
      aria-label={`${impact ? "5v5 Impact by age" : `Points per 60 by ${by === "games" ? "career games" : "age"}`}, against the middle half of ${many}${mark ? `; the typical career ends at ${by === "games" ? `game ${end}` : `age ${end}`}` : ""}`}>
      {grid.filter((v) => v <= top).map((v) => (
        <g key={v}>
          <line x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} stroke="var(--mantine-color-default-border)" />
          <text x={2} y={Y(v) + 4} fill="var(--mantine-color-dimmed)">{impact ? v.toFixed(1) : v}</text>
        </g>
      ))}
      <polygon points={`${line((p) => p.high)} ${[...pts].reverse().map((p) => `${X(p.x).toFixed(1)},${Y(p.low).toFixed(1)}`).join(" ")}`} fill="var(--zone)" opacity={0.55} />
      {mark && (
        <g>
          <line x1={X(end)} x2={X(end)} y1={10} y2={H - B} stroke="var(--mantine-color-dimmed)" strokeDasharray="1 3" strokeWidth={1.5} />
          <text x={X(end) + (X(end) > W / 2 ? -4 : 4)} y={H - B - 5} textAnchor={X(end) > W / 2 ? "end" : "start"} fontSize={10} fill="var(--mantine-color-dimmed)">typical career ends</text>
        </g>
      )}
      <polyline points={line((p) => p.mid)} fill="none" stroke="var(--mantine-color-dimmed)" strokeDasharray="4 3" strokeWidth={1.5} />
      <polyline points={line((p) => p.mine)} fill="none" stroke="var(--mantine-color-text)" strokeWidth={2.5} />
      {pts.map((p) => <circle key={p.x} cx={X(p.x)} cy={Y(p.mine)} r={pts.length > 16 ? 2 : 3.5} fill="var(--mantine-color-text)" />)}
      <text x={Math.min(X(last.x), W - R)} y={Y(last.mine) - 9} textAnchor={pts.length > 1 ? "end" : "middle"} fontWeight={700} fill="var(--mantine-color-text)">{impact ? signed(last.mine) : last.mine.toFixed(2)}</text>
      {ticks.map((t) => <text key={t} x={X(t)} y={H - 6} textAnchor="middle" fill="var(--mantine-color-dimmed)">{t}</text>)}
    </svg>
  );
}

export function CareerCompare({ id, birth, season, teams, impact, defence }: { id: number; birth: string; season: number; teams: string | null; impact: Now["impact"]; defence: boolean }) {
  const word = defence ? DEFENCEMEN : FORWARDS, path = defence ? "career_d.json" : "career.json";
  const [by, setBy] = useState<"games" | "age" | "impact">("games");
  const data = useLoad(`career-${id}-${season}-${teams}-${path}`, async () => {
    const [file, now] = await Promise.all([loadJson<CareerFile>(path), loadNow(id, season, teams, impact)]);
    return { file, now };
  });
  if (data.error) return <LoadError message={data.error} />;
  if (!data.data) return <Loading />;
  const { file, now } = data.data;
  const rows = comparisons(file, id, birth, now, word);
  const games = curve(file, id, birth, now, "games"), ages = curve(file, id, birth, now, "age");
  const impacts = curve(file, id, birth, now, "impact"), latest = latestImpact(file, id, birth, now);
  const choices = [{ value: "games", label: "By games", pts: games }, { value: "age", label: "By age", pts: ages }, { value: "impact", label: "Impact by age", pts: impacts }]
    .filter((c) => c.pts.length > 0);
  const chosen = choices.find((c) => c.value === by) ?? choices[0];
  const shown = (chosen?.value ?? "age") as "games" | "age" | "impact";
  const pts = chosen?.pts ?? [];
  if (!rows.length && !pts.length) return <Text size="sm" c="dimmed">Not enough games yet: this needs a season of {file.min_gp}.</Text>;
  return (
    <Stack gap="md">
      {rows.map((c) => <Row key={c.title} c={c} />)}
      {latest && <ImpactRow s={latest} one={word.one} />}
      {!rows.length && !latest && <Text size="sm" c="dimmed">Too few {word.many} have played at his age or this long to compare his latest season. The chart shows where he could be compared.</Text>}
      <Text size="xs" c="dimmed" className="prose">
        Percentile among {word.many} since 2010-11; middle line = 50th. Per 60 minutes, all situations, regular season. ixG is the chances from his own shots, so it misses his passing;
        here it's scaled so league ixG equals league goals, so it can differ a little from the ixG elsewhere on this page. 5v5 Impact adjusts on-ice chances for teammates and opponents; earlier seasons are rebuilt from 2011-12.
      </Text>
      {file.typical?.games && (
        <Text size="xs" c="dimmed" className="prose">
          A typical {word.one} career is {file.typical.games} games, with the last season at age {file.typical.age} (half are shorter). Groups well past that, or at 18 and 19, are mostly the better players, so ranking in the middle of them is harder.
        </Text>
      )}
      {pts.length > 0 && (
        <>
          <Title order={3}>Against the usual path</Title>
          {choices.length > 1 && (
            <SegmentedControl value={shown} onChange={(v) => setBy(v as "games" | "age" | "impact")} data={choices.map(({ value, label }) => ({ value, label }))} />
          )}
          <Chart pts={pts} by={shown} many={word.many} end={shown === "games" ? file.typical?.games : file.typical?.age} />
          <Text size="xs" c="dimmed" className="prose">
            Grey: middle half of {word.many}. Dashed: the typical one. {shown === "games" ? `His career rate as games add up, out to ${pts[pts.length - 1].x}. Only players who lasted that long are in each group, so it gets tougher further out.` : shown === "age" ? `Points per 60 in his seasons of ${file.min_gp}+ games, by age on Sept 15.` : `5v5 Impact in his seasons of ${file.min_5v5}+ minutes at 5v5, by age. One season's figure is rough: read the shape, not one point.`}
          </Text>
        </>
      )}
    </Stack>
  );
}
