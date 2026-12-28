import { Anchor, Group, Select, Text } from "@mantine/core";
import { useElementSize } from "@mantine/hooks";
import { useEffect, useId, useMemo, useState } from "react";
import { Link } from "react-router";
import { niceDate } from "../format";
import { useZoomPan } from "../lib/useZoomPan";
import { ZoomControls } from "./ZoomControls";
import { buildSeasons, extreme, gamePhrase, gamePhraseA, lowerBound, nearestGame, playoffText, seasonKey, seasonName, type FGame } from "../lib/franchiseElo";
import { surname, type CoachStint } from "../lib/coaches";

export interface SeasonRow {
  season: number; Season: string; Team: string; Rank: number; "Start ELO": number; "End ELO": number; "Peak ELO": number;
  GP: number; W: number; L: number; OTL: number; PTS: number;
}

const INK = "var(--mantine-color-text)", DIM = "var(--mantine-color-dimmed)", BORDER = "var(--mantine-color-default-border)", BODY = "var(--mantine-color-body)";
const DAY = 864e5;
const OFFSEASON = 24 * DAY; // the squeezed width of every summer
const PAUSE = 10 * DAY; // the longest break drawn inside a season
const T = (d: string) => Date.parse(`${d}T12:00:00Z`);

/** The game's page, only where one exists: this season's regular-season games. */
const gameLink = (g: FGame, current: number) => (!g.po && Math.floor(g.game_id / 1e6) === Math.floor(current / 10000) ? `/game/${g.game_id}` : null);

/**
 * A franchise's ELO after every game since 2005-06 (each off-season squeezed to the same short dashed step), playoff games heavier, a tag at the
 * end of each season (C = won the Cup, F = lost the Final, 1–3 = lost in that round, Q = lost the 2020 qualifier),
 * and the all-time high and low marked. Tap or drag to read a game; the season card below follows.
 * With `coaches`: who was behind the bench is named along the top, the picked coach's games are heavier and shaded, a tap picks
 * the coach, and the chart opens on the last five seasons; the caller draws the card below.
 */
export interface CoachView {
  stints: CoachStint[]; sel: number; onPick?: (i: number) => void;
  /** Open on every game given, not the last five seasons (the coach page, which passes only his years). */
  whole?: boolean;
}

export function FranchiseEloChart(props: { games: FGame[]; rows: SeasonRow[]; current: number; coaches?: CoachView }) {
  return props.games.length ? <Chart {...props} /> : null;
}

