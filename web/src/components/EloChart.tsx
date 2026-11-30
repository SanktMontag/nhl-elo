import { Text } from "@mantine/core";
import { useElementSize } from "@mantine/hooks";
import { useState } from "react";
import { niceDate } from "../format";
import { resultWord, type EloTeamGame } from "../lib/teams";

/** A team's ELO after each game this season: one ink line, the 1500 average as a labelled hairline, hover readout. */
export function EloChart({ games }: { games: EloTeamGame[] }) {
  const { ref, width } = useElementSize();
  const [hover, setHover] = useState<number | null>(null);
  if (!games.length) return <Text size="sm" c="dimmed">No games yet.</Text>;

  // start at the pre-season rating, then one point per game
  const pts = [{ v: games[0].ELO, g: null as EloTeamGame | null }, ...games.map((g) => ({ v: g["ELO Post Game"], g }))];
  const W = Math.max(width, 280), H = 200, padL = 40, padR = 12, padT = 10, padB = 24;
  const vs = pts.map((p) => p.v).concat(1500);
  const lo = Math.min(...vs), hi = Math.max(...vs);
  const pad = Math.max((hi - lo) * 0.1, 10);
  const y0 = Math.floor((lo - pad) / 10) * 10, y1 = Math.ceil((hi + pad) / 10) * 10;
  const X = (i: number) => padL + (pts.length === 1 ? 0.5 : i / (pts.length - 1)) * (W - padL - padR);
  const Y = (v: number) => padT + (1 - (v - y0) / (y1 - y0)) * (H - padT - padB);
  const step = [10, 20, 25, 50, 100].find((s) => (y1 - y0) / s <= 5) ?? 100;
  const ticks: number[] = [];
  for (let v = Math.ceil(y0 / step) * step; v <= y1; v += step) ticks.push(v);
  const d = pts.map((p, i) => `${i ? "L" : "M"}${X(i).toFixed(1)},${Y(p.v).toFixed(1)}`).join("");
  // month labels at the first game of each month
  const months: { i: number; label: string }[] = [];
  games.forEach((g, k) => {
    const m = g.Date.slice(0, 7);
    if (!months.length || months[months.length - 1].label !== m) months.push({ i: k + 1, label: m });
  });
  const h = hover != null ? pts[hover] : null;
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const i = Math.round((((e.clientX - box.left) / box.width) * W - padL) / ((W - padL - padR) / Math.max(pts.length - 1, 1)));
    setHover(Math.max(0, Math.min(pts.length - 1, i)));
  };
  const last = pts[pts.length - 1];

  return (
    <div ref={ref} className="panel" style={{ padding: 8, position: "relative" }}>
      <svg width="100%" viewBox={`0 0 ${W} ${H}`} role="img" onPointerMove={onMove} onPointerLeave={() => setHover(null)}
        aria-label={`ELO this season: ${pts[0].v} before the first game, ${last.v} now`} style={{ display: "block", touchAction: "pan-y" }}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={padL} x2={W - padR} y1={Y(t)} y2={Y(t)} stroke="var(--mantine-color-default-border)" strokeWidth={1} />
            <text x={padL - 6} y={Y(t) + 4} textAnchor="end" fontSize={11} fill="var(--mantine-color-dimmed)" className="num">{t}</text>
          </g>
        ))}
        <line x1={padL} x2={W - padR} y1={Y(1500)} y2={Y(1500)} stroke="var(--mantine-color-dimmed)" strokeWidth={1} />
        <text x={W - padR} y={Y(1500) - 4} textAnchor="end" fontSize={11} fill="var(--mantine-color-dimmed)">average (1500)</text>
        {months.map(({ i, label }) => (
          <text key={label} x={X(i)} y={H - 6} fontSize={11} fill="var(--mantine-color-dimmed)">
            {new Date(`${label}-15T12:00:00Z`).toLocaleDateString("en-US", { month: "short", timeZone: "UTC" })}
          </text>
        ))}
        <path d={d} fill="none" stroke="var(--mantine-color-text)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        <circle cx={X(pts.length - 1)} cy={Y(last.v)} r={4} fill="var(--mantine-color-text)" stroke="var(--mantine-color-body)" strokeWidth={2} />
        {h && hover != null && (
          <g pointerEvents="none">
            <line x1={X(hover)} x2={X(hover)} y1={padT} y2={H - padB} stroke="var(--mantine-color-dimmed)" strokeWidth={1} />
            <circle cx={X(hover)} cy={Y(h.v)} r={5} fill="var(--mantine-color-text)" stroke="var(--mantine-color-body)" strokeWidth={2} />
          </g>
        )}
      </svg>
      {h && hover != null && (
        <div className="chart-tip" style={{ left: `clamp(8px, ${(X(hover) / W) * 100}% - 70px, calc(100% - 158px))` }}>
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
  );
}
