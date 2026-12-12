import { Anchor, Group, Select, Text } from "@mantine/core";
import { useElementSize } from "@mantine/hooks";
import { useId, useMemo, useState } from "react";
import { Link } from "react-router";
import { niceDate } from "../format";
import { useZoomPan } from "../lib/useZoomPan";
import { ZoomControls } from "./ZoomControls";
import { buildSeasons, extreme, gamePhrase, gamePhraseA, lowerBound, nearestGame, playoffText, seasonKey, seasonName, type FGame } from "../lib/franchiseElo";

export interface SeasonRow {
  season: number; Season: string; Team: string; Rank: number; "Start ELO": number; "End ELO": number; "Peak ELO": number;
  GP: number; W: number; L: number; OTL: number; PTS: number;
}

const INK = "var(--mantine-color-text)", DIM = "var(--mantine-color-dimmed)", BORDER = "var(--mantine-color-default-border)", BODY = "var(--mantine-color-body)";
const DAY = 864e5;
const T = (d: string) => Date.parse(`${d}T12:00:00Z`);

/** The game's page, only where one exists: this season's regular-season games. */
const gameLink = (g: FGame, current: number) => (!g.po && Math.floor(g.game_id / 1e6) === Math.floor(current / 10000) ? `/game/${g.game_id}` : null);

/**
 * A franchise's ELO after every game since 2005-06 (offseason regression dashed), playoff games heavier, a tag at the
 * end of each season (C = won the Cup, F = lost the Final, 1–3 = lost in that round, Q = lost the 2020 qualifier),
 * and the all-time high and low marked. Tap or drag to read a game; the season card below follows.
 */
export function FranchiseEloChart(props: { games: FGame[]; rows: SeasonRow[]; current: number }) {
  return props.games.length ? <Chart {...props} /> : null;
}

