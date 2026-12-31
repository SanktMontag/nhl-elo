import { Group, SegmentedControl, Text } from "@mantine/core";
import { contours } from "d3-contour";
import { useId, useMemo, useState } from "react";
import { loadCsv, loadJson, useLoad } from "../data";
import type { PwhlDetail } from "../lib/pwhl";
import { fmt } from "../format";
import { getLevel, z as zLevel } from "../lib/confidence";
import { useZoomPan2D } from "../lib/useZoomPan2D";
import { Loading } from "./States";
import { ZoomBar } from "./ZoomControls";

// A skater's or goalie's shot map as nested bands, each holding a stated share of the shots (25, 50, 75, 90%), drawn
// in ink and greys with the page's background between them: density is neither good nor bad, so it is never blue or
// red. "vs Expected" colours only the areas where goals differ from expected goals by more than luck at the reader's
// level, over a pale outline of where the shots came from. Rink lines are neutral grey. Drawn vertically, the net
// at the top: everything is computed in rink feet (net on the right) and turned a quarter-turn by ROT; text is placed
// with rot() so it stays upright. Goals are rings sized by their expected goals: a big ring is a good chance, a
// small one a long shot that went in.

interface Shot { team: string; shooter: number; goalie: number | null; result: "G" | "S" | "M"; x: number; y: number; state: string; xg: number }

export const pad = 2;
const NX = 76, NY = 86;               // 1-foot grid: x 25..100 (blue line to end boards), y 42.5..-42.5
export const X = (x: number) => pad + (x - 25), Y = (y: number) => pad + 42.5 - y;
export const VW = 85 + 2 * pad, VH = 75 + 2 * pad;     // the turned picture: 85 ft across, 75 ft from the blue line up to the boards
export const ROT = `matrix(0,-1,1,0,0,${VH})`;          // (X, Y) in rink drawing units → (Y, VH − X)
export const rot = (h: number, v: number) => ({ x: v, y: VH - h });
export const OUTLINE = `M${X(25)},${pad} H${X(72)} A28,28 0 0 1 ${X(100)},${pad + 28} V${pad + 85 - 28} A28,28 0 0 1 ${X(72)},${pad + 85} H${X(25)}`;
export const SHARES = [0.25, 0.5, 0.75, 0.9];
const SHADE = [0.85, 0.58, 0.34, 0.15];        // ink opacity per band, darkest = the quarter of shots in the tightest area
const SIGMA_Z = 5;                              // feet: smoothing for goals vs expected (as before)

/** The grid as a d3-contour MultiPolygon → SVG path (grid cell centres sit at +0.5). */
const pathOf = (rings: number[][][][]) => rings.map((poly) => poly.map((ring) =>
  `M${ring.map(([i, j]) => `${(pad + i - 0.5).toFixed(2)},${(pad + j - 0.5).toFixed(2)}`).join("L")}Z`).join("")).join("");

const at = (s: Shot) => ({ x: Math.max(25, s.x), y: s.y });   // long shots from beyond the blue line sit on it