function Chart({ games, rows, current, coaches }: { games: FGame[]; rows: SeasonRow[]; current: number; coaches?: CoachView }) {
  const { ref, width } = useElementSize();
  const seasons = useMemo(() => buildSeasons(games), [games]);
  // Time axis with the summers squeezed out: every off-season takes the same short gap, so seasons sit side by side
  // at even spacing and the dashed off-season pull is a short step, not a third of the chart.
  const { times, toAxis } = useMemo(() => {
    const real = games.map((g) => T(g.date));
    const starts = new Set(seasons.slice(1).map((s) => s.first));
    const times: number[] = [];
    real.forEach((t, i) => {
      // a new season: the summer squeezed to the same short step; a long break inside one (2020's pause): a short step too
      times.push(i ? times[i - 1] + (starts.has(i) ? OFFSEASON : Math.min(t - real[i - 1], PAUSE)) : t);
    });
    // a real date on the squeezed axis, or null when it falls in a squeezed break
    const toAxis = (t: number) => {
      const i = Math.max(0, lowerBound(real, t + 1) - 1);
      if (t - real[i] <= 7 * DAY) return times[i] + (t - real[i]);
      if (i + 1 < real.length && real[i + 1] - t <= 7 * DAY) return times[i + 1] - (real[i + 1] - t);
      return null;
    };
    return { times, toAxis };
  }, [games, seasons]);
  const hi = useMemo(() => extreme(games, "hi"), [games]);
  const lo = useMemo(() => extreme(games, "lo"), [games]);
  const [sel, setSel] = useState<number | null>(null);
  const [cursor, setCursor] = useState<number | null>(null);
  const firstPo = useMemo(() => seasons.map((s) => { for (let i = s.first; i <= s.last; i++) if (games[i].po) return i; return -1; }), [seasons, games]);
  const clipId = useId().replace(/:/g, "");
  // each coach's first and last game on this chart; the latest coach runs to the last game even when his table is a night behind
  const spans = useMemo(() => {
    const at = new Map(games.map((g, i) => [g.game_id, i]));
    return (coaches?.stints ?? []).map((s) => ({ a: at.get(s.first_game) ?? -1, b: s.current ? games.length - 1 : at.get(s.last_game) ?? -1 }));
  }, [games, coaches?.stints]);
  const chosen = coaches ? spans[coaches.sel] : undefined;
  const pick = (i: number) => { setCursor(i); setSel(seasons.find((s) => i >= s.first && i <= s.last)?.key ?? null); };

  const key = sel != null && seasons.some((s) => s.key === sel) ? sel : seasons[seasons.length - 1].key;
  const cur = seasons.find((s) => s.key === key)!;
  const row = rows.find((r) => r.season === key);

  const W = Math.max(width, 280), H = 230, padL = 40, padR = 12, padT = coaches ? 40 : 22, padB = 24;
  const t0 = times[0], t1 = times[times.length - 1];
  const zp = useZoomPan({ domain: [t0, t1], minSpan: 21 * DAY, W, padL, padR, resetKey: games[0].game_id,
    onHover: (t) => { const i = nearestGame(times, t); if (coaches) setCursor(i); else pick(i); },
    onTap: (t) => {
      const i = nearestGame(times, t);
      if (!coaches) { pick(i); return; }
      setCursor(i);
      const k = spans.findIndex((s) => i >= s.a && i <= s.b);
      if (k >= 0) coaches.onPick?.(k);
    } });
  // opens on the last five seasons; a coach picked in the table who is out of view brings his games into view
  const { setRange } = zp, byCoach = coaches != null && !coaches.whole;
  useEffect(() => {
    if (byCoach && seasons.length > 5) setRange(times[seasons[seasons.length - 5].first] - OFFSEASON / 2, times[times.length - 1]);
  }, [byCoach, games, seasons, times, setRange]);
  const pickedA = chosen?.a ?? -1, pickedB = chosen?.b ?? -1;
  useEffect(() => {
    if (pickedA < 0) return;
    const a = times[pickedA], b = times[pickedB];
    if (a < zp.view[0] || b > zp.view[1]) setRange(Math.min(a, zp.view[0]) - OFFSEASON, Math.max(b, zp.view[1]) + OFFSEASON);
    // only when another coach is picked, not on every pan
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pickedA, pickedB]);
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
  const px = plotW / Math.max(span / ((t1 - t0 + OFFSEASON) / seasons.length), 1); // pixels per season
  const every = Math.max(1, Math.ceil(30 / px));
  const yearLabel = (label: string) => (px >= 56 ? label : px >= 30 ? label.replace(/^\d\d/, "") : `’${label.slice(-2)}`);
  const months: { t: number; label: string }[] = [];
  if (monthly) {
    const d = new Date(va); d.setUTCDate(1); d.setUTCHours(12, 0, 0, 0);
    for (const end = T(games[games.length - 1].date) + 31 * DAY; d.getTime() <= end; d.setUTCMonth(d.getUTCMonth() + 1)) {
      const t = toAxis(d.getTime());
      if (t != null && t >= va && t <= vb && !(months.length && t - months[months.length - 1].t < 20 * DAY)) months.push({ t, label: d.toLocaleDateString("en-US", { month: "short", ...(d.getUTCMonth() === 0 ? { year: "2-digit" } : {}), timeZone: "UTC" }) });
    }
  }

  // season labels, newest first, skipping any that would touch the one to its right
  const yearShown = new Set<number>();
  if (!monthly) {
    let edge = Infinity;
    for (let k = seasons.length - 1; k >= 0; k--) {
      if ((seasons.length - 1 - k) % every) continue;
      const x = (X(times[seasons[k].first]) + X(times[seasons[k].last])) / 2, half = yearLabel(seasons[k].label).length * 3 + 4;
      if (x + half <= edge) { yearShown.add(k); edge = x - half; }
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

  // coach names along the top, centred on what shows of each; one that doesn't fit is left out, except the picked one
  const labels: { k: number; x: number; name: string; on: boolean; w: number }[] = [];
  if (coaches) {
    const all = spans.flatMap((s, k) => {
      if (s.a < 0) return [];
      const a = Math.max(X(times[s.a]), padL), b = Math.min(X(times[s.b]), W - padR), name = surname(coaches.stints[k].coach), w = name.length * 6.2 + 6;
      if (b <= a) return [];
      return [{ k, name, w, room: b - a, on: k === coaches.sel, x: Math.min(Math.max((a + b) / 2, padL + w / 2), W - w / 2) }];
    });
    const picked = all.find((l) => l.on);
    labels.push(...all.filter((l) => l.on || ((l.room >= l.w || l.k === spans.length - 1) && !(picked && Math.abs(l.x - picked.x) < (l.w + picked.w) / 2))));
    const last = labels.at(-1), before = labels.at(-2);   // the latest coach keeps his name when there's room beside the one before
    if (last && before && !last.on && last.x - before.x < (last.w + before.w) / 2) labels.pop();
  }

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
          aria-label={`ELO after every game, ${seasons[0].label} to ${seasons[seasons.length - 1].label}: ${coaches ? "coaches named along the top, " : ""}high ${games[hi.i].post} on ${hiG.date}, low ${games[lo.i].post} on ${loG.date}. Scroll to zoom, drag to pan, double-click to reset.`}
          style={{ display: "block", touchAction: "pan-y", cursor: zp.dragging ? "grabbing" : "crosshair", userSelect: "none" }}>
          <defs><clipPath id={clipId}><rect x={padL} y={0} width={plotW} height={H - padB + 2} /></clipPath></defs>
          <g clipPath={`url(#${clipId})`}>
            {seasons.map((s, k) => {
              const xa = k ? X(times[s.first] - OFFSEASON / 2) : X(times[s.first]);
              const xb = k < seasons.length - 1 ? X(times[s.last] + OFFSEASON / 2) : X(times[s.last]);
              if (xb < padL || xa > W - padR) return null;
              const on = s.key === key;
              if (coaches || (!on && k % 2 === 0)) return null;   // by coach, only the picked coach is shaded
              return <rect key={s.key} x={xa} y={padT} width={Math.max(xb - xa, 1)} height={H - padT - padB} fill={on ? INK : BORDER} opacity={on ? 0.09 : 0.3} />;
            })}
            {chosen && chosen.a >= 0 && <rect x={X(times[chosen.a])} y={18} width={Math.max(X(times[chosen.b]) - X(times[chosen.a]), 2)} height={H - 18 - padB} fill={INK} opacity={0.09} />}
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
            </>
          )}
          <g clipPath={`url(#${clipId})`}>
            {paths.map(({ s, d, po, gap }) => (
              <g key={s.key}>
                {gap && <path d={gap} fill="none" stroke={DIM} strokeWidth={1} strokeDasharray="2 2" />}
                <path d={d} fill="none" stroke={INK} strokeWidth={!coaches && s.key === key ? 1.8 : 1.2} opacity={chosen ? 0.55 : 1} strokeLinejoin="round" />
                {po && <path d={po} fill="none" stroke={INK} strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" opacity={chosen ? 0.4 : 1} />}
              </g>
            ))}
            {chosen && chosen.a >= 0 && seasons.map((s) => {
              const a = Math.max(chosen.a, s.first), b = Math.min(chosen.b, s.last);
              if (a > b) return null;
              const from = a === s.first ? [`${X(times[a]).toFixed(1)},${Y(games[a].pre).toFixed(1)}`] : [];
              const p = firstPo[seasons.indexOf(s)], line = (i: number) => games.slice(i, b + 1).map((g, j) => pt(g, i + j));
              return (
                <g key={s.key} fill="none" stroke={INK} strokeLinejoin="round">
                  <path d={`M${[...from, ...line(a)].join("L")}`} strokeWidth={1.8} />
                  {p >= a && p <= b && <path d={`M${line(Math.max(p - 1, a)).join("L")}`} strokeWidth={3.4} strokeLinecap="round" />}
                </g>
              );
            })}
            {spans.map((s, k) => (s.a >= 0 ? <line key={k} x1={X(times[s.a])} x2={X(times[s.a])} y1={6} y2={H - padB} stroke={DIM} strokeWidth={1} /> : null))}
          </g>
          {labels.map((l) => (
            <text key={l.k} x={l.x} y={14} textAnchor="middle" fontSize={12} fontWeight={l.on ? 700 : 500} fill={l.on ? INK : DIM} stroke={BODY} strokeWidth={l.on ? 3 : 0} paintOrder="stroke" pointerEvents="none">{l.name}</text>
          ))}
          {seasons.some((s) => s.tag) && <text x={padL - 4} y={padT - 8} textAnchor="end" fontSize={9} fill={DIM}>Playoffs</text>}
          {1500 >= y0 && 1500 <= y1 && <text x={padL + 4} y={Y(1500) - 4} fontSize={10} fill={DIM} stroke={BODY} strokeWidth={3} paintOrder="stroke" pointerEvents="none">average</text>}
          {seasons.map((s, k) => {
            const x = (X(times[s.first]) + X(times[s.last])) / 2;
            const yl = yearShown.has(k) ? yearLabel(s.label) : null;
            if (x < padL - 4 || x > W - padR + 4) return null;
            return (
              <g key={s.key}>
                {s.tag && <text x={x} y={padT - 8} textAnchor="middle" fontSize={10} fontWeight={s.tag === "C" ? 800 : 500} fill={s.tag === "C" || s.tag === "F" ? INK : DIM}>{s.tag}</text>}
                {yl && <text x={x} y={H - 7} textAnchor="middle" fontSize={10} fill={DIM}>{yl}</text>}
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
        <Text size="xs" mih={18} lh={1.35} aria-live="polite">
          {cg && cursor != null
            ? <><b>{niceDate(cg.date)}</b> · {gamePhrase(cg)}{cg.po ? " (playoffs)" : ""} · ELO <b>{cg.post}</b> ({cg.post - cg.pre >= 0 ? "+" : "−"}{Math.abs(cg.post - cg.pre)})</>
            : <Text span size="xs" c="dimmed">Tap a game to read it.</Text>}
        </Text>
      </div>
      <Group justify="space-between" align="flex-start" wrap="nowrap" gap="xs" mt={4}>
        <Text size="xs" c="dimmed" className="keyline">
          <b style={{ color: "var(--mantine-color-text)" }}>Heavy:</b> playoffs. <b style={{ color: "var(--mantine-color-text)" }}>Dashed:</b> off-season pull to 1500.{" "}
          <b style={{ color: "var(--mantine-color-text)" }}>Tags:</b> C Cup, F Final, 3/2/1 round lost{seasons.some((s) => s.tag === "Q") ? ", Q 2020 qualifier" : ""}.
        </Text>
        <ZoomControls zoomed={zp.zoomed} onIn={() => zp.zoom(0.5)} onOut={() => zp.zoom(2)} onReset={zp.reset} />
      </Group>

      {!coaches && <div className="panel" style={{ padding: "8px 10px", marginTop: 8 }}>
        <Group gap="xs" wrap="nowrap" align="center" mb={2}>
        <Select aria-label="Season" size="xs" w={110} allowDeselect={false} value={String(key)}
          data={[...seasons].reverse().map((s) => ({ value: String(s.key), label: s.label }))} onChange={(v) => {
            const season = seasons.find((x) => String(x.key) === v);
            setSel(season ? season.key : null); setCursor(null);
            if (season) zp.setRange(times[season.first] - 25 * DAY, times[season.last] + 25 * DAY);
          }} />
        <Text fw={600} size="sm">{row ? row.Team : cur.label}{isNow && <Text span fw={400} c="dimmed" size="sm"> · so far</Text>}</Text>
        </Group>
        <Text size="sm">
          {row && <>{row.W}–{row.L}–{row.OTL}, {row.PTS} pts · ELO {row["Start ELO"]} → <b>{row["End ELO"]}</b> (#{row.Rank}) · </>}
          high {seasonHi.post}, low {seasonLo.post} · {cur.series.length ? playoffText(cur) : missed ? "missed the playoffs" : isNow ? "in progress" : ""}
        </Text>
      </div>}

      {!coaches && <Text size="xs" c="dimmed" mt={6}>
        High {hiG.post} after {gamePhraseA(hiG)}, {niceDate(hiG.date, false)} ({seasonName(seasonKey(hiG.game_id))}){gameLink(hiG, current) && <> · <Anchor component={Link} to={gameLink(hiG, current)!} size="xs">game</Anchor></>}.
        {" "}Low {loG.post} after {gamePhraseA(loG)}, {niceDate(loG.date, false)} ({seasonName(seasonKey(loG.game_id))}){gameLink(loG, current) && <> · <Anchor component={Link} to={gameLink(loG, current)!} size="xs">game</Anchor></>}.
      </Text>}
    </div>
  );
}
