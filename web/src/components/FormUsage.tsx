import { useZoomPan } from "../lib/useZoomPan";
import { ZoomBar } from "./ZoomControls";
import { SegmentedControl, Table, Text } from "@mantine/core";
import { useElementSize } from "@mantine/hooks";
import { useId, useState } from "react";
import type { GameRow } from "../data";
import { mmss, niceDate } from "../format";
import { Th } from "./HeadTip";
import { Answer } from "./Answer";

const n = (v: number | null | undefined) => (v == null || Number.isNaN(v) ? 0 : v);
const WINDOW = 10;

/** Rolling 10-game form: on-ice 5v5 xG share, or his own xG per 60. One ink line, its season average dashed-free as a hairline. */
export function FormChart({ games }: { games: GameRow[] }) {
  const [metric, setMetric] = useState<"share" | "ixg">("share");
  const { ref, width } = useElementSize();
  const [hover, setHover] = useState<number | null>(null);
  const g = [...games].filter((x) => x.toi > 0).sort((a, b) => a.date.localeCompare(b.date) || a.game_id - b.game_id);
  const W = Math.max(width, 280), padL = 40, padR = 64;
  const zoomId = useId().replace(/:/g, "");
  const pickI = (x: number) => setHover(Math.max(0, Math.min(g.length - WINDOW, Math.round(x))));
  const zp = useZoomPan({ domain: [0, Math.max(g.length - WINDOW, 1)], minSpan: 4, W, padL, padR, resetKey: g[0]?.game_id ?? 0, onHover: pickI, onTap: pickI });
  const [va, vb] = zp.view;
  if (g.length < WINDOW) return <Text size="sm" c="dimmed">Form needs at least {WINDOW} games; he has {g.length} this season.</Text>;
  const val = (rows: GameRow[]) => {
    if (metric === "share") {
      const sh = rows.filter((r) => r.has_shifts);
      const f = sh.reduce((s, r) => s + n(r.oi_xgf_5v5), 0), a = sh.reduce((s, r) => s + n(r.oi_xga_5v5), 0);
      return f + a > 0 ? f / (f + a) : null;
    }
    const t = rows.reduce((s, r) => s + n(r.toi), 0);
    return t > 0 ? (60 * rows.reduce((s, r) => s + n(r.ixg), 0)) / t : null;
  };
  const pts = g.slice(WINDOW - 1).map((x, i) => ({ g: x, v: val(g.slice(i, i + WINDOW)) }));
  const season = val(g);
  const ref0 = metric === "share" ? 0.5 : null;
  const vs = pts.map((p) => p.v).filter((v): v is number => v != null).concat(season ?? [], ref0 ?? []);
  const lo = Math.min(...vs), hi = Math.max(...vs), pad = (hi - lo) * 0.12 || 0.05;
  const y0 = lo - pad, y1 = hi + pad;
  const H = 180, padT = 10, padB = 22;
  const X = (i: number) => padL + ((i - va) / Math.max(vb - va, 1e-6)) * (W - padL - padR);
  const Y = (v: number) => padT + (1 - (v - y0) / (y1 - y0)) * (H - padT - padB);
  const fmt = (v: number) => (metric === "share" ? `${(v * 100).toFixed(0)}%` : v.toFixed(2));
  const d = pts.map((p, i) => (p.v == null ? "" : `${i && pts[i - 1].v != null ? "L" : "M"}${X(i).toFixed(1)},${Y(p.v).toFixed(1)}`)).join("");
  const h = hover != null ? pts[hover] : null;
  // the answer: the last 10 games against the season, and against the range of his own 10-game stretches
  const vals = pts.map((p) => p.v).filter((v): v is number => v != null);
  const last = pts[pts.length - 1].v, vmin = Math.min(...vals), vmax = Math.max(...vals);
  const what = metric === "share" ? "of the 5v5 chances with him on" : "expected goals of his own per 60";
  const where = last == null ? "" : vals.length > 3 && last >= vmax ? "his best stretch of the season" : vals.length > 3 && last <= vmin ? "his worst stretch of the season"
    : "inside his normal swings";

  return (
    <div>
      {last != null && season != null && (
        <Answer small title={`Last ${WINDOW} games: ${fmt(last)} ${what}`}
          sub={`Season ${fmt(season)}; ${where}. His ${WINDOW}-game stretches have run ${fmt(vmin)} to ${fmt(vmax)}: ten games is a small sample, so swings like these are mostly luck and linemates.`} />
      )}
      <SegmentedControl size="xs" mb={6} value={metric} onChange={(v) => setMetric(v as "share" | "ixg")}
        data={[{ value: "share", label: "On-ice 5v5 xG share" }, { value: "ixg", label: "His xG per 60" }]} />
      <div ref={ref} className="panel" style={{ padding: 8, position: "relative" }}>
        <svg ref={zp.svgRef} width="100%" viewBox={`0 0 ${W} ${H}`} role="img" style={{ display: "block", touchAction: "pan-y", cursor: zp.dragging ? "grabbing" : "crosshair", userSelect: "none" }}
          aria-label={`Rolling ${WINDOW}-game ${metric === "share" ? "on-ice 5v5 xG share" : "individual xG per 60"}`}
          {...zp.bind} onPointerLeave={(e) => { if (e.pointerType === "mouse") setHover(null); }}>
          <defs><clipPath id={zoomId}><rect x={padL} y={0} width={W - padL - padR} height={H} /></clipPath></defs>
          {[y0 + (y1 - y0) * 0.1, (y0 + y1) / 2, y1 - (y1 - y0) * 0.1].map((v) => (
            <g key={v}>
              <line x1={padL} x2={W - padR} y1={Y(v)} y2={Y(v)} stroke="var(--mantine-color-default-border)" strokeWidth={1} />
              <text x={padL - 6} y={Y(v) + 4} textAnchor="end" fontSize={11} fill="var(--mantine-color-dimmed)">{fmt(v)}</text>
            </g>
          ))}
          {ref0 != null && <><line x1={padL} x2={W - padR} y1={Y(ref0)} y2={Y(ref0)} stroke="var(--mantine-color-dimmed)" strokeWidth={1} />
            <text x={W - padR + 4} y={Y(ref0) + 4} fontSize={11} fill="var(--mantine-color-dimmed)">50%</text></>}
          {season != null && <><line x1={padL} x2={W - padR} y1={Y(season)} y2={Y(season)} stroke="var(--mantine-color-text)" strokeWidth={1} opacity={0.35} />
            <text x={W - padR + 4} y={Y(season) + (ref0 != null && Math.abs(Y(season) - Y(ref0)) < 12 ? 14 : 4)} fontSize={11} fill="var(--mantine-color-dimmed)">season</text></>}
          <path d={d} fill="none" stroke="var(--mantine-color-text)" strokeWidth={2} strokeLinejoin="round" clipPath={`url(#${zoomId})`} />
          {pts[pts.length - 1].v != null && X(pts.length - 1) <= W - padR + 0.5 && (
            <g pointerEvents="none">
              <circle cx={X(pts.length - 1)} cy={Y(pts[pts.length - 1].v!)} r={4} fill="var(--mantine-color-text)" stroke="var(--mantine-color-body)" strokeWidth={2} />
            </g>
          )}
          {hover != null && X(hover) >= padL && X(hover) <= W - padR && <line x1={X(hover)} x2={X(hover)} y1={padT} y2={H - padB} stroke="var(--mantine-color-dimmed)" strokeWidth={1} pointerEvents="none" />}
          <text x={padL} y={H - 6} fontSize={11} fill="var(--mantine-color-dimmed)">{niceDate(pts[Math.min(pts.length - 1, Math.max(0, Math.ceil(va)))].g.date, false)}</text>
          <text x={W - padR} y={H - 6} fontSize={11} textAnchor="end" fill="var(--mantine-color-dimmed)">{niceDate(pts[Math.max(0, Math.min(pts.length - 1, Math.floor(vb)))].g.date, false)}</text>
        </svg>
        <Text size="xs" mih={18} lh={1.35} aria-live="polite">
          {h && hover != null && X(hover) >= padL && X(hover) <= W - padR
            ? <>{WINDOW} games to <b>{niceDate(h.g.date, false)}</b> · <b className="num">{h.v == null ? "–" : fmt(h.v)}</b></>
            : <Text span size="xs" c="dimmed">Tap the line to read a stretch.</Text>}
        </Text>
      </div>
      <ZoomBar zp={zp} />
      <Text size="xs" c="dimmed" mt={4} className="prose">
        Each point: his previous {WINDOW} games. Faint line: his season.{metric === "share" ? " Grey line: 50%, an even split." : ""}
      </Text>
    </div>
  );
}

