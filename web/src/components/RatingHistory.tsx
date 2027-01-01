import { useZoomPan } from "../lib/useZoomPan";
import { ZoomBar } from "./ZoomControls";
import { SegmentedControl, Stack, Text } from "@mantine/core";
import { useElementSize } from "@mantine/hooks";
import { useId, useMemo, useState } from "react";
import { loadCsv, loadJson, seasonLabel, useLoad, type GoalieSeasonRow, type HistoryRow, type Num } from "../data";
import { niceDate } from "../format";
import { getLevel, z } from "../lib/confidence";
import type { CareerFile } from "../lib/career";
import { LoadError, Loading } from "./States";
import { Answer, Glyph, KeyLine } from "./Answer";

interface Series { key: string; label: string; get: (h: HistoryRow) => Num; se: (h: HistoryRow) => Num | undefined; avg: number; fmt: (v: number) => string }

const sgn = (d: number) => (v: number) => (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toFixed(d);
const SKATER: Series[] = [
  { key: "ev_net", label: "5v5 Impact", get: (h) => h.ev_net, se: (h) => h.ev_net_se, avg: 0, fmt: sgn(2) },
  { key: "ev_off", label: "Off Impact", get: (h) => h.ev_off, se: (h) => h.ev_off_se, avg: 0, fmt: sgn(2) },
  { key: "ev_def", label: "Def Impact", get: (h) => h.ev_def, se: (h) => h.ev_def_se, avg: 0, fmt: sgn(2) },
  { key: "pp", label: "PP Impact", get: (h) => h.pp, se: (h) => h.pp_se, avg: 0, fmt: sgn(2) },
  { key: "pk", label: "PK Impact", get: (h) => h.pk, se: (h) => h.pk_se, avg: 0, fmt: sgn(2) },
  { key: "fin", label: "Finishing", get: (h) => h.fin, se: (h) => h.fin_sd, avg: 1, fmt: (v) => `${v.toFixed(2)}×` },
];
const GOALIE: Series[] = [
  { key: "gk", label: "Goaltending", get: (h) => (h.gk_q == null ? null : (1 - h.gk_q) * 100),
    se: (h) => (h.gk_q_sd == null ? null : h.gk_q_sd * 100), avg: 0, fmt: sgn(1) },
];

interface Pt { t: number; date: string; season: number; v: number; lo: number | null; hi: number | null; i: number; past?: boolean }

const PER60 = new Set(["ev_net", "ev_off", "ev_def", "pp", "pk"]);   // expected goals per 60 minutes

/** Where career.json keeps each rating and its standard error in a season's row. */
const PAST: Record<string, [number, number]> = { ev_net: [2, 3], ev_off: [5, 6], ev_def: [7, 8] };
const PAST_STEP = 3;   // room a one-a-season point takes, against 1 for a dated snapshot
const when = (p: Pt) => (p.past ? `${seasonLabel(p.season)} season` : niceDate(p.date));

/** Rating over time: one line per snapshot date with its range as a band. Loads the 3.4 MB history file lazily.
 *  Skaters' 5v5 ratings also get one point for each earlier season, from the rebuilt ratings in `past`. */
export function RatingHistory({ playerId, goalie, past, given }: { playerId: number; goalie: boolean; past?: "career.json" | "career_d.json";
  /** a PWHL player's own ratings by date; nothing is loaded */ given?: HistoryRow[] }) {
  const file = useLoad(given ? "no-history" : "ratings_history", () => (given ? Promise.resolve([] as HistoryRow[]) : loadCsv<HistoryRow>("ratings_history.csv")));
  const hist = given ? { data: given, error: null } : file, [his, him] = given ? ["her", "her"] : ["his", "him"];
  const series = goalie ? GOALIE : SKATER;
  const [key, setKey] = useState(series[0].key);
  const s = series.find((x) => x.key === key) ?? series[0];
  const { ref, width } = useElementSize();
  const [hover, setHover] = useState<number | null>(null);
  const level = getLevel();
  const earlier = useLoad(`rating-past-${past}`, () => (past ? loadJson<CareerFile>(past) : Promise.resolve(null)));
  const goalieYears = useLoad(`rating-past-goalie-${goalie && !given}`, () => (goalie && !given ? loadCsv<GoalieSeasonRow>("goalie_history.csv") : Promise.resolve([] as GoalieSeasonRow[])));

  const pts: Pt[] = useMemo(() => {
    if (!hist.data) return [];
    const zz = z();
    const dated = hist.data.filter((h) => h.player_id === playerId).flatMap((h) => {
      const v = s.get(h);
      if (v == null || Number.isNaN(v)) return [];
      const se = s.se(h);
      const ok = se != null && !Number.isNaN(se);
      return [{ t: Date.parse(`${h.date}T12:00:00Z`), date: h.date, season: h.season, v,
        lo: ok ? v - zz * se! : null, hi: ok ? v + zz * se! : null, i: 0 } as Pt];
    });
    // earlier seasons, only up to where the dated snapshots of this rating begin
    const at = PAST[s.key];
    const firstDated = Math.min(20252026, ...dated.map((p) => p.season));
    const old = (at ? earlier.data?.players[playerId]?.i ?? [] : []).filter((r) => r[0] > 20102011 && r[0] < firstDated).map((r): Pt => {
      const date = `${r[0] % 10000}-04-15`, v = r[at![0]], se = r[at![1]];
      return { t: Date.parse(`${date}T12:00:00Z`), date, season: r[0], v, lo: v - zz * se, hi: v + zz * se, i: 0, past: true };
    });
    const years = (goalieYears.data ?? []).filter((r) => r.player_id === playerId && r.season < firstDated).map((r): Pt => {
      const date = `${r.season % 10000}-04-15`;
      return { t: Date.parse(`${date}T12:00:00Z`), date, season: r.season, v: r.talent, lo: r.talent - zz * r.talent_se, hi: r.talent + zz * r.talent_se, i: 0, past: true };
    });
    return [...old, ...years, ...dated].sort((a, b) => a.t - b.t);
    // level is read through z(); re-run when it changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hist.data, earlier.data, goalieYears.data, playerId, s, level]);

  // break the line where there's a long gap (off-season, or a season he didn't play); points are spaced by snapshot,
  // not by calendar date, so the summer doesn't take a third of the width
  const runs: Pt[][] = [];
  let slot = 0;
  for (const p of pts) {
    const last = runs[runs.length - 1];
    const prev = last?.[last.length - 1];
    const joined = prev && (p.past ? prev.past && p.season - prev.season === 10001
      : !prev.past && p.t - prev.t <= 60 * 86400e3 && p.season === prev.season);
    if (!joined) {
      if (last) slot += 2;
      runs.push([p]);
    } else last.push(p);
    p.i = slot;
    slot += p.past ? PAST_STEP : 1;
  }
  const W = Math.max(width, 280), H = 200, padL = 44, padR = 46, padT = 12, padB = 28;
  const t0 = 0, t1 = Math.max(slot - 1, 1);
  const zoomId = useId().replace(/:/g, "");
  const pickR = (x: number) => {
    let best = 0, bd = Infinity;
    pts.forEach((p, i) => { const d = Math.abs(p.i - x); if (d < bd) { bd = d; best = i; } });
    setHover(pts.length ? best : null);
  };
  const zp = useZoomPan({ domain: [t0, t1], minSpan: 4, W, padL, padR, resetKey: `${playerId}|${key}`, onHover: pickR, onTap: pickR });
  const [va, vb] = zp.view;
  const inView = (x: number) => x >= padL - 0.5 && x <= W - padR + 0.5;
  if (hist.error) return <LoadError message={hist.error} />;
  const ys = pts.flatMap((p) => [p.v, p.lo ?? p.v, p.hi ?? p.v]).concat(s.avg);
  const yMin = Math.min(...ys), yMax = Math.max(...ys);
  const pad = (yMax - yMin) * 0.08 || 0.1;
  const y0 = yMin - pad, y1 = yMax + pad;
  const X = (i: number) => padL + ((i - va) / Math.max(vb - va, 1e-6)) * (W - padL - padR);
  const Y = (v: number) => padT + (1 - (v - y0) / (y1 - y0)) * (H - padT - padB);

  const line = (r: Pt[]) => r.map((p, i) => `${i ? "L" : "M"}${X(p.i).toFixed(1)},${Y(p.v).toFixed(1)}`).join("");
  const band = (r: Pt[]) => {
    const b = r.filter((p) => p.lo != null && p.hi != null);
    if (b.length < 2) return "";
    return b.map((p, i) => `${i ? "L" : "M"}${X(p.i).toFixed(1)},${Y(p.hi!).toFixed(1)}`).join("")
      + [...b].reverse().map((p) => `L${X(p.i).toFixed(1)},${Y(p.lo!).toFixed(1)}`).join("") + "Z";
  };
  const ticks = niceTicks(y0, y1, 3);
  // label from the newest back, skipping seasons too close to the last one labelled
  const seasons = [...new Set(pts.map((p) => p.season))].reverse().reduce<{ se: number; x: number }[]>((out, se) => {
    const x = X(pts.find((p) => p.season === se)!.i);
    if (!out.length || out[out.length - 1].x - x >= 48) out.push({ se, x });
    return out;
  }, []);
  const h = hover != null ? pts[hover] : null;
  const lastPt = pts[pts.length - 1];
  // the answer: where he is now, where this season's line started, and since when it has cleared average
  const run = runs[runs.length - 1] ?? [];
  const side = (p: Pt) => (p.lo != null && p.lo > s.avg ? 1 : p.hi != null && p.hi < s.avg ? -1 : 0);
  const nowSide = lastPt ? side(lastPt) : 0;
  let since: Pt | null = null;
  if (nowSide) for (let i = run.length - 1; i >= 0 && side(run[i]) === nowSide; i--) since = run[i];
  const better = s.key === "ev_def" || s.key === "pk" ? "fewer chances against" : "";
  const nowWords = nowSide > 0 ? "clearly above average" : nowSide < 0 ? "clearly below average" : "can't tell from average";

  return (
    <Stack gap={6}>
      <SegmentedControl size="xs" value={s.key} onChange={setKey} data={series.map((x) => ({ value: x.key, label: x.label }))}
        aria-label="Which rating" style={{ alignSelf: "flex-start", maxWidth: "100%", overflowX: "auto" }} />
      {lastPt && (
        <Answer small title={<>{s.label} {s.fmt(lastPt.v)}{PER60.has(s.key) ? " xG/60" : ""} now: <span className={nowSide > 0 ? "good" : nowSide < 0 ? "bad" : ""}>{nowWords}</span></>}
          sub={`${run.length > 1 ? (run[0].past ? `${s.fmt(run[0].v)} in ${seasonLabel(run[0].season)}.` : `${s.fmt(run[0].v)} at ${his} first ${seasonLabel(run[0].season)} rating (${niceDate(run[0].date, false)}).`) : ""}${since && since !== run[0] ? ` Clear of average since ${niceDate(since.date, false)}.` : since ? " Clear of average all season." : ""}${better ? ` Positive = ${better}.` : ""}`} />
      )}
      <div ref={ref} className="panel" style={{ padding: 8, position: "relative" }}>
        {!hist.data ? <Loading /> : !pts.length ? (
          <Text size="sm" c="dimmed" p="sm">No {s.label} history for {him} yet{["ev_net", "ev_off", "ev_def", "pp", "pk"].includes(s.key) ? " (5v5, PP and PK snapshots start in 2025-26)" : ""}.</Text>
        ) : (
          <>
            <svg ref={zp.svgRef} width="100%" viewBox={`0 0 ${W} ${H}`} role="img" {...zp.bind} onPointerLeave={(e) => { if (e.pointerType === "mouse") setHover(null); }}
              aria-label={`${s.label} over time: ${s.fmt(pts[0].v)} ${pts[0].past ? "in the " : "on "}${when(pts[0])}, ${s.fmt(lastPt.v)} on ${niceDate(lastPt.date)}`}
              style={{ display: "block", touchAction: "pan-y", cursor: zp.dragging ? "grabbing" : "crosshair", userSelect: "none" }}>
              <defs><clipPath id={zoomId}><rect x={padL} y={0} width={W - padL - padR} height={H} /></clipPath></defs>
              {ticks.map((tk) => (
                <g key={tk}>
                  <line x1={padL} x2={W - padR} y1={Y(tk)} y2={Y(tk)} stroke="var(--mantine-color-default-border)" strokeWidth={1} />
                  <text x={padL - 6} y={Y(tk) + 4} textAnchor="end" fontSize={11} fill="var(--mantine-color-dimmed)" className="num">{s.fmt(tk)}</text>
                </g>
              ))}
              <line x1={padL} x2={W - padR} y1={Y(s.avg)} y2={Y(s.avg)} stroke="var(--mantine-color-dimmed)" strokeWidth={1} />
              <text x={padL + 4} y={Y(s.avg) - 4} fontSize={10} fill="var(--mantine-color-dimmed)" stroke="var(--mantine-color-body)" strokeWidth={3} paintOrder="stroke">average</text>
              {seasons.filter(({ x }) => inView(x)).map(({ se, x }) => (
                <g key={se}>
                  <line x1={x} x2={x} y1={padT} y2={H - padB} stroke="var(--mantine-color-default-border)" strokeWidth={1} />
                  <text x={x + 3} y={H - padB + 16} fontSize={11} fill="var(--mantine-color-dimmed)">{seasonLabel(se)}</text>
                </g>
              ))}
              {runs.map((r, i) => <path key={`b${i}`} d={band(r)} fill="var(--mantine-color-text)" opacity={0.1} clipPath={`url(#${zoomId})`} />)}
              {runs.map((r, i) => <path key={`l${i}`} d={line(r)} fill="none" stroke="var(--mantine-color-text)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" clipPath={`url(#${zoomId})`} />)}
              {pts.filter((p) => p.past && inView(X(p.i))).map((p) => (
                <circle key={p.season} cx={X(p.i)} cy={Y(p.v)} r={3} fill="var(--mantine-color-body)" stroke="var(--mantine-color-text)" strokeWidth={1.5} />
              ))}
              <circle cx={X(lastPt.i)} cy={Y(lastPt.v)} r={4} fill="var(--mantine-color-text)" stroke="var(--mantine-color-body)" strokeWidth={2} clipPath={`url(#${zoomId})`} />
              {inView(X(lastPt.i)) && <text x={X(lastPt.i) + 7} y={Y(lastPt.v) + 4} fontSize={12} fontWeight={700} fill="var(--mantine-color-text)" className="num">{s.fmt(lastPt.v)}</text>}
              {h && inView(X(h.i)) && (
                <g pointerEvents="none">
                  <line x1={X(h.i)} x2={X(h.i)} y1={padT} y2={H - padB} stroke="var(--mantine-color-dimmed)" strokeWidth={1} />
                  <circle cx={X(h.i)} cy={Y(h.v)} r={5} fill="var(--mantine-color-text)" stroke="var(--mantine-color-body)" strokeWidth={2} />
                </g>
              )}
            </svg>
            <Text size="xs" mih={18} lh={1.35} aria-live="polite">
              {h && inView(X(h.i))
                ? <><b>{when(h)}</b> · <b className="num">{s.fmt(h.v)}</b>{h.lo != null && <span className="num"> · {level}% range {s.fmt(h.lo)} to {s.fmt(h.hi!)}</span>}</>
                : <Text span size="xs" c="dimmed">Tap the line to read a date.</Text>}
            </Text>
          </>
        )}
      </div>
      {hist.data && pts.length > 0 && <ZoomBar zp={zp} />}
      <KeyLine items={[[<Glyph kind="line" />, `${his} number by date`], [<Glyph kind="band" />, `${level}% range`],
        ...(pts.some((p) => p.past) ? [["Open dots", goalie ? "talent at the end of each season, from the last five seasons" : "one rating per season, rebuilt for the years before 2025-26"] as [string, string]] : []),
        ...(s.key === "fin" ? [["Finishing", "pools every season since 2021-22, so it moves slowly"] as [string, string]] : [])]} />
    </Stack>
  );
}

function niceTicks(lo: number, hi: number, n: number): number[] {
  const step0 = (hi - lo) / n;
  const mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((x) => x >= step0) ?? 10 * mag;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(Number(v.toFixed(6)));
  return out;
}
