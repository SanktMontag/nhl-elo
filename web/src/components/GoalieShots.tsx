import { SegmentedControl, Text } from "@mantine/core";
import { useState } from "react";
import { loadCsv, useLoad } from "../data";
import { fmt } from "../format";
import { Loading } from "./States";
import { ZoomBar } from "./ZoomControls";
import { useZoomPan2D } from "../lib/useZoomPan2D";

interface Shot { team: string; goalie: number | null; result: "G" | "S" | "M"; shot_type: string; x: number; y: number; state: string; xg: number; xg_flurry: number }

/** Every unblocked shot he faced this season on one end of the rink, sized by xG; goals filled. */
export function GoalieShots({ id, season, gameIds }: { id: number; season: string; gameIds: number[] }) {
  const [which, setWhich] = useState("all");
  const zp = useZoomPan2D({ W: 79, H: 89, resetKey: `${id}-${which}` });
  const data = useLoad(`goalie-shots-${id}-${gameIds.length}`, async () => {
    const parts = await Promise.all(gameIds.map((g) => loadCsv<Shot>(`games/${season}/${g}.csv`).catch(() => [] as Shot[])));
    return parts.flat().filter((s) => s.goalie === id);
  });
  if (data.error) return null;
  if (!data.data) return <Loading />;
  const all = data.data;
  if (!all.length) return <Text size="sm" c="dimmed">Shot locations aren't published yet for his games.</Text>;
  const shown = all.filter((s) => which === "all" || (which === "ev" ? s.state === "EV" : s.result === "G"));
  const ga = all.filter((s) => s.result === "G").length, xga = all.reduce((t, s) => t + s.xg, 0);
  const close = all.filter((s) => Math.hypot(89 - s.x, s.y) <= 20);
  const cga = close.filter((s) => s.result === "G").length, cxg = close.reduce((t, s) => t + s.xg, 0);
  // offensive half from the shooter's view: net at x = 89 on the right
  const pad = 2, X = (x: number) => pad + (x - 25), Y = (y: number) => pad + 42.5 - y, H = 85;
  const sc = 1 / zp.k;   // circles and lines keep their screen size when zoomed, so crowded shots spread out
  const r = (xg: number) => (0.9 + Math.sqrt(xg) * 3.6) * sc;
  return (
    <div className="panel" style={{ padding: 8 }}>
      <SegmentedControl size="xs" mb={6} value={which} onChange={setWhich}
        data={[{ value: "all", label: "All shots" }, { value: "ev", label: "Even strength" }, { value: "goals", label: "Goals" }]} />
      <svg ref={zp.svgRef} width="100%" viewBox={zp.viewBox} role="img" {...zp.bind}
        style={{ display: "block", maxWidth: 520, touchAction: zp.touchAction, cursor: zp.cursor, userSelect: "none" }}
        aria-label={`${all.length} unblocked shots faced, ${ga} goals`}>
        <path d={`M${X(25)},${pad} H${X(72)} A28,28 0 0 1 ${X(100)},${pad + 28} V${pad + H - 28} A28,28 0 0 1 ${X(72)},${pad + H} H${X(25)}`}
          fill="none" stroke="var(--mantine-color-default-border)" strokeWidth={0.6} />
        <line x1={X(25)} x2={X(25)} y1={pad} y2={pad + H} stroke="var(--good)" strokeWidth={0.8} opacity={0.4} />
        <line x1={X(89)} x2={X(89)} y1={Y(40)} y2={Y(-40)} stroke="var(--bad)" strokeWidth={0.4} opacity={0.5} />
        {[22, -22].map((y) => <circle key={y} cx={X(69)} cy={Y(y)} r={15} fill="none" stroke="var(--mantine-color-default-border)" strokeWidth={0.4} />)}
        <circle cx={X(89)} cy={Y(0)} r={20} fill="none" stroke="var(--mantine-color-default-border)" strokeWidth={0.4} strokeDasharray="1 1" />
        <rect x={X(89)} y={Y(3)} width={2} height={6} fill="var(--mantine-color-dimmed)" />
        {shown.map((s, i) => (
          <circle key={i} cx={X(Math.max(25, s.x))} cy={Y(s.y)} r={r(s.xg)} fill={s.result === "G" ? "var(--bad)" : "transparent"}
            stroke={s.result === "G" ? "var(--bad)" : "var(--mantine-color-text)"} strokeWidth={0.5 * sc} opacity={s.result === "G" ? 0.85 : 0.45}>
            <title>{`${s.result === "G" ? "Goal" : s.result === "S" ? "Saved" : "Missed"} · ${s.shot_type} · xG ${s.xg.toFixed(2)} · ${s.team} ${s.state}`}</title>
          </circle>
        ))}
      </svg>
      <ZoomBar zp={zp} hint="Scroll or pinch to zoom, drag to pan, double-click to reset." />
      <Text size="xs" c="dimmed" mt={4} className="prose">
        {all.length} unblocked shots faced, {ga} goals on {fmt(xga, 1)} xG. Within 20 feet of the net (the dotted arc): {cga} goals
        on {fmt(cxg, 1)} xG from {close.length} shots. Circle size: xG; filled: goal. Long shots from beyond the blue line are drawn on it.
      </Text>
    </div>
  );
}
