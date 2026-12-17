// The player card's "Game by game" strip on the site: every game's 5v5 on-ice xG for minus against against his usual
// range that night. Same numbers as the card (lib/posts/playerCard.ts), plus a tap readout. A long season scrolls
// sideways rather than squeezing the bars, and opens on the latest games.
import { Anchor, Stack, Text } from "@mantine/core";
import { useElementSize, useMergedRef } from "@mantine/hooks";
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { Link } from "react-router";
import { niceDate, useConfidence, z } from "../format";
import { gameLines, logSummary, type GameLine } from "../lib/posts/playerCard";
import { signed } from "../lib/posts/svg";
import { SKATER_EXT, SKATER_MAX } from "../lib/posts/breakdown";
import { useGames, useHomeSides, type Who } from "./GameStats";
import { Loading } from "./States";

const AXIS = 22, MIN_STEP = 9, MAX_STEP = 22, FOOT = 16;
const colour = (call: GameLine["call"]) => (call === "above" ? "var(--good)" : call === "below" ? "var(--bad)" : "var(--mantine-color-gray-6)");
const month = (date: string) => niceDate(date, false).split(" ")[0];

/**
 * One player's bars. `slots` is the width in games, shared by strips drawn together; a player with fewer games is
 * pushed right, so the latest games line up.
 */
export function Strip({ log, slots, ext, max = SKATER_MAX, h, label, picked, onPick, scroller, onScroll }: {
  log: GameLine[]; slots: number; ext: number; max?: number; h: number; label: string; picked: number | null; onPick: (id: number) => void;
  scroller: (el: HTMLDivElement | null) => void; onScroll: (left: number) => void;
}) {
  const { ref: sizeRef, width } = useElementSize<HTMLDivElement>();
  const el = useRef<HTMLDivElement | null>(null);
  const ref = useMergedRef(sizeRef, el, scroller);
  const step = Math.max(MIN_STEP, Math.min(MAX_STEP, width / Math.max(slots, 1)));
  const w = slots * step, offset = slots - log.length;
  // fixed scale (the same for every player): bars stop at the outer tick and end in an arrow past it
  const Y = (v: number) => h / 2 - (Math.max(-max, Math.min(max, v)) / ext) * (h / 2 - 5);
  const ticks = Array.from({ length: 2 * Math.floor(ext) + 1 }, (_, i) => i - Math.floor(ext));
  // open on the latest games; after that, a resize only follows them if the reader was still there
  const atEnd = useRef(true);
  useLayoutEffect(() => { if (width && atEnd.current && el.current) el.current.scrollLeft = el.current.scrollWidth; }, [width, w]);

  const key = (e: KeyboardEvent) => {
    const d = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
    if (!d || !el.current) return;
    e.preventDefault();
    const at = log.findIndex((l) => l.id === picked);
    const i = Math.max(0, Math.min(log.length - 1, at < 0 ? log.length - 1 : at + d));
    onPick(log[i].id);
    const x = (offset + i) * step, box = el.current;
    if (x < box.scrollLeft) box.scrollLeft = x;
    else if (x + step > box.scrollLeft + box.clientWidth) box.scrollLeft = x + step - box.clientWidth;
  };

  // a month name under its first game, skipped when it would run into the one before
  const months: { x: number; text: string }[] = [];
  log.forEach((l, i) => {
    const x = (offset + i) * step, text = month(l.date);
    if (i && text === month(log[i - 1].date)) return;
    const last = months[months.length - 1];
    if (last && x - last.x < 28) months.pop();   // a month with only a game or two gives way to the next
    months.push({ x, text });
  });

  return (
    <div style={{ display: "flex" }}>
      <svg width={AXIS} height={h + FOOT} aria-hidden style={{ flex: "none" }}>
        {ticks.map((v) => <text key={v} x={AXIS - 4} y={Y(v) + 3.5} textAnchor="end" fontSize={10} fill="var(--mantine-color-dimmed)">{v ? signed(v, 0) : "0"}</text>)}
      </svg>
      <div ref={ref} onScroll={(e) => {
        const box = e.currentTarget;
        atEnd.current = box.scrollLeft + box.clientWidth >= box.scrollWidth - 2;
        onScroll(box.scrollLeft);
      }} onKeyDown={key} tabIndex={0} role="group"
        aria-label={`${label} Left and right arrows move between games.`} style={{ overflowX: "auto", flex: 1, minWidth: 0 }}>
        {width > 0 && (
          <svg width={w} height={h + FOOT} style={{ display: "block" }}>
            {ticks.map((v) => <line key={v} x1={0} x2={w} y1={Y(v)} y2={Y(v)} stroke="var(--mantine-color-default-border)" opacity={v ? 0.6 : 1} />)}
            {months.map((m) => <text key={m.x} x={m.x + 22 > w ? w - 1 : m.x + 1} textAnchor={m.x + 22 > w ? "end" : "start"} y={h + 12} fontSize={10} fill="var(--mantine-color-dimmed)">{m.text}</text>)}
            {log.map((l, i) => {
              const x = (offset + i) * step, moved = i > 0 && l.team !== log[i - 1].team;
              return (
                <g key={l.id} onClick={() => onPick(l.id)} style={{ cursor: "pointer" }}>
                  <rect x={x} y={0} width={step} height={h} fill="var(--mantine-color-text)" opacity={picked === l.id ? 0.12 : 0} />
                  {l.lo != null && l.hi != null && <rect x={x + step * 0.1} y={Y(l.hi)} width={step * 0.8} height={Y(l.lo) - Y(l.hi)} rx={2} fill="var(--mantine-color-default-border)" opacity={0.65} />}
                  <rect x={x + step * 0.27} y={Math.min(Y(0), Y(l.net))} width={step * 0.46} height={Math.max(1.5, Math.abs(Y(l.net) - Y(0)))} fill={colour(l.call)} />
                  {Math.abs(l.net) > max && <path d={`M${x + step * 0.2} ${Y(l.net)} l${step * 0.3} ${l.net > 0 ? -6 : 6} l${step * 0.3} ${l.net > 0 ? 6 : -6} z`} fill={colour(l.call)} />}
                  {/* his usual range is worked out per team, so mark where the team changes */}
                  {moved && <>
                    <line x1={x} x2={x} y1={0} y2={h} stroke="var(--mantine-color-text)" strokeDasharray="3 3" />
                    <text x={x - 3} y={10} textAnchor="end" fontSize={10} fill="var(--mantine-color-dimmed)">{log[i - 1].team}</text>
                    <text x={x + 3} y={10} fontSize={10} fill="var(--mantine-color-dimmed)">{l.team}</text>
                  </>}
                </g>
              );
            })}
          </svg>
        )}
      </div>
    </div>
  );
}

