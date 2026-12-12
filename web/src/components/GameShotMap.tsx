import { Group, SegmentedControl, Text } from "@mantine/core";
import { useState } from "react";
import { fmt } from "../format";
import { useZoomPan2D } from "../lib/useZoomPan2D";
import { OUTLINE, pad, Rink, ROT, rot, VH, VW, X, Y } from "./ShotHeat";
import { TeamChip } from "./TeamStripe";
import { ZoomBar } from "./ZoomControls";

// One game's shots in the same clean style as the season heat maps, without bands (one game is far too few shots):
// the away team's attacking half on the left, the home team's on the right, each with the net at the top. Shots are
// small open circles sized by expected goals; goals are solid ink dots with a ring, so they stand out. Neither side
// gets a colour: one game is mostly luck, and the numbers above each half say who had more.

export interface MapShot { team: string; x: number; y: number; xg: number; goal: boolean; ev?: boolean; label: string }

const GAP = 6;

export function GameShotMap({ shots, A, H, pwhl = false, note }: { shots: MapShot[]; A: string; H: string; pwhl?: boolean; note?: string }) {
  const [sit, setSit] = useState("all");
  const [hover, setHover] = useState<number | null>(null);
  const W = 2 * VW + GAP;
  const zp = useZoomPan2D({ W, H: VH, resetKey: `${shots.length}-${sit}` });
  const hasEv = shots.some((s) => s.ev != null);
  const shown = shots.map((s, i) => ({ s, i })).filter(({ s }) => sit === "all" || s.ev);
  const sc = 1 / zp.k;
  const r = (xg: number) => (0.6 + Math.sqrt(xg) * 2.6) * sc;
  const ink = "var(--chart-more)", bg = "var(--mantine-color-body)";
  const side = (code: string) => {
    const mine = shown.filter(({ s }) => s.team === code).map(({ s }) => s);
    return { n: mine.length, g: mine.filter((s) => s.goal).length, xg: mine.reduce((t, s) => t + s.xg, 0) };
  };
  const hv = hover != null ? shots[hover] : null;
  return (
    <div className="panel" style={{ padding: 8, position: "relative" }}>
      {hasEv && (
        <SegmentedControl size="xs" mb={6} value={sit} onChange={setSit} color="dark"
          data={[{ value: "all", label: "All situations" }, { value: "ev", label: "Even strength" }]} />
      )}
      <Group grow gap={GAP} mb={2} wrap="nowrap">
        {[A, H].map((c) => {
          const t = side(c);
          return (
            <Group key={c} gap={6} wrap="wrap" style={{ rowGap: 0 }}>
              <Text fw={700} ff="heading"><TeamChip code={c} home={c === H} pwhl={pwhl} /></Text>
              <Text size="xs" c="dimmed" className="num">{t.n} shots · {t.g} {t.g === 1 ? "goal" : "goals"} on {fmt(t.xg, 1)} xG</Text>
            </Group>
          );
        })}
      </Group>
      <svg ref={zp.svgRef} width="100%" viewBox={zp.viewBox} role="img" {...zp.bind}
        style={{ display: "block", maxWidth: 900, touchAction: zp.touchAction, cursor: zp.cursor, userSelect: "none" }}
        aria-label={`Shot map: ${A}'s shots on the left, ${H}'s on the right, each attacking the net at the top`}
        onPointerLeave={(e) => { setHover(null); zp.bind.onPointerCancel(e); }}>
        {[A, H].map((c, k) => (
          <g key={c} transform={`translate(${k * (VW + GAP)},0)`}>
            <g transform={ROT}>
              <path d={`${OUTLINE} Z`} fill={bg} />
              <Rink />
              {/* shots first, then goals on top; within each, bigger chances first so small ones stay visible */}
              {shown.filter(({ s }) => s.team === c).sort((p, q) => Number(p.s.goal) - Number(q.s.goal) || q.s.xg - p.s.xg).map(({ s, i }) => (
                <g key={i} onPointerEnter={() => setHover(i)}>
                  {s.goal && <circle cx={X(Math.max(25, s.x))} cy={Y(s.y)} r={r(s.xg) + 1 * sc} fill="none" stroke={ink} strokeWidth={0.4 * sc} />}
                  <circle cx={X(Math.max(25, s.x))} cy={Y(s.y)} r={r(s.xg)}
                    fill={s.goal ? ink : "none"} stroke={s.goal ? bg : ink} strokeWidth={(s.goal ? 0.5 : 0.3) * sc}
                    opacity={s.goal ? 1 : hover === i ? 0.9 : 0.45} />
                </g>
              ))}
            </g>
          </g>
        ))}
        {[A, H].map((c, k) => {
          const p = rot(pad + 1, pad + 42.5);   // under the blue line, centred
          return <text key={c} x={k * (VW + GAP) + p.x} y={p.y - 1.4} fontSize={2.6} textAnchor="middle" fill="var(--mantine-color-dimmed)">{c} attack ↑</text>;
        })}
      </svg>
      <ZoomBar zp={zp} hint="Pinch or scroll to zoom; tap a circle for the shot." />
      {hv && (
        <div className="chart-tip" style={{ top: 40, left: 8 }}>
          <Text fz={12} fw={600}>{hv.goal ? "Goal" : "Shot"} · {hv.team}</Text>
          <Text fz={11} className="num">{hv.label} · xG {hv.xg.toFixed(2)}</Text>
        </div>
      )}
      <Text size="xs" c="dimmed" mt={4}>
        <b style={{ color: "var(--mantine-color-text)" }}>Solid ringed</b> goal · <b style={{ color: "var(--mantine-color-text)" }}>Open</b> saved or missed · <b style={{ color: "var(--mantine-color-text)" }}>Bigger</b> more xG.{note ? ` ${note}` : ""}
      </Text>
    </div>
  );
}
