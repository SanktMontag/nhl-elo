import { SegmentedControl, Stack, Text, Title } from "@mantine/core";
import { useState } from "react";
import { loadCsv, loadJson, useLoad } from "../data";
import { gameFiles } from "../lib/games";
import { LoadError, Loading } from "./States";
import { comparisons, curve, type CareerFile, type Comparison, type Now, type Point } from "../lib/career";
import { ordinal } from "../lib/skaters";

type SkaterLine = { player_id: number; gp: number; g: number; a: number; toi: number; ixg: number };
type GameLine = { game_id: number; date: string; player_id: number; toi: number; g: number; a: number; ixg: number };

/** This season from the site's own files. League ixG is scaled to league goals, as the comparison groups are. */
async function loadNow(id: number, season: number, teams: string | null): Promise<Now | null> {
  if (!teams) return null;
  const league = await loadCsv<SkaterLine>(`skaters_${season}.csv`);
  const me = league.find((r) => r.player_id === id);
  if (!me) return null;
  const k = league.reduce((t, r) => t + r.g, 0) / league.reduce((t, r) => t + r.ixg, 0);
  const rows = (await Promise.all(gameFiles(String(season), teams).map((f) => loadCsv<GameLine>(f)))).flat();
  const mine = [...new Map(rows.filter((r) => r.player_id === id && r.toi > 0).map((r) => [r.game_id, r])).values()];
  return {
    season, gp: me.gp, pts: me.g + me.a, minutes: me.toi, x: me.ixg * k,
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

function Chart({ pts, by }: { pts: Point[]; by: "games" | "age" }) {
  const W = 350, H = 230, L = 26, R = 14, B = 24;
  const top = Math.max(3, Math.ceil(Math.max(...pts.flatMap((p) => [p.mine, p.high])) * 1.1));
  const x0 = pts[0].x, x1 = pts[pts.length - 1].x;
  const X = (v: number) => x1 === x0 ? (L + W - R) / 2 : L + (v - x0) / (x1 - x0) * (W - L - R);
  const Y = (v: number) => 10 + (1 - v / top) * (H - 10 - B);
  const line = (get: (p: Point) => number) => pts.map((p) => `${X(p.x).toFixed(1)},${Y(get(p)).toFixed(1)}`).join(" ");
  const last = pts[pts.length - 1];
  const step = top > 6 ? 2 : 1;
  // at most about eight x labels, evenly spaced, so long careers don't crowd the axis
  const span = x1 - x0;
  const gap = [1, 2, 5, 10, 20, 50, 100, 200, 250].find((g) => span / g <= 7) ?? 500;
  const ticks = span === 0 ? [x0] : Array.from({ length: Math.floor(x1 / gap) - Math.ceil(x0 / gap) + 1 }, (_, i) => (Math.ceil(x0 / gap) + i) * gap);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ maxWidth: 480, fontSize: 11 }} role="img"
      aria-label={`Points per 60 by ${by === "games" ? "career games" : "age"}, against the middle half of forwards`}>
      {Array.from({ length: Math.floor(top / step) + 1 }, (_, i) => i * step).map((v) => (
        <g key={v}>
          <line x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} stroke="var(--mantine-color-default-border)" />
          <text x={12} y={Y(v) + 4} fill="var(--mantine-color-dimmed)">{v}</text>
        </g>
      ))}
      <polygon points={`${line((p) => p.high)} ${[...pts].reverse().map((p) => `${X(p.x).toFixed(1)},${Y(p.low).toFixed(1)}`).join(" ")}`} fill="var(--zone)" opacity={0.55} />
      <polyline points={line((p) => p.mid)} fill="none" stroke="var(--mantine-color-dimmed)" strokeDasharray="4 3" strokeWidth={1.5} />
      <polyline points={line((p) => p.mine)} fill="none" stroke="var(--mantine-color-text)" strokeWidth={2.5} />
      {pts.map((p) => <circle key={p.x} cx={X(p.x)} cy={Y(p.mine)} r={pts.length > 16 ? 2 : 3.5} fill="var(--mantine-color-text)" />)}
      <text x={Math.min(X(last.x), W - R)} y={Y(last.mine) - 9} textAnchor={pts.length > 1 ? "end" : "middle"} fontWeight={700} fill="var(--mantine-color-text)">{last.mine.toFixed(2)}</text>
      {ticks.map((t) => <text key={t} x={X(t)} y={H - 6} textAnchor="middle" fill="var(--mantine-color-dimmed)">{t}</text>)}
    </svg>
  );
}

export function CareerCompare({ id, birth, season, teams }: { id: number; birth: string; season: number; teams: string | null }) {
  const [by, setBy] = useState<"games" | "age">("games");
  const data = useLoad(`career-${id}-${season}-${teams}`, async () => {
    const [file, now] = await Promise.all([loadJson<CareerFile>("career.json"), loadNow(id, season, teams)]);
    return { file, now };
  });
  if (data.error) return <LoadError message={data.error} />;
  if (!data.data) return <Loading />;
  const { file, now } = data.data;
  const rows = comparisons(file, id, birth, now);
  const games = curve(file, id, birth, now, "games"), ages = curve(file, id, birth, now, "age");
  const shown = by === "games" && games.length ? "games" : "age";
  const pts = shown === "games" ? games : ages;
  if (!rows.length && !pts.length) return <Text size="sm" c="dimmed">Not enough games yet: this needs a season of {file.min_gp}.</Text>;
  return (
    <Stack gap="md">
      {rows.map((c) => <Row key={c.title} c={c} />)}
      <Text size="xs" c="dimmed" className="prose">
        Percentile among forwards since 2010-11; middle line = 50th. Per 60 minutes, all situations, regular season. ixG is the chances from his own shots, so it misses his passing;
        here it's scaled so league ixG equals league goals, so it can differ a little from the ixG elsewhere on this page.
      </Text>
      {pts.length > 0 && (
        <>
          <Title order={3}>Points per 60 against the usual path</Title>
          {games.length > 0 && ages.length > 0 && (
            <SegmentedControl value={shown} onChange={(v) => setBy(v as "games" | "age")} data={[{ value: "games", label: "By games" }, { value: "age", label: "By age" }]} />
          )}
          <Chart pts={pts} by={shown} />
          <Text size="xs" c="dimmed" className="prose">
            Grey: middle half of forwards. Dashed: the typical one. {shown === "games" ? `His career rate as games add up, out to ${pts[pts.length - 1].x}. Only players who lasted that long are in each group, so it gets tougher further out.` : `His seasons of ${file.min_gp}+ games, by age on Sept 15.`}
          </Text>
        </>
      )}
    </Stack>
  );
}
