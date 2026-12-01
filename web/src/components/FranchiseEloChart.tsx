import { Anchor, Select, Text } from "@mantine/core";
import { useElementSize } from "@mantine/hooks";
import { useMemo, useState } from "react";
import { Link } from "react-router";
import { niceDate } from "../format";
import { buildSeasons, extreme, gamePhrase, gamePhraseA, nearestGame, playoffText, seasonKey, seasonName, type FGame } from "../lib/franchiseElo";

export interface SeasonRow {
  season: number; Season: string; Team: string; Rank: number; "Start ELO": number; "End ELO": number; "Peak ELO": number;
  GP: number; W: number; L: number; OTL: number; PTS: number;
}

const INK = "var(--mantine-color-text)", DIM = "var(--mantine-color-dimmed)", BORDER = "var(--mantine-color-default-border)", BODY = "var(--mantine-color-body)";
const T = (d: string) => Date.parse(`${d}T12:00:00Z`);

/** The game's page, only where one exists: this season's regular-season games. */
const gameLink = (g: FGame, current: number) => (!g.po && Math.floor(g.game_id / 1e6) === Math.floor(current / 10000) ? `/game/${g.game_id}` : null);

/**
 * A franchise's ELO after every game since 2005-06 (offseason regression dashed), playoff games heavier, a tag at the
 * end of each season (C = won the Cup, F = lost the Final, 1–3 = lost in that round, Q = lost the 2020 qualifier),
 * and the all-time high and low marked. Tap or drag to read a game; the season card below follows.
 */
