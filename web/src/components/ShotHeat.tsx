import { SegmentedControl, Text } from "@mantine/core";
import { useId, useMemo, useState } from "react";
import { loadCsv, useLoad } from "../data";
import { fmt } from "../format";
import { useZoomPan2D } from "../lib/useZoomPan2D";
import { Loading } from "./States";
import { ZoomBar } from "./ZoomControls";

interface Shot { shooter: number; goalie: number | null; result: "G" | "S" | "M"; x: number; y: number; state: string; xg: number }

const CELL = 2, SIGMA = 5;   // feet: grid size and smoothing radius
const pad = 2, X = (x: number) => pad + (x - 25), Y = (y: number) => pad + 42.5 - y, H = 85;
const OUTLINE = `M${X(25)},${pad} H${X(72)} A28,28 0 0 1 ${X(100)},${pad + 28} V${pad + H - 28} A28,28 0 0 1 ${X(72)},${pad + H} H${X(25)}`;

/** Smoothed shot count per cell, and how far goals sit from xG there in units of ordinary luck (z). */
function grid(shots: Shot[]) {
  const cells: { x: number; y: number; n: number; z: number }[] = [];
  for (let x = 25; x < 100; x += CELL) for (let y = -43; y < 43; y += CELL) {
    let n = 0, diff = 0, variance = 0;
    for (const s of shots) {
      const d2 = (Math.max(25, s.x) - x - CELL / 2) ** 2 + (s.y - y - CELL / 2) ** 2;
      if (d2 > 9 * SIGMA * SIGMA) continue;
      const w = Math.exp(-d2 / (2 * SIGMA * SIGMA));
      n += w;
      diff += w * ((s.result === "G" ? 1 : 0) - s.xg);
      variance += w * w * s.xg * (1 - s.xg);
    }
    // the added 0.25 keeps a lone shot in an empty area from lighting up
    if (n > 0.05) cells.push({ x, y, n, z: diff / Math.sqrt(variance + 0.25) });
  }
  return cells;
}

/** Heat map of this season's unblocked shots a goalie faced or a skater took. */
export function ShotHeat({ id, season, gameIds, goalie = false }: { id: number; season: string; gameIds: number[]; goalie?: boolean }) {
  const [mode, setMode] = useState("volume");
  const clip = useId();
  const zp = useZoomPan2D({ W: 79, H: 89, resetKey: id });
  const data = useLoad(`shot-heat-${goalie ? "g" : "s"}-${id}-${gameIds.length}`, async () => {
    const parts = await Promise.all(gameIds.map((g) => loadCsv<Shot>(`games/${season}/${g}.csv`).catch(() => [] as Shot[])));
    // empty-net shots are left out: no goalie to beat
    return parts.flat().filter((s) => (goalie ? s.goalie === id : s.shooter === id && s.goalie != null));
  });
  const cells = useMemo(() => grid(data.data ?? []), [data.data]);
  if (data.error) return null;
  if (!data.data) return <Loading />;
  const shots = data.data;
  if (!shots.length) return <Text size="sm" c="dimmed">No shot locations for his games yet.</Text>;
  const goals = shots.filter((s) => s.result === "G").length, xg = shots.reduce((t, s) => t + s.xg, 0);
  const max = Math.max(...cells.map((c) => c.n));
  // blue is good for the player: a skater scoring above xG, a goalie allowing fewer than xG
  const fill = (z: number) => ((goalie ? z < 0 : z > 0) ? "var(--good)" : "var(--bad)");
  return (
    <div className="panel" style={{ padding: 8 }}>
      <SegmentedControl size="xs" mb={6} value={mode} onChange={setMode}
        data={[{ value: "volume", label: "Volume" }, { value: "delta", label: "vs Expected" }]} />
      <svg ref={zp.svgRef} width="100%" viewBox={zp.viewBox} role="img" {...zp.bind}
        style={{ display: "block", maxWidth: 520, touchAction: zp.touchAction, cursor: zp.cursor, userSelect: "none" }}
        aria-label={`Heat map of ${shots.length} unblocked shots, ${goals} goals on ${fmt(xg, 1)} expected`}>
        <clipPath id={clip}><path d={`${OUTLINE} Z`} /></clipPath>
        <g clipPath={`url(#${clip})`}>
          {cells.map((c) => (
            <rect key={`${c.x},${c.y}`} x={X(c.x)} y={Y(c.y + CELL)} width={CELL + 0.05} height={CELL + 0.05}
              fill={mode === "volume" ? "var(--mantine-color-orange-6)" : fill(c.z)}
              opacity={mode === "volume" ? 0.9 * Math.sqrt(c.n / max) : 0.9 * Math.min(1, Math.abs(c.z) / 2.5)} />
          ))}
        </g>
        <path d={OUTLINE} fill="none" stroke="var(--mantine-color-default-border)" strokeWidth={0.6} />
        <line x1={X(25)} x2={X(25)} y1={pad} y2={pad + H} stroke="var(--good)" strokeWidth={0.8} opacity={0.4} />
        <line x1={X(89)} x2={X(89)} y1={Y(40)} y2={Y(-40)} stroke="var(--bad)" strokeWidth={0.4} opacity={0.5} />
        {[22, -22].map((y) => <circle key={y} cx={X(69)} cy={Y(y)} r={15} fill="none" stroke="var(--mantine-color-dimmed)" strokeWidth={0.3} opacity={0.6} />)}
        <rect x={X(89)} y={Y(3)} width={2} height={6} fill="var(--mantine-color-dimmed)" />
      </svg>
      <ZoomBar zp={zp} />
      <Text size="xs" c="dimmed" mt={4} className="prose">
        {shots.length} unblocked shots {goalie ? "faced" : "taken"}, {goals} goals on {fmt(xg, 1)} xG; empty nets left out.{" "}
        {mode === "volume"
          ? "Darker: more shots from that area."
          : `Blue: ${goalie ? "fewer goals allowed" : "more goals"} than expected; red: ${goalie ? "more" : "fewer"}. Faint areas are within ordinary luck. One season is a small sample for any single spot.`}
      </Text>
    </div>
  );
}