function Chart({ games, rows, current }: { games: FGame[]; rows: SeasonRow[]; current: number }) {
  const { ref, width } = useElementSize();
  const seasons = useMemo(() => buildSeasons(games), [games]);
  const times = useMemo(() => games.map((g) => T(g.date)), [games]);
  const hi = useMemo(() => extreme(games, "hi"), [games]);
  const lo = useMemo(() => extreme(games, "lo"), [games]);
  const [sel, setSel] = useState<number | null>(null);
  const [cursor, setCursor] = useState<number | null>(null);
  const firstPo = useMemo(() => seasons.map((s) => { for (let i = s.first; i <= s.last; i++) if (games[i].po) return i; return -1; }), [seasons, games]);
  const clipId = useId().replace(/:/g, "");
  const pick = (i: number) => { setCursor(i); setSel(seasons.find((s) => i >= s.first && i <= s.last)?.key ?? null); };

  const key = sel != null && seasons.some((s) => s.key === sel) ? sel : seasons[seasons.length - 1].key;
  const cur = seasons.find((s) => s.key === key)!;
  const row = rows.find((r) => r.season === key);

  const W = Math.max(width, 280), H = 230, padL = 40, padR = 12, padT = 22, padB = 24;
  const t0 = times[0], t1 = times[times.length - 1];
  const zp = useZoomPan({ domain: [t0, t1], minSpan: 21 * DAY, W, padL, padR, resetKey: games[0].game_id,
    onHover: (t) => pick(nearestGame(times, t)), onTap: (t) => pick(nearestGame(times, t)) });
  const [va, vb] = zp.view;
  const X = (t: number) => padL + ((t - va) / Math.max(vb - va, 1)) * (W - padL - padR);

  // what is on screen: the games in the window (and one beyond each edge so lines run off the plot)
  const iLo = Math.max(0, lowerBound(times, va) - 1), iHi = Math.min(games.length - 1, lowerBound(times, vb) + 1);
  let lo0 = Infinity, hi0 = -Infinity;
  for (let i = iLo; i <= iHi; i++) { lo0 = Math.min(lo0, games[i].post, games[i].pre); hi0 = Math.max(hi0, games[i].post, games[i].pre); }
  if (!zp.zoomed) { lo0 = Math.min(lo0, 1500); hi0 = Math.max(hi0, 1500); }
  const step = [5, 10, 25, 50, 100].find((s) => (hi0 - lo0 + 16) / s <= 6) ?? 100;
  const y0 = Math.floor((lo0 - 6) / step) * step, y1 = Math.max(Math.ceil((hi0 + 6) / step) * step, y0 + step);
  const Y = (v: number) => padT + (1 - (v - y0) / (y1 - y0)) * (H - padT - padB);
  const ticks: number[] = [];
  for (let v = y0; v <= y1; v += step) ticks.push(v);

  const span = vb - va;
  const plotW = W - padL - padR;
  const monthly = span < 300 * DAY;
  const px = plotW / Math.max(span / (365 * DAY), 1);
  const every = Math.max(1, Math.ceil(30 / px));
  const yearLabel = (label: string) => (px >= 56 ? label : px >= 30 ? label.replace(/^\d\d/, "") : `’${label.slice(-2)}`);
  const months: { t: number; label: string }[] = [];
  if (monthly) {
    const d = new Date(va); d.setUTCDate(1); d.setUTCHours(12, 0, 0, 0);
    for (; d.getTime() <= vb; d.setUTCMonth(d.getUTCMonth() + 1)) {
      if (d.getTime() >= va) months.push({ t: d.getTime(), label: d.toLocaleDateString("en-US", { month: "short", ...(d.getUTCMonth() === 0 ? { year: "2-digit" } : {}), timeZone: "UTC" }) });
    }
  }

  const pt = (g: FGame, i: number) => `${X(times[i]).toFixed(1)},${Y(g.post).toFixed(1)}`;
  const paths = seasons.flatMap((s, k) => {
    const i0 = Math.max(s.first, iLo), i1 = Math.min(s.last, iHi);
    if (i0 > i1) return [];
    const start = `${X(times[s.first]).toFixed(1)},${Y(games[s.first].pre).toFixed(1)}`;
    const pts = games.slice(i0, i1 + 1).map((g, j) => pt(g, i0 + j));
    const all = i0 === s.first ? [start, ...pts] : pts;
    const p = firstPo[k];
    const po = p >= 0 && p <= i1 ? [p > Math.max(i0, s.first) ? pt(games[p - 1], p - 1) : p === s.first ? start : pt(games[p - 1], p - 1), ...games.slice(Math.max(p, i0), i1 + 1).map((g, j) => pt(g, Math.max(p, i0) + j))] : null;
    const prev = seasons[k - 1];
    const gap = prev && i0 === s.first ? `M${pt(games[prev.last], prev.last)}L${start}` : null;
    return [{ s, d: `M${all.join("L")}`, po: po ? `M${po.join("L")}` : null, gap }];
  });

  const cg = cursor != null ? games[cursor] : null;
  const anchorFor = (x: number) => (x < padL + 50 ? "start" : x > W - padR - 50 ? "end" : "middle");
  const hiG = games[hi.i], loG = games[lo.i];
  const seasonHi = games[cur.hi], seasonLo = games[cur.lo];
  const isNow = cur.key === current;
  const missed = !cur.series.length && !isNow && (row?.GP ?? 0) > 0;

  return (
    <div>
      <div ref={ref} className="panel" style={{ padding: 8 }}>
        <svg ref={zp.svgRef} width="100%" viewBox={`0 0 ${W} ${H}`} role="img" {...zp.bind} onPointerLeave={(e) => { if (e.pointerType === "mouse") setCursor(null); }}
          aria-label={`ELO after every game, ${seasons[0].label} to ${seasons[seasons.length - 1].label}: high ${games[hi.i].post} on ${hiG.date}, low ${games[lo.i].post} on ${loG.date}. Scroll to zoom, drag to pan, double-click to reset.`}
          style={{ display: "block", touchAction: "pan-y", cursor: zp.dragging ? "grabbing" : "crosshair", userSelect: "none" }}>
          <defs><clipPath id={clipId}><rect x={padL} y={0} width={plotW} height={H - padB + 2} /></clipPath></defs>
          <g clipPath={`url(#${clipId})`}>
            {seasons.map((s, k) => {
              const xa = X(times[s.first]), xb = Math.max(X(times[s.last]), xa + 1);
              if (xb < padL || xa > W - padR) return null;
              const on = s.key === key;
              return <rect key={s.key} x={xa} y={padT} width={xb - xa} height={H - padT - padB} fill={on ? INK : k % 2 ? BORDER : "none"} opacity={on ? 0.1 : 0.35} />;
            })}
          </g>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={padL} x2={W - padR} y1={Y(t)} y2={Y(t)} stroke={BORDER} strokeWidth={1} />
              <text x={padL - 6} y={Y(t) + 4} textAnchor="end" fontSize={11} fill={DIM} className="num">{t}</text>
            </g>
          ))}
          {1500 >= y0 && 1500 <= y1 && (
            <>
              <line x1={padL} x2={W - padR} y1={Y(1500)} y2={Y(1500)} stroke={DIM} strokeWidth={1} />
              <text x={W - padR - 2} y={Y(1500) - 4} textAnchor="end" fontSize={10} fill={DIM} stroke={BODY} strokeWidth={3} paintOrder="stroke">average (1500)</text>
            </>
          )}
          <g clipPath={`url(#${clipId})`}>
            {paths.map(({ s, d, po, gap }) => (
              <g key={s.key}>
                {gap && <path d={gap} fill="none" stroke={DIM} strokeWidth={1} strokeDasharray="2 2" />}
                <path d={d} fill="none" stroke={INK} strokeWidth={s.key === key ? 1.8 : 1.2} strokeLinejoin="round" />
                {po && <path d={po} fill="none" stroke={INK} strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" />}
              </g>
            ))}
          </g>
          {seasons.map((s, k) => {
            const x = (X(times[s.first]) + X(times[s.last])) / 2;
            if (x < padL - 4 || x > W - padR + 4) return null;
            return (
              <g key={s.key}>
                {s.tag && <text x={x} y={padT - 8} textAnchor="middle" fontSize={10} fontWeight={s.tag === "C" ? 800 : 500} fill={s.tag === "C" || s.tag === "F" ? INK : DIM}>{s.tag}</text>}
                {!monthly && (seasons.length - 1 - k) % every === 0 && <text x={x} y={H - 7} textAnchor="middle" fontSize={10} fill={DIM}>{yearLabel(s.label)}</text>}
              </g>
            );
          })}
          {months.map((m) => <text key={m.t} x={X(m.t)} y={H - 7} textAnchor="middle" fontSize={10} fill={DIM}>{m.label}</text>)}
          {[{ g: hiG, i: hi.i, label: "High", dy: -9 }, { g: loG, i: lo.i, label: "Low", dy: 17 }].map(({ g, i, label, dy }) => {
            const x = X(times[i]);
            if (x < padL || x > W - padR) return null;
            return (
              <g key={label} pointerEvents="none">
                <circle cx={x} cy={Y(g.post)} r={4.5} fill={BODY} stroke={INK} strokeWidth={2} />
                <text x={x} y={Y(g.post) + dy} textAnchor={anchorFor(x)} fontSize={11} fontWeight={600} fill={INK} stroke={BODY} strokeWidth={3} paintOrder="stroke" className="num">{label} {g.post}</text>
              </g>
            );
          })}
          {cg && cursor != null && X(times[cursor]) >= padL && X(times[cursor]) <= W - padR && (
            <g pointerEvents="none">
              <line x1={X(times[cursor])} x2={X(times[cursor])} y1={padT} y2={H - padB} stroke={INK} strokeWidth={1} strokeDasharray="3 3" />
              <circle cx={X(times[cursor])} cy={Y(cg.post)} r={4} fill={INK} stroke={BODY} strokeWidth={2} />
            </g>
          )}
        </svg>
        <Text size="xs" mih={34} lh={1.35} aria-live="polite">
          {cg && cursor != null
            ? <><b>{niceDate(cg.date)}</b> · {gamePhrase(cg)}{cg.po ? " (playoffs)" : ""} · ELO <b>{cg.post}</b> ({cg.post - cg.pre >= 0 ? "+" : "−"}{Math.abs(cg.post - cg.pre)})</>
            : <Text span size="xs" c="dimmed">Hover or tap a game to read it; the season below follows.</Text>}
        </Text>
      </div>
      <Group justify="space-between" align="flex-start" wrap="nowrap" gap="xs" mt={4}>
        <Text size="xs" c="dimmed" className="keyline">
          <b style={{ color: "var(--mantine-color-text)" }}>Heavy line:</b> playoff games. <b style={{ color: "var(--mantine-color-text)" }}>Dashed:</b> the off-season pull back toward 1500.{" "}
          <b style={{ color: "var(--mantine-color-text)" }}>Tags:</b> C won the Cup, F lost the Final, 3, 2, 1 lost in that round{seasons.some((s) => s.tag === "Q") ? ", Q lost the 2020 qualifier" : ""}; none, missed the playoffs{seasons.some((s) => s.series.some((x) => !x.done)) ? " or still playing" : ""}. Pinch or scroll to zoom.
        </Text>
        <ZoomControls zoomed={zp.zoomed} onIn={() => zp.zoom(0.5)} onOut={() => zp.zoom(2)} onReset={zp.reset} />
      </Group>

      <div className="panel" style={{ padding: "8px 10px", marginTop: 8 }}>
        <Select aria-label="Season" size="xs" w={150} allowDeselect={false} mb={6} value={String(key)}
          data={[...seasons].reverse().map((s) => ({ value: String(s.key), label: s.label }))} onChange={(v) => {
            const season = seasons.find((x) => String(x.key) === v);
            setSel(season ? season.key : null); setCursor(null);
            if (season) zp.setRange(times[season.first] - 25 * DAY, times[season.last] + 25 * DAY);
          }} />
        <Text fw={600}>{cur.label}{row ? ` · ${row.Team}` : ""}{isNow && <Text span fw={400} c="dimmed" size="sm"> · so far</Text>}</Text>
        {row && (
          <Text size="sm">
            {row.W}–{row.L}–{row.OTL}, {row.PTS} points · ELO {row["Start ELO"]} → <b>{row["End ELO"]}</b> (#{row.Rank} in the league at {isNow ? "this point" : "season's end"})
          </Text>
        )}
        <Text size="sm">
          Season high {seasonHi.post} ({niceDate(seasonHi.date, false)}) · low {seasonLo.post} ({niceDate(seasonLo.date, false)})
        </Text>
        <Text size="sm">{cur.series.length ? playoffText(cur) + "." : missed ? "Missed the playoffs." : isNow ? "Season in progress." : ""}</Text>
      </div>

      <Text size="sm" mt={8}>
        <b>All-time high:</b> {hiG.post} after {gamePhraseA(hiG)}, {niceDate(hiG.date)} ({seasonName(seasonKey(hiG.game_id))}){hi.ties > 1 && `, first of ${hi.ties} games at ${hiG.post}`}.
        {gameLink(hiG, current) && <> <Anchor component={Link} to={gameLink(hiG, current)!} size="sm">Game page</Anchor></>}
      </Text>
      <Text size="sm">
        <b>All-time low:</b> {loG.post} after {gamePhraseA(loG)}, {niceDate(loG.date)} ({seasonName(seasonKey(loG.game_id))}){lo.ties > 1 && `, first of ${lo.ties} games at ${loG.post}`}.
        {gameLink(loG, current) && <> <Anchor component={Link} to={gameLink(loG, current)!} size="sm">Game page</Anchor></>}
      </Text>
    </div>
  );
}