/** Ice time per game by situation, with his rank among his team's skaters at his position on the power play. */
export function UsagePanel({ games, teamRows, id, pos, compact = false }: { games: GameRow[]; teamRows: GameRow[]; id: number; pos: string;
  /** one line per team instead of the table (the player page) */ compact?: boolean }) {
  const mine = games.filter((x) => x.toi > 0);
  if (!mine.length || !mine.some((x) => x.toi_pp != null)) return null;   // PP/PK minutes not published yet
  const teams = [...new Set(mine.map((x) => x.team))];
  const isD = pos === "D";
  const row = (t: string) => {
    const g = mine.filter((x) => x.team === t && x.has_shifts);
    const gp = Math.max(g.length, 1);
    const per = (k: "toi" | "toi_5v5" | "toi_pp" | "toi_pk") => g.reduce((s, x) => s + n(x[k]), 0) / gp;
    // rank on the team (same position group, 5+ games) by PP and PK minutes per game
    const mates = new Map<number, { gp: number; pp: number; pk: number }>();
    for (const r of teamRows) {
      if (r.team !== t || r.pos === "G" || (r.pos === "D") !== isD || !r.has_shifts || r.toi <= 0) continue;
      const m = mates.get(r.player_id) ?? { gp: 0, pp: 0, pk: 0 };
      m.gp++; m.pp += n(r.toi_pp); m.pk += n(r.toi_pk);
      mates.set(r.player_id, m);
    }
    const pool = [...mates.entries()].filter(([, m]) => m.gp >= 5);
    const rank = (k: "pp" | "pk") => {
      const sorted = pool.map(([p, m]) => [p, m[k] / m.gp] as const).sort((a, b) => b[1] - a[1]);
      const i = sorted.findIndex(([p]) => p === id);
      return i < 0 ? "–" : `#${i + 1} of ${sorted.length}`;
    };
    return { t, gp: g.length, all: per("toi"), ev: per("toi_5v5"), pp: per("toi_pp"), pk: per("toi_pk"), rpp: rank("pp"), rpk: rank("pk") };
  };
  const rows = teams.map(row);
  const word = isD ? "defencemen" : "forwards";
  if (compact) return (
    <div>
      {rows.map((r) => (
        <Text key={r.t} size="sm">
          {teams.length > 1 && <b>{r.t}: </b>}<b>{mmss(r.all)}</b> a game · {mmss(r.ev)} at 5v5 · {mmss(r.pp)} power play ({r.rpp} {word}) · {mmss(r.pk)} penalty kill ({r.rpk})
        </Text>
      ))}
      <Text size="xs" c="dimmed" mt={2}>Per game, in games with a shift chart. Ranks: by minutes among the team's {word} with 5+ games.</Text>
    </div>
  );
  return (
    <div>
      <Table.ScrollContainer minWidth={560}>
        <Table striped fz="sm" verticalSpacing={4} withTableBorder>
          <Table.Thead><Table.Tr>
            {teams.length > 1 && <Table.Th>Team</Table.Th>}<Table.Th ta="right">Games</Table.Th><Table.Th ta="right">All</Table.Th>
            <Th ta="right">5v5</Th><Th ta="right">Power play</Th><Th ta="right">PP rank</Th>
            <Th ta="right">Penalty kill</Th><Th ta="right">PK rank</Th>
          </Table.Tr></Table.Thead>
          <Table.Tbody>
            {rows.map((r) => (
              <Table.Tr key={r.t}>
                {teams.length > 1 && <Table.Td>{r.t}</Table.Td>}
                <Table.Td ta="right" className="num">{r.gp}</Table.Td><Table.Td ta="right" className="num">{mmss(r.all)}</Table.Td>
                <Table.Td ta="right" className="num">{mmss(r.ev)}</Table.Td><Table.Td ta="right" className="num">{mmss(r.pp)}</Table.Td>
                <Table.Td ta="right" className="num">{r.rpp}</Table.Td><Table.Td ta="right" className="num">{mmss(r.pk)}</Table.Td>
                <Table.Td ta="right" className="num">{r.rpk}</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      <Text size="xs" c="dimmed" mt={4} className="prose">
        Minutes per game in games with an NHL shift chart. Power play / penalty kill: his team had more / fewer skaters (a
        pulled goalie doesn't count). Ranks are among the team's {word} with 5+ games, by minutes per game.
      </Text>
    </div>
  );
}