/** Smoothed shot density on the grid, and the density levels that hold each share of the shots. */
function bands(shots: Shot[]) {
  const sigma = shots.length >= 400 ? 5 : shots.length >= 150 ? 6 : 7;   // feet; fewer shots, more smoothing
  const k = (dx: number, dy: number) => Math.exp(-(dx * dx + dy * dy) / (2 * sigma * sigma));
  const pts = shots.map(at), v = new Float64Array(NX * NY);
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
    const x = 25 + i, y = 42.5 - j;
    let s = 0;
    for (const p of pts) if (Math.abs(p.x - x) < 3 * sigma && Math.abs(p.y - y) < 3 * sigma) s += k(p.x - x, p.y - y);
    v[j * NX + i] = s;
  }
  // the density at each shot; the level that p of the shots sit above is the band edge holding p of them
  const atShot = pts.map((p) => pts.reduce((s, q) => s + k(q.x - p.x, q.y - p.y), 0)).sort((a, b) => a - b);
  const level = (p: number) => atShot[Math.max(0, Math.floor((1 - p) * atShot.length))];
  const gen = contours().size([NX, NY]);
  // labels sit along the line out from the net through the slot (y = 0), at each band's outer edge there;
  // bands whose edges are close get nudged up and down so the labels don't overlap
  const row = Math.round(NY / 2);
  let prev = Infinity, flip = 1;
  return SHARES.map((p) => {
    const t = level(p), c = gen.thresholds([t])(Array.from(v))[0];
    let i = 64;                                          // from the goal line out to the band, then to its outer edge
    while (i > 0 && v[row * NX + i] < t) i -= 1;
    if (i === 0) return { p, d: pathOf(c.coordinates), lab: null };
    while (i > 0 && v[row * NX + i - 1] >= t) i -= 1;
    let j = row;
    if (prev - i < 9) { j = row + flip * 4.5; flip = -flip; }
    prev = i;
    return { p, d: pathOf(c.coordinates), lab: { i: Math.max(i, 5), j } };
  });
}

/** Areas where goals differ from expected by more than luck at the chosen level (z), from the shooter's side. */
function beyondLuck(shots: Shot[], zc: number) {
  const pts = shots.map((s) => ({ ...at(s), g: s.result === "G" ? 1 : 0, xg: s.xg }));
  const zs = new Float64Array(NX * NY), r = 3 * SIGMA_Z;
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
    const x = 25 + i, y = 42.5 - j;
    let diff = 0, variance = 0;
    for (const p of pts) {
      if (Math.abs(p.x - x) > r || Math.abs(p.y - y) > r) continue;
      const w = Math.exp(-((p.x - x) ** 2 + (p.y - y) ** 2) / (2 * SIGMA_Z * SIGMA_Z));
      diff += w * (p.g - p.xg);
      variance += w * w * p.xg * (1 - p.xg);
    }
    zs[j * NX + i] = diff / Math.sqrt(variance + 0.25);   // the added 0.25 keeps a lone shot in an empty area from lighting up
  }
  const gen = contours().size([NX, NY]);
  const above = gen.thresholds([zc])(Array.from(zs))[0];
  const below = gen.thresholds([zc])(Array.from(zs, (q) => -q))[0];
  return { more: pathOf(above.coordinates), fewer: pathOf(below.coordinates) };
}

/** The attacking half: neutral grey lines, the dotted 20-foot arc. Drawn in rink units; wrap in ROT to stand it up. */
export function Rink() {
  const line = "var(--mantine-color-default-border)";
  return (
    <g fill="none" stroke={line} strokeWidth={0.5}>
      <line x1={X(25)} x2={X(25)} y1={pad} y2={pad + 85} strokeWidth={1.2} />
      <line x1={X(89)} x2={X(89)} y1={Y(37)} y2={Y(-37)} />
      {[22, -22].map((y) => <circle key={y} cx={X(69)} cy={Y(y)} r={15} />)}
      <path d={`M${X(89)},${Y(6)} A6,6 0 0 0 ${X(89)},${Y(-6)}`} />
      <rect x={X(89)} y={Y(3)} width={3.3} height={6} stroke="var(--mantine-color-dimmed)" />
      <path d={`M${X(89)},${Y(20)} A20,20 0 0 0 ${X(89)},${Y(-20)}`} strokeDasharray="1 1" />
      <path d={OUTLINE} stroke="var(--mantine-color-dimmed)" strokeWidth={0.7} />
    </g>
  );
}

/**
 * Heat map of this season's unblocked shots a goalie faced or a skater took, or (with `team`) a team's shots for or
 * against. `goalie` means the shots are against: blue is then fewer goals than expected. `pwhl`: shots on goal only (the feed has
 * no misses), and no even-strength view.
 */