export function FranchiseEloChart({ games, rows, current }: { games: FGame[]; rows: SeasonRow[]; current: number }) {
  const { ref, width } = useElementSize();
  const seasons = useMemo(() => buildSeasons(games), [games]);
  const times = useMemo(() => games.map((g) => T(g.date)), [games]);
  const hi = useMemo(() => extreme(games, "hi"), [games]);
  const lo = useMemo(() => extreme(games, "lo"), [games]);
  const [sel, setSel] = useState<number | null>(null);
  const [cursor, setCursor] = useState<number | null>(null);
  if (!games.length || !seasons.length) return null;

  const key = sel != null && seasons.some((s) => s.key === sel) ? sel : seasons[seasons.length - 1].key;
  const cur = seasons.find((s) => s.key === key)!;
  const row = rows.find((r) => r.season === key);

  const W = Math.max(width, 280), H = 230, padL = 40, padR = 12, padT = 22, padB = 24;
  const vs = games.flatMap((g) => [g.pre, g.post]).concat(1500);
  const lo0 = Math.min(...vs), hi0 = Math.max(...vs);
  const step = [25, 50, 100].find((s) => (hi0 - lo0 + 20) / s <= 6) ?? 100;
  const y0 = Math.floor((lo0 - 8) / step) * step, y1 = Math.ceil((hi0 + 8) / step) * step;
  const t0 = times[0], t1 = times[times.length - 1];
  const X = (t: number) => padL + ((t - t0) / Math.max(t1 - t0, 1)) * (W - padL - padR);
  const Y = (v: number) => padT + (1 - (v - y0) / (y1 - y0)) * (H - padT - padB);
  const ticks: number[] = [];
  for (let v = y0; v <= y1; v += step) ticks.push(v);

  const px = (W - padL - padR) / seasons.length;
  const every = Math.max(1, Math.ceil(30 / px));
  const yearLabel = (label: string) => (px >= 56 ? label : px >= 30 ? label.replace(/^\d\d/, "") : `’${label.slice(-2)}`);

  const pt = (g: FGame, i: number) => `${X(times[i]).toFixed(1)},${Y(g.post).toFixed(1)}`;
  const paths = seasons.map((s, k) => {
    const start = `${X(times[s.first]).toFixed(1)},${Y(games[s.first].pre).toFixed(1)}`;
    const all = [start, ...games.slice(s.first, s.last + 1).map((g, j) => pt(g, s.first + j))];
    const firstPo = games.findIndex((g, i) => i >= s.first && i <= s.last && g.po);
    const po = firstPo < 0 ? null : [firstPo > s.first ? pt(games[firstPo - 1], firstPo - 1) : start, ...games.slice(firstPo, s.last + 1).map((g, j) => pt(g, firstPo + j))];
    const prev = seasons[k - 1];
    const gap = prev ? `${pt(games[prev.last], prev.last)} ${start}` : null;
    return { s, d: `M${all.join("L")}`, po: po ? `M${po.join("L")}` : null, gap: gap ? `M${gap.replace(" ", "L")}` : null };
  });

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const t = t0 + ((((e.clientX - box.left) / box.width) * W - padL) / (W - padL - padR)) * (t1 - t0);
    const i = nearestGame(times, t);
    setCursor(i);
    setSel(seasons.find((s) => i >= s.first && i <= s.last)?.key ?? null);
  };
  const cg = cursor != null ? games[cursor] : null;
  const anchorFor = (x: number) => (x < padL + 50 ? "start" : x > W - padR - 50 ? "end" : "middle");
  const hiG = games[hi.i], loG = games[lo.i];
  const seasonHi = games[cur.hi], seasonLo = games[cur.lo];
  const isNow = cur.key === current;
  const missed = !cur.series.length && !isNow && (row?.GP ?? 0) > 0;

  return (
    <div>
      <div ref={ref} className="panel" style={{ padding: 8 }}>
        <svg width="100%" viewBox={`0 0 ${W} ${H}`} role="img" onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={(e) => { if (e.pointerType === "mouse") setCursor(null); }}
          aria-label={`ELO after every game, ${seasons[0].label} to ${seasons[seasons.length - 1].label}: high ${games[hi.i].post} on ${hiG.date}, low ${games[lo.i].post} on ${loG.date}`}
          style={{ display: "block", touchAction: "pan-y", cursor: "crosshair" }}>
          {seasons.map((s, k) => {
            const xa = X(times[s.first]), xb = Math.max(X(times[s.last]), xa + 1);
            const on = s.key === key;
            return <rect key={s.key} x={xa} y={padT} width={xb - xa} height={H - padT - padB} fill={on ? INK : k % 2 ? BORDER : "none"} opacity={on ? 0.1 : 0.35} />;
          })}
          {ticks.map((t) => (
            <g key={t}>
              <line x1={padL} x2={W - padR} y1={Y(t)} y2={Y(t)} stroke={BORDER} strokeWidth={1} />
              <text x={padL - 6} y={Y(t) + 4} textAnchor="end" fontSize={11} fill={DIM} className="num">{t}</text>
            </g>
          ))}
          <line x1={padL} x2={W - padR} y1={Y(1500)} y2={Y(1500)} stroke={DIM} strokeWidth={1} />
          <text x={W - padR - 2} y={Y(1500) - 4} textAnchor="end" fontSize={10} fill={DIM} stroke={BODY} strokeWidth={3} paintOrder="stroke">average (1500)</text>
          {paths.map(({ s, d, po, gap }) => (
            <g key={s.key}>
              {gap && <path d={gap} fill="none" stroke={DIM} strokeWidth={1} strokeDasharray="2 2" />}
              <path d={d} fill="none" stroke={INK} strokeWidth={s.key === key ? 1.8 : 1.2} strokeLinejoin="round" />
              {po && <path d={po} fill="none" stroke={INK} strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" />}
            </g>
          ))}
          {seasons.map((s, k) => {
            const x = (X(times[s.first]) + X(times[s.last])) / 2;
            return (
              <g key={s.key}>
                {s.tag && <text x={x} y={padT - 8} textAnchor="middle" fontSize={10} fontWeight={s.tag === "C" ? 800 : 500} fill={s.tag === "C" || s.tag === "F" ? INK : DIM}>{s.tag}</text>}
                {(seasons.length - 1 - k) % every === 0 && <text x={x} y={H - 7} textAnchor="middle" fontSize={10} fill={DIM}>{yearLabel(s.label)}</text>}
              </g>
            );
          })}
          {[{ g: hiG, i: hi.i, label: "High", dy: -9 }, { g: loG, i: lo.i, label: "Low", dy: 17 }].map(({ g, i, label, dy }) => (
            <g key={label} pointerEvents="none">
              <circle cx={X(times[i])} cy={Y(g.post)} r={4.5} fill={BODY} stroke={INK} strokeWidth={2} />
              <text x={X(times[i])} y={Y(g.post) + dy} textAnchor={anchorFor(X(times[i]))} fontSize={11} fontWeight={600} fill={INK} stroke={BODY} strokeWidth={3} paintOrder="stroke" className="num">{label} {g.post}</text>
            </g>
          ))}
          {cg && cursor != null && (
            <g pointerEvents="none">
              <line x1={X(times[cursor])} x2={X(times[cursor])} y1={padT} y2={H - padB} stroke={INK} strokeWidth={1} strokeDasharray="3 3" />
              <circle cx={X(times[cursor])} cy={Y(cg.post)} r={4} fill={INK} stroke={BODY} strokeWidth={2} />
            </g>
          )}
        </svg>
        <Text size="xs" mih={34} lh={1.35} className="num" aria-live="polite">
          {cg && cursor != null
            ? <><b>{niceDate(cg.date)}</b> · {gamePhrase(cg)}{cg.po ? " (playoffs)" : ""} · ELO <b>{cg.post}</b> ({cg.post - cg.pre >= 0 ? "+" : "−"}{Math.abs(cg.post - cg.pre)})</>
            : <Text span size="xs" c="dimmed">Tap or drag along the chart to read a game; the season below follows. Heavy line = playoff games; dashed = the off-season pull back toward 1500.</Text>}
        </Text>
      </div>
      <Text size="xs" c="dimmed" mt={4}>
        Season tags: C won the Cup · F lost the Final · 3, 2, 1 lost in that round{seasons.some((s) => s.tag === "Q") ? " · Q lost the 2020 qualifier" : ""}. No tag: missed the playoffs{seasons.some((s) => s.series.some((x) => !x.done)) ? " or still playing" : ""}.
      </Text>

      <div className="panel" style={{ padding: "8px 10px", marginTop: 8 }}>
        <Select aria-label="Season" size="xs" w={150} allowDeselect={false} mb={6} value={String(key)}
          data={[...seasons].reverse().map((s) => ({ value: String(s.key), label: s.label }))} onChange={(v) => { setSel(v ? Number(v) : null); setCursor(null); }} />
        <Text fw={600}>{cur.label}{row ? ` · ${row.Team}` : ""}{isNow && <Text span fw={400} c="dimmed" size="sm"> · so far</Text>}</Text>
        {row && (
          <Text size="sm" className="num">
            {row.W}–{row.L}–{row.OTL}, {row.PTS} points · ELO {row["Start ELO"]} → <b>{row["End ELO"]}</b> (#{row.Rank} in the league at {isNow ? "this point" : "season's end"})
          </Text>
        )}
        <Text size="sm" className="num">
          Season high {seasonHi.post} ({niceDate(seasonHi.date, false)}) · low {seasonLo.post} ({niceDate(seasonLo.date, false)})
        </Text>
        <Text size="sm">{cur.series.length ? playoffText(cur) + "." : missed ? "Missed the playoffs." : isNow ? "Season in progress." : ""}</Text>
      </div>

      <Text size="sm" mt={8} className="num">
        <b>All-time high:</b> {hiG.post} after {gamePhraseA(hiG)}, {niceDate(hiG.date)} ({seasonName(seasonKey(hiG.game_id))}){hi.ties > 1 && `, first of ${hi.ties} games at ${hiG.post}`}.
        {gameLink(hiG, current) && <> <Anchor component={Link} to={gameLink(hiG, current)!} size="sm">Game page</Anchor></>}
      </Text>
      <Text size="sm" className="num">
        <b>All-time low:</b> {loG.post} after {gamePhraseA(loG)}, {niceDate(loG.date)} ({seasonName(seasonKey(loG.game_id))}){lo.ties > 1 && `, first of ${lo.ties} games at ${loG.post}`}.
        {gameLink(loG, current) && <> <Anchor component={Link} to={gameLink(loG, current)!} size="sm">Game page</Anchor></>}
      </Text>
    </div>
  );
}