/** One strip per player (one on the player page, two on Compare), on one scale and scrolling together. */
export function GameByGame({ season, who }: { season: string; who: Who[] }) {
  const level = useConfidence();
  const games = useGames(season, who);
  const { home, failed } = useHomeSides(season);
  const [pick, setPick] = useState<{ player: number; game: number } | null>(null);
  const boxes = useRef<(HTMLDivElement | null)[]>([]);
  const [scrolls, setScrolls] = useState(false);
  const all = who.map((w) => ({ ...w, log: gameLines(games.data?.get(w.id) ?? [], z()) }));
  const slots = Math.max(0, ...all.map((w) => w.log.length));
  useEffect(() => {
    const check = () => setScrolls(boxes.current.some((b) => b != null && b.scrollWidth > b.clientWidth + 1));
    const t = setTimeout(check, 60);
    window.addEventListener("resize", check);
    return () => { clearTimeout(t); window.removeEventListener("resize", check); };
  }, [slots]);

  if (games.error) return <Text size="sm" c="dimmed">Couldn't load the game-by-game numbers. Reload the page to try again.</Text>;
  if (!games.data) return <Loading />;
  if (!slots) return <Text size="sm" c="dimmed">No games with a shift chart this season.</Text>;

  const many = who.length > 1;
  const ext = SKATER_EXT;   // the same scale on every player and game, as on the game page and the cards
  const first = all.find((w) => w.log.length)!;
  const who1 = (pick && all.find((w) => w.id === pick.player)) || first;
  const sel = who1.log.find((l) => l.id === pick?.game) ?? who1.log[who1.log.length - 1];
  const sync = (from: number, left: number) => boxes.current.forEach((b, i) => { if (i !== from && b && Math.abs(b.scrollLeft - left) > 1) b.scrollLeft = left; });
  const where = failed || !home.size ? "against" : home.has(`${sel.id}:${sel.team}`) ? "vs" : "at";

  return (
    <div className="panel" style={{ padding: "10px 12px" }}>
      <Stack gap={6}>
        {all.map((w, i) => {
          const summary = w.log.length ? logSummary(w.log, level) : "No games with a shift chart this season.";
          return (
            <div key={w.id}>
              <Text size="sm" mb={4}>{many && <b>{w.name}. </b>}{summary}</Text>
              {w.log.length > 0 && <Strip log={w.log} slots={slots} ext={ext} h={many ? 110 : 150} label={`${w.name}: ${summary}`}
                picked={who1.id === w.id ? sel.id : null} onPick={(game) => setPick({ player: w.id, game })}
                scroller={(el) => { boxes.current[i] = el; }} onScroll={(left) => sync(i, left)} />}
            </div>
          );
        })}
        <Text size="sm" aria-live="polite" style={{ fontVariantNumeric: "tabular-nums" }}>
          <b>{many && `${who1.name}, `}{niceDate(sel.date, false)} {where} {sel.opp}:</b>{" "}
          <b style={{ color: sel.call === "above" || sel.call === "below" ? colour(sel.call) : undefined }}>{signed(sel.net, 2)}</b>
          {sel.lo != null && sel.hi != null ? <> · usual {signed(sel.lo, 1)} to {signed(sel.hi, 1)}</> : " · too few games for a usual range"}
          {" · "}<Anchor component={Link} to={`/game/${sel.id}`} size="sm">game page</Anchor>
        </Text>
        <Text size="xs" c="dimmed" className="prose">
          Each bar is one game: 5v5 on-ice expected goals for minus against, raw (not adjusted for linemates or
          opponents). Grey band: his usual range at that night's minutes; blue is above it, red below. Tap a bar for the game: the shaded column is the one picked (the latest until you tap), and the line above describes it.
          {many && " Both use the same scale, with the latest games lined up on the right. Colour compares each player with himself, not with the other."}
          {scrolls && " Swipe sideways for earlier games."}
        </Text>
      </Stack>
    </div>
  );
}
