import { Group, Text } from "@mantine/core";
import { useElementSize } from "@mantine/hooks";
import { useState } from "react";
import { niceDate } from "../format";
import { resultWord, type EloTeamGame } from "../lib/teams";
import { useZoomPan } from "../lib/useZoomPan";
import { ZoomControls } from "./ZoomControls";

/**
 * A team's ELO after each game this season: one ink line, the 1500 average as a labelled hairline, hover readout.
 * Scroll to zoom, drag to pan, double-click to reset (pinch and drag on a phone; a tap reads a game).
 */
export function EloChart({ games }: { games: EloTeamGame[] }) {
  return games.length ? <Chart games={games} /> : <Text size="sm" c="dimmed">No games yet.</Text>;
}

function Chart({ games }: { games: EloTeamGame[] }) {
  const { ref, width } = useElementSize();
  const [hover, setHover] = useState<number | null>(null);

  // start at the pre-season rating, then one point per game
  const pts = [{ v: games[0].ELO, g: null as EloTeamGame | null }, ...games.map((g) => ({ v: g["ELO Post Game"], g }))];
  const W = Math.max(width, 280), H = 210, padL = 40, padR = 46, padT = 18, padB = 24;
  const n = pts.length - 1;
  const pick = (x: number) => setHover(Math.max(0, Math.min(n, Math.round(x))));
  const zp = useZoomPan({ domain: [0, Math.max(n, 1)], minSpan: 4, W, padL, padR, resetKey: games[0].Date, onHover: pick, onTap: pick });
  const [va, vb] = zp.view;
  const X = (i: number) => padL + ((i - va) / Math.max(vb - va, 1e-6)) * (W - padL - padR);

  // y fits what is on screen
  const iLo = Math.max(0, Math.floor(va) - 1), iHi = Math.min(n, Math.ceil(vb) + 1);
  const vis = pts.slice(iLo, iHi + 1).map((p) => p.v);
  if (!zp.zoomed) vis.push(1500);
  const lo = Math.min(...vis), hi = Math.max(...vis);
  const pad = Math.max((hi - lo) * 0.1, 5);
  const y0 = Math.floor((lo - pad) / 5) * 5, y1 = Math.max(Math.ceil((hi + pad) / 5) * 5, y0 + 5);
  const Y = (v: number) => padT + (1 - (v - y0) / (y1 - y0)) * (H - padT - padB);
  const step = [5, 10, 20, 25, 50, 100].find((s) => (y1 - y0) / s <= 3) ?? 100;
  const ticks: number[] = [];
  for (let v = Math.ceil(y0 / step) * step; v <= y1; v += step) ticks.push(v);
  const d = pts.slice(iLo, iHi + 1).map((p, k) => `${k ? "L" : "M"}${X(iLo + k).toFixed(1)},${Y(p.v).toFixed(1)}`).join("");
  // month labels at the first game of each month
  const months: { i: number; label: string }[] = [];
  games.forEach((g, k) => {
    const m = g.Date.slice(0, 7);
    if (!months.length || months[months.length - 1].label !== m) months.push({ i: k + 1, label: m });
  });
  const h = hover != null ? pts[hover] : null;
  const last = pts[pts.length - 1];
  const clip = `elo-clip-${games[0].Date}`;
  const showTip = h && hover != null && X(hover) >= padL && X(hover) <= W - padR;

  return (
    <div>
      <div ref={ref} className="panel" style={{ padding: 8, position: "relative" }}>
        <svg ref={zp.svgRef} width="100%" viewBox={`0 0 ${W} ${H}`} role="img" {...zp.bind}
          onPointerLeave={(e) => { if (e.pointerType === "mouse") setHover(null); }}
          aria-label={`ELO this season: ${pts[0].v} before the first game, ${last.v} now. Scroll to zoom, drag to pan, double-click to reset.`}
          style={{ display: "block", touchAction: "pan-y", cursor: zp.dragging ? "grabbing" : "crosshair", userSelect: "none" }}>
          <defs><clipPath id={clip}><rect x={padL} y={0} width={W - padL - padR} height={H} /></clipPath></defs>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={padL} x2={W - padR} y1={Y(t)} y2={Y(t)} stroke="var(--mantine-color-default-border)" strokeWidth={1} />
              <text x={padL - 6} y={Y(t) + 4} textAnchor="end" fontSize={11} fill="var(--mantine-color-dimmed)" className="num">{t}</text>
            </g>
          ))}
          {1500 >= y0 && 1500 <= y1 && (
            <>
              <line x1={padL} x2={W - padR} y1={Y(1500)} y2={Y(1500)} stroke="var(--mantine-color-dimmed)" strokeWidth={1} />
              <text x={W - padR} y={Y(1500) - 4} textAnchor="end" fontSize={11} fill="var(--mantine-color-dimmed)">average (1500)</text>
            </>
          )}
          {months.filter(({ i }) => X(i) >= padL - 2 && X(i) <= W - padR - 18).map(({ i, label }) => (
            <text key={label} x={X(i)} y={H - 6} fontSize={11} fill="var(--mantine-color-dimmed)">
              {new Date(`${label}-15T12:00:00Z`).toLocaleDateString("en-US", { month: "short", timeZone: "UTC" })}
            </text>
          ))}
          <g clipPath={`url(#${clip})`}>
            <path d={d} fill="none" stroke="var(--mantine-color-text)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          </g>
          {X(n) <= W - padR && <>
            <circle cx={X(n)} cy={Y(last.v)} r={4.5} fill="var(--mantine-color-text)" stroke="var(--mantine-color-body)" strokeWidth={2} />
            <text x={X(n) + 8} y={Y(last.v) + 5} fontSize={15} fontWeight={700} fill="var(--mantine-color-text)" fontFamily="var(--mantine-font-family-headings)" className="num">{last.v}</text>
          </>}
          {!zp.zoomed && (() => {
            // the season's high and low, labelled like the cards (left out when they're the last point)
            const iHi = pts.reduce((b, p, i) => (p.v > pts[b].v ? i : b), 0), iLo = pts.reduce((b, p, i) => (p.v < pts[b].v ? i : b), 0);
            return [[iHi, "High", -8], [iLo, "Low", 16]].filter(([i]) => i !== n).map(([i, w, dy]) => (
              <g key={w as string} pointerEvents="none">
                <circle cx={X(i as number)} cy={Y(pts[i as number].v)} r={3.5} fill="var(--mantine-color-body)" stroke="var(--mantine-color-text)" strokeWidth={1.5} />
                <text x={X(i as number)} y={Y(pts[i as number].v) + (dy as number)} textAnchor="middle" fontSize={11} fontWeight={600} fill="var(--mantine-color-text)" className="num">{w} {pts[i as number].v}</text>
              </g>
            ));
          })()}
          {showTip && (
            <g pointerEvents="none">
              <line x1={X(hover!)} x2={X(hover!)} y1={padT} y2={H - padB} stroke="var(--mantine-color-dimmed)" strokeWidth={1} />
              <circle cx={X(hover!)} cy={Y(h.v)} r={5} fill="var(--mantine-color-text)" stroke="var(--mantine-color-body)" strokeWidth={2} />
            </g>
          )}
        </svg>
        {showTip && (
          <div className="chart-tip" style={{ left: `clamp(8px, ${(X(hover!) / W) * 100}% - 70px, calc(100% - 158px))` }}>
            {h.g ? (
              <>
                <Text fz={11} c="dimmed">{niceDate(h.g.Date, false)} · {h.g.Side === "Home" ? "vs" : "at"} {h.g.Opponent}</Text>
                <Text fz={12} fw={600}>{resultWord(h.g.Result)} {h.g.GF}–{h.g.GA}</Text>
                <Text fz={11} c="dimmed" className="num">ELO {h.v} ({h.g["+/- ELO"] > 0 ? "+" : "−"}{Math.abs(h.g["+/- ELO"]).toFixed(1)})</Text>
              </>
            ) : <Text fz={11} c="dimmed" className="num">Start of season: {h.v}</Text>}
          </div>
        )}
      </div>
      <Group justify="space-between" align="flex-start" wrap="nowrap" gap="xs" mt={4}>
        <Text size="xs" c="dimmed">Tap a game to read it. Pinch or scroll to zoom.</Text>
        <ZoomControls zoomed={zp.zoomed} onIn={() => zp.zoom(0.5)} onOut={() => zp.zoom(2)} onReset={zp.reset} />
      </Group>
    </div>
  );
}