export function ShotHeat({ id, season, gameIds, goalie = false, team, pwhl = false }: {
  id: number | string; season: string; gameIds: number[]; goalie?: boolean; team?: { code: string; against: boolean }; pwhl?: boolean;
}) {
  const against = team ? team.against : goalie;
  const pick = (s: Shot) => s.goalie != null && (team ? (s.team === team.code) !== team.against : goalie ? s.goalie === id : s.shooter === id);
  const [mode, setMode] = useState("volume");
  const [sit, setSit] = useState("all");
  const clip = useId();
  const zp = useZoomPan2D({ W: VW, H: VH, resetKey: `${id}-${sit}` });
  const data = useLoad(`${pwhl ? "pwhl-" : ""}shot-heat-${team ? `t${team.against ? "a" : "f"}` : goalie ? "g" : "s"}-${id}-${gameIds.length}`, async () => {
    const parts = await Promise.all(gameIds.map((g) => (pwhl
      ? loadJson<PwhlDetail>(`pwhl_games/${g}.json`).then((x) => x.shots.map((s): Shot => ({ ...s, shooter: s.id, result: s.goal ? "G" : "S", state: "" })))
      : loadCsv<Shot>(`games/${season}/${g}.csv`)).catch(() => [] as Shot[])));
    // empty-net shots are left out: no goalie to beat
    return parts.flat().filter(pick);
  });
  const shots = useMemo(() => (data.data ?? []).filter((s) => sit === "all" || s.state === "EV"), [data.data, sit]);
  const zc = zLevel(), level = getLevel();
  const b = useMemo(() => (shots.length >= 20 ? bands(shots) : []), [shots]);
  const luck = useMemo(() => (mode === "delta" && shots.length ? beyondLuck(shots, zc) : null), [shots, mode, zc]);
  if (data.error) return null;
  if (!data.data) return <Loading />;
  if (!data.data.length) return <Text size="sm" c="dimmed">No shot locations for {pwhl ? "her" : "his"} games yet.</Text>;
  const goals = shots.filter((s) => s.result === "G"), xg = shots.reduce((t, s) => t + s.xg, 0);
  const close = shots.filter((s) => Math.hypot(89 - s.x, s.y) <= 20);
  const cg = close.filter((s) => s.result === "G").length, cxg = close.reduce((t, s) => t + s.xg, 0);
  const ink = "var(--chart-more)", bg = "var(--mantine-color-body)";
  // blue is good for the player: a skater scoring more than expected there, a goalie allowing fewer
  const moreFill = against ? "var(--bad)" : "var(--good)", fewerFill = against ? "var(--good)" : "var(--bad)";
  const whose = team ? (against ? "the shots against" : "the team's shots") : goalie ? `the shots ${pwhl ? "she" : "he"} faced` : `${pwhl ? "her" : "his"} shots`;
  const kind = pwhl ? "shots on goal" : "unblocked shots";
  const sc = 1 / zp.k;                                  // rings keep their screen size when zoomed
  const ring = (q: number) => (0.55 + Math.sqrt(q) * 2.2) * sc;
  return (
    <div className="panel" style={{ padding: 8 }}>
      <Group gap="xs" mb={6} wrap="wrap">
        <SegmentedControl size="xs" value={mode} onChange={setMode} color="dark"
          data={[{ value: "volume", label: "Where" }, { value: "delta", label: "vs Expected" }]} />
        {!pwhl && <SegmentedControl size="xs" value={sit} onChange={setSit} color="dark"
          data={[{ value: "all", label: "All situations" }, { value: "ev", label: "Even strength" }]} />}
      </Group>
      <Text size="sm" mb={4}>
        {shots.length} {kind} {against ? (team ? "against" : "faced") : team ? "for" : "taken"}, {goals.length} goals on {fmt(xg, 1)} expected (empty nets left out).
        Within 20 feet (the dotted arc): {cg} on {fmt(cxg, 1)} from {close.length} shots.
      </Text>
      <svg ref={zp.svgRef} width="100%" viewBox={zp.viewBox} role="img" {...zp.bind}
        style={{ display: "block", maxWidth: 520, touchAction: zp.touchAction, cursor: zp.cursor, userSelect: "none" }}
        aria-label={mode === "volume"
          ? `Bands holding 25, 50, 75 and 90% of ${whose}: ${shots.length} ${kind}, ${goals.length} goals on ${fmt(xg, 1)} expected`
          : `Where goals ${against ? "allowed" : "scored"} differ from expected by more than luck`}>
        <g transform={ROT}>
          <clipPath id={clip}><path d={`${OUTLINE} Z`} /></clipPath>
          <g clipPath={`url(#${clip})`}>
            {mode === "volume" ? (
              [...b].reverse().map((band, k) => (
                <path key={band.p} d={band.d} fill={ink} fillOpacity={SHADE[b.length - 1 - k]} stroke={bg} strokeWidth={0.45} />
              ))
            ) : (
              <>
                {b[3] && <path d={b[3].d} fill={ink} fillOpacity={0.08} stroke={ink} strokeOpacity={0.3} strokeWidth={0.3} strokeDasharray="1 1" />}
                {luck && <path d={luck.more} fill={moreFill} fillOpacity={0.85} stroke={bg} strokeWidth={0.45} />}
                {luck && <path d={luck.fewer} fill={fewerFill} fillOpacity={0.85} stroke={bg} strokeWidth={0.45} />}
              </>
            )}
          </g>
          <Rink />
          {/* goals: rings sized by their expected goals, smallest drawn last so they stay visible */}
          {[...goals].sort((p, q) => q.xg - p.xg).map((g, k) => {
            const p = at(g);
            return <circle key={k} cx={X(p.x)} cy={Y(p.y)} r={ring(g.xg)} fill={bg} fillOpacity={0.9} stroke={ink} strokeWidth={0.35 * sc} />;
          })}
        </g>
        {mode === "volume" && b.map((band) => {
          if (!band.lab) return null;
          const c = rot(pad + band.lab.i - 0.5, pad + band.lab.j - 0.5);
          return (
            <g key={band.p} transform={`translate(${c.x},${c.y})`}>
              <rect x={-4.3} y={-1.9} width={8.6} height={3.8} rx={1} fill={bg} opacity={0.92} />
              <text x={0} y={1.2} fontSize={3} fontWeight={700} textAnchor="middle" fill={ink} fontFamily="var(--mantine-font-family-headings)">{Math.round(band.p * 100)}%</text>
            </g>
          );
        })}
      </svg>
      <ZoomBar zp={zp} />
      {mode === "volume" ? (
        <Group gap={6} mt={4} wrap="nowrap" align="flex-start">
          <svg width={92} height={12} aria-hidden style={{ flex: "none", marginTop: 3 }}>
            {SHADE.map((o, k) => <rect key={k} x={k * 23} y={0} width={22} height={12} fill={ink} fillOpacity={o} />)}
          </svg>
          <Text size="xs" c="dimmed" className="prose">
            Share of {whose} inside each band: the darkest holds a quarter, the palest nine in ten. Rings are goals, sized by
            how good the chance was: a small ring is a long shot that went in.
            {b.length === 0 && " Too few shots yet to draw bands."}
          </Text>
        </Group>
      ) : (
        <Text size="xs" c="dimmed" mt={4} className="prose">
          <span style={{ color: "var(--good)", fontWeight: 600 }}>Blue</span>: {against ? "fewer goals allowed" : "more goals"} than expected there;{" "}
          <span style={{ color: "var(--bad)", fontWeight: 600 }}>red</span>: {against ? "more" : "fewer"}. Coloured only where the gap is bigger than
          luck at {level}%; the dashed outline is where nine in ten of {whose} came from. Rings are goals, sized by chance quality. With many areas
          on one rink, a small patch can still light up by chance.
        </Text>
      )}
    </div>
  );
}
