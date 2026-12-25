import { SegmentedControl, Stack, Text } from "@mantine/core";
import { useState, type ReactNode } from "react";
import { loadCsv, loadJson, useLoad } from "../data";
import { gameFiles } from "../lib/games";
import { LoadError, Loading } from "./States";
import { bandAt, curve, DEFENCEMEN, FORWARDS, impactCurve, nextSeason, marksOf, nearAge, seasonsOf, type By, type CareerFile, type ImpactKind, type Metric, type Next, type Now, type Point } from "../lib/career";
import { z } from "../format";
import { getLevel } from "../lib/confidence";
import { ordinal } from "../lib/skaters";

type SkaterLine = { player_id: number; gp: number; g: number; a: number; toi: number; ixg: number };
type GameLine = { game_id: number; date: string; player_id: number; toi: number; g: number; a: number; ixg: number };

/** This season from the site's own files. League ixG is scaled to league goals, as the comparison groups are. */
export async function loadNow(id: number, season: number, teams: string | null, impact: Now["impact"]): Promise<Now | null> {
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
const signed = (v: number) => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(2)}`;

interface ChartProps {
  pts: Point[];
  label: string;                       // for screen readers
  fmt: (v: number) => string;
  end?: number;                        // where the typical career ends, in x units
  range?: [number, number];            // set for Impact, which runs either side of zero
  margin?: number;                     // margin of error on the last point
  next?: Next | null;                  // expected next season, drawn past the last point
  band?: Point | null;                 // the middle half at next season's age
}

/** His line against the middle half at his position, with the last and best points labelled. */
function Chart({ pts, label, fmt, end, range, margin, next, band }: ChartProps) {
  const W = 358, H = 150, L = 8, R = next ? 40 : 10, T = 18, B = 20;
  const [bottom, top] = range ?? [0, Math.max(...pts.flatMap((p) => [p.mine, p.high]), next?.high ?? 0) * 1.15];
  const x0 = pts[0].x, x1 = next ? next.age : pts[pts.length - 1].x;
  const zone = next && band ? [...pts, band] : pts;   // the grey band runs on to next season when there are enough players
  const X = (v: number) => x1 === x0 ? (L + W - R) / 2 : L + (v - x0) / (x1 - x0) * (W - L - R);
  const Y = (v: number) => T + (top - v) / (top - bottom) * (H - T - B);
  const line = (get: (p: Point) => number, along: Point[] = pts) => along.map((p) => `${X(p.x).toFixed(1)},${Y(get(p)).toFixed(1)}`).join(" ");
  const last = pts[pts.length - 1];
  const best = pts.reduce((a, b) => b.mine > a.mine ? b : a);
  const mark = end !== undefined && end > x0 && end < x1;
  // at most about eight x labels, evenly spaced, so long careers don't crowd the axis
  const span = x1 - x0;
  const gap = [1, 2, 5, 10, 20, 50, 100, 200, 250].find((g) => span / g <= 7) ?? 500;
  const ticks = span === 0 ? [x0] : Array.from({ length: Math.floor(x1 / gap) - Math.ceil(x0 / gap) + 1 }, (_, i) => (Math.ceil(x0 / gap) + i) * gap);
  const dim = "var(--mantine-color-dimmed)", ink = "var(--mantine-color-text)";
  const lastBelow = last.mine < last.mid;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ maxWidth: 480, fontSize: 10, display: "block" }} role="img"
      aria-label={`${label}; latest ${fmt(last.mine)}, best ${fmt(best.mine)}${next ? `; expected at ${next.age}: ${fmt(next.expected)}, range ${fmt(next.low)} to ${fmt(next.high)}` : ""}`}>
      <polygon points={`${line((p) => p.high, zone)} ${[...zone].reverse().map((p) => `${X(p.x).toFixed(1)},${Y(p.low).toFixed(1)}`).join(" ")}`} fill="var(--zone)" opacity={0.55} />
      {pts.length === 1 && (   // a first season: one column of the band, so there is still something to read him against
        <g>
          <rect x={X(x0) - 22} width={44} y={Y(last.high)} height={Y(last.low) - Y(last.high)} fill="var(--zone)" opacity={0.55} />
          <line x1={X(x0) - 22} x2={X(x0) + 22} y1={Y(last.mid)} y2={Y(last.mid)} stroke={dim} strokeDasharray="4 3" strokeWidth={1.2} />
        </g>
      )}
      {range && <line x1={L} x2={W - R} y1={Y(0)} y2={Y(0)} stroke={dim} opacity={0.6} />}
      <polyline points={line((p) => p.mid, zone)} fill="none" stroke={dim} strokeDasharray="4 3" strokeWidth={1.2} />
      {mark && (
        <g>
          <line x1={X(end)} x2={X(end)} y1={4} y2={H - B} stroke={dim} strokeDasharray="1 3" strokeWidth={1.5} />
          <text x={X(end) + (X(end) > W / 2 ? -4 : 4)} y={10} textAnchor={X(end) > W / 2 ? "end" : "start"} fill={dim}>typical career ends</text>
        </g>
      )}
      {next && (
        <g>
          <polygon points={`${X(last.x)},${Y(last.mine)} ${X(next.age)},${Y(next.high)} ${X(next.age)},${Y(next.low)}`} fill={dim} opacity={0.18} />
          <line x1={X(next.age)} x2={X(next.age)} y1={Y(next.high)} y2={Y(next.low)} stroke={dim} strokeWidth={2} />
          <line x1={X(last.x)} y1={Y(last.mine)} x2={X(next.age)} y2={Y(next.expected)} stroke={ink} strokeWidth={2} strokeDasharray="3 3" />
          <circle cx={X(next.age)} cy={Y(next.expected)} r={4} fill="var(--mantine-color-body)" stroke={ink} strokeWidth={2} />
          <text x={X(next.age) + 7} y={Y(next.expected) + 4} fontSize={12} fill={ink}>{fmt(next.expected)}</text>
        </g>
      )}
      <polyline points={line((p) => p.mine)} fill="none" stroke={ink} strokeWidth={2.5} />
      {pts.map((p) => <circle key={p.x} cx={X(p.x)} cy={Y(p.mine)} r={pts.length > 16 ? 2 : 3} fill={ink} />)}
      {margin !== undefined && <line x1={X(last.x)} x2={X(last.x)} y1={Y(Math.min(top, last.mine + margin))} y2={Y(Math.max(bottom, last.mine - margin))} stroke={ink} strokeWidth={1.5} opacity={0.55} />}
      {best !== last && (
        <text x={Math.min(Math.max(X(best.x), 28), W - 60)} y={Y(best.mine) - 7} textAnchor="middle" fill={dim}>best {fmt(best.mine)}</text>
      )}
      <text x={pts.length > 1 ? X(last.x) - 7 : X(last.x) + 28} y={pts.length > 1 ? Math.min(Y(last.mine) + (lastBelow ? 17 : -9), H - B - 2) : Y(last.mine) + 4} textAnchor={pts.length > 1 ? "end" : "start"}
        fontSize={13} fontWeight={700} fill={ink}>{fmt(last.mine)}</text>
      {ticks.map((t) => <text key={t} x={X(t)} y={H - 5} textAnchor="middle" fill={dim}>{t}</text>)}
    </svg>
  );
}

function Panel({ title, note, children }: { title: string; note: ReactNode; children?: ReactNode }) {
  return (
    <div>
      <Text size="sm" fw={600} ff="heading">{title}</Text>
      <Text size="xs" c="dimmed">{note}</Text>
      {children}
    </div>
  );
}

const SCORING: { metric: Metric; title: string }[] = [
  { metric: "p60", title: "Points per 60" }, { metric: "x60", title: "ixG per 60 (chances from his own shots)" },
];
const ENDS: { kind: ImpactKind; title: string }[] = [
  { kind: "net", title: "5v5 Impact, both ends (xG per 60)" }, { kind: "off", title: "Offence: chances created (xG per 60)" }, { kind: "def", title: "Defence: chances prevented (xG per 60)" },
];

export function CareerCompare({ id, birth, season, teams, impact, defence }: { id: number; birth: string; season: number; teams: string | null; impact: Now["impact"]; defence: boolean }) {
  const word = defence ? DEFENCEMEN : FORWARDS, path = defence ? "career_d.json" : "career.json";
  const [by, setBy] = useState<By>("age");
  const data = useLoad(`career-${id}-${season}-${teams}-${path}`, async () => {
    const [file, now] = await Promise.all([loadJson<CareerFile>(path), loadNow(id, season, teams, impact)]);
    return { file, now };
  });
  if (data.error) return <LoadError message={data.error} />;
  if (!data.data) return <Loading />;
  const { file, now } = data.data;
  // by games needs a debut since 2010-11 and 10+ games
  const hasGames = curve(file, id, birth, now, "games", "p60").length > 0, hasAges = curve(file, id, birth, now, "age", "p60").length > 0;
  const shown: By = by === "games" && hasGames ? "games" : hasAges ? "age" : "games";
  const impacts = ENDS.map((e) => ({ ...e, ...impactCurve(file, id, birth, now, e.kind) }));
  if (!hasGames && !hasAges && !impacts[0].pts.length) return <Text size="sm" c="dimmed">Not enough games to compare yet: this needs a season of {file.min_gp}.</Text>;
  // offence and defence share a scale, so their sizes can be compared
  const range = (kinds: ImpactKind[]): [number, number] => {
    const v = impacts.filter((e) => kinds.includes(e.kind)).flatMap((e) => e.pts.flatMap((p) => [p.mine, p.low, p.high]));
    return [Math.min(-0.1, ...v) - 0.11, Math.max(0.1, ...v) + 0.08];
  };
  return (
    <Stack gap="md">
      <Text size="xs" c="dimmed" className="prose">
        Black: him. Dashed: the typical {word.one}. Grey: the middle half. All against {word.many} since 2010-11.
      </Text>
      {(hasGames || hasAges) && (
        <>
          {hasGames && hasAges && (
            <SegmentedControl value={shown} onChange={(v) => setBy(v as By)} data={[{ value: "age", label: "By age" }, { value: "games", label: "By career games" }]} />
          )}
          {SCORING.map(({ metric, title }) => {
            const pts = curve(file, id, birth, now, shown, metric);
            if (!pts.length) return null;
            const last = pts[pts.length - 1];
            // too few others that old or that far along: say the line stops short rather than pass it off as now
            const latest = shown === "age" ? seasonsOf(file, id, birth, now).filter((s) => s.gp >= file.min_gp).at(-1)?.age : marksOf(file, id, birth, now).at(-1)?.n;
            const stale = latest !== last.x ? " (as far as there are enough players to compare)" : "";
            // only off an up-to-date line: an older player's chart can stop short of this season
            const next = shown === "age" && !stale ? nextSeason(file, id, birth, now, metric, getLevel()) : null;
            const near = shown === "games" ? nearAge(file, id, birth, now, last.x, metric) : null;
            return (
              <Panel key={metric} title={title} note={shown === "age"
                ? <><b>{rank(last.pct)} percentile</b> of {last.pool} {word.one} seasons at age {last.x}{stale}</>
                : <><b>{rank(last.pct)} percentile</b> of {last.pool} with {last.x}+ games{stale}{near && <> · <b>{rank(near.pct)}</b> of the {near.pool} who got there near his age</>}</>}>
                <Chart pts={pts} label={`${title} by ${shown === "age" ? "age" : "career games"}`} fmt={(v) => v.toFixed(2)}
                  end={shown === "age" ? file.typical?.age : file.typical?.games}
                  next={next} band={next && bandAt(file, id, next.age, metric)} />
                {next && <Text size="xs">Expected at {next.age}: <b>{next.expected.toFixed(2)}</b> · {getLevel()}% range {next.low.toFixed(2)} to {next.high.toFixed(2)}</Text>}
              </Panel>
            );
          })}
        </>
      )}
      {shown === "games" && <Text size="xs" c="dimmed">5v5 Impact has one figure a season, so it's shown by age only.</Text>}
      {shown === "age" && impacts.map((e) => {
        if (!e.pts.length) return null;
        const last = e.pts[e.pts.length - 1], m = z() * last.se!;
        const verdict = last.mine - m > 0 ? "clearly above average" : last.mine + m < 0 ? "clearly below average" : "can't tell from average";
        return (
          <Panel key={e.kind} title={e.title} note={<><b>{rank(last.pct)} percentile</b> at age {last.x}{e.stale ? " (his latest season with enough players to compare)" : ""} · {verdict}</>}>
            <Chart pts={e.pts} label={`${e.title}, by age`} fmt={signed} end={file.typical?.age} margin={m}
              range={e.kind === "net" ? range(["net"]) : range(["off", "def"])} />
          </Panel>
        );
      })}
      <Text size="xs" c="dimmed" className="prose">
        Scoring is all situations, regular season. ixG misses passing; here it's scaled so league ixG equals league goals, so it can differ a little from the ixG elsewhere on this page.
        {" "}By age counts seasons of {file.min_gp}+ games, age on Sept 15. By career games, only players who lasted that long are in each group, so it gets tougher further out.
        {shown === "age" && " Expected next season: his last three seasons, pulled toward average, then adjusted for age. The range is how far players have landed from that. It only learns from players who played the next season, so it's kind to declines."}
      </Text>
      {shown === "age" && (
        <Text size="xs" c="dimmed" className="prose">
          5v5 Impact adjusts on-ice chances for teammates and opponents, in expected goals (xG) per 60 minutes against an average skater; above zero is good at both ends. Seasons of {file.min_5v5}+ minutes, rebuilt from 2011-12.
          The line on the last point is its margin of error. One season is rough, defence most of all: read the shape.
        </Text>
      )}
      {file.typical?.games && (
        <Text size="xs" c="dimmed" className="prose">
          A typical {word.one} career is {file.typical.games} games, with the last season at age {file.typical.age} (half are shorter). Groups well past that, or at 18 and 19, are mostly the better players.
        </Text>
      )}
    </Stack>
  );
}
