import { Stack, Text } from "@mantine/core";
import type { ReactNode } from "react";
import { loadCsv, loadJson, useLoad, type PlayerInfo } from "../data";
import { DEFENCEMEN, FORWARDS, type CareerFile, type Now } from "../lib/career";
import { getLevel, z } from "../lib/confidence";
import { middle, outlook, standouts, type End, type Est, type Match, type Outlook } from "../lib/outlook";
import { Answer } from "./Answer";
import { loadNow } from "./CareerCompare";
import { lastName, signed } from "./RoleParts";
import { LoadError, Loading } from "./States";

const W = 358, PAD = 8, SPAN = 0.4;            // the axis runs from -SPAN to +SPAN xG per 60
const BIN = 0.025, R = 4.6, STEP = 10;         // one column per BIN, a dot every STEP px up it
const X = (v: number) => PAD + (Math.min(SPAN, Math.max(-SPAN, v)) + SPAN) / (2 * SPAN) * (W - 2 * PAD);
const INK = "var(--mantine-color-text)", DIM = "var(--mantine-color-dimmed)";

/** Same call as the role dots: blue or red when his range clears average, faded when it only leans, else grey. */
function colour({ v, se }: Est): string {
  const s = v / se, tone = s > 0 ? "var(--good)" : "var(--bad)";
  return Math.abs(s) > z() ? tone : Math.abs(s) > 1 ? `color-mix(in srgb, ${tone} 50%, var(--mantine-color-body))` : "var(--mantine-color-gray-6)";
}

const bin = (v: number) => Math.min(SPAN / BIN - 1, Math.max(-SPAN / BIN, Math.floor(v / BIN)));

/** One row of dots, a player each, the named ones outlined on top of their columns and, if `label`, named above. */
function dotRow(rows: { id: number; est: Est }[], names: Map<number, string>, floor: number, label: boolean) {
  const columns = new Map<number, { id: number; est: Est }[]>();
  for (const r of rows) columns.set(bin(r.est.v), [...(columns.get(bin(r.est.v)) ?? []), r]);
  const dots: ReactNode[] = [], tags: { x: number; top: number; text: string; v: number }[] = [];
  for (const [b, col] of columns) {
    const x = X((b + 0.5) * BIN);
    col.sort((a, c) => Number(names.has(a.id)) - Number(names.has(c.id)) || a.est.v - c.est.v).forEach((r, i) => {
      const y = floor - 2 - R - i * STEP, named = names.get(r.id);
      dots.push(<circle key={r.id} cx={x} cy={y} r={R} fill={colour(r.est)} stroke={named ? INK : "none"} strokeWidth={1.5} />);
      if (!named || !label) return;
      const same = tags.find((t) => t.x === x);   // two in one column share a label
      if (same) Object.assign(same, { top: y - R, text: `${same.text}, ${named}` });
      else tags.push({ x, top: y - R, text: named, v: r.est.v });
    });
  }
  // each label sits over its own column, lifted clear of taller columns beside it and of labels already placed
  const placed: { x0: number; x1: number; y: number }[] = [], labels: ReactNode[] = [];
  let highest = Math.min(floor, ...[...columns.values()].map((c) => floor - 2 - c.length * STEP));
  for (const t of tags.sort((a, b) => Math.abs(b.v) - Math.abs(a.v))) {
    const half = t.text.length * 2.8 + 3, cx = Math.min(W - half, Math.max(half, t.x)), x0 = cx - half, x1 = cx + half;
    let y = t.top - 4;
    for (const [b, col] of columns) {
      const at = X((b + 0.5) * BIN);
      if (at + R > x0 && at - R < x1) y = Math.min(y, floor - 2 - col.length * STEP - 3);
    }
    while (placed.some((p) => p.x0 < x1 && p.x1 > x0 && Math.abs(p.y - y) < 11)) y -= 2;
    placed.push({ x0, x1, y });
    highest = Math.min(highest, y - 9);
    labels.push(
      <g key={t.text + t.x}>
        {t.top - y > 6 && <line x1={t.x} x2={t.x} y1={y + 2} y2={t.top - 1} stroke={DIM} strokeWidth={0.8} />}
        <text x={cx} y={y} textAnchor="middle" fill={INK}>{t.text}</text>
      </g>);
  }
  return { marks: <>{dots}{labels}</>, height: floor - highest };
}

/** His rating as the site's usual bar, then his matches at his age and later, all on one axis. */
function Strip({ o, end, me, names }: { o: Outlook; end: End; me: string; names: Map<number, string> }) {
  const own = o.me[end], half = z() * own.se, s = standouts(o, end);
  const tagged = new Map([...s.best, ...s.worst].map((m) => [m.id, names.get(m.id) ?? ""]));
  const at = (get: (m: Match) => Est) => o.shown.map((m) => ({ id: m.id, est: get(m) }));
  const then = at((m) => m.then[end]), after = at((m) => m.later![end]);
  const LABEL = 15, barY = LABEL + 5;
  const y1 = barY + 14 + LABEL + 8 + dotRow(then, tagged, 0, false).height;
  const y2 = y1 + LABEL + 8 + dotRow(after, tagged, 0, true).height;
  const H = y2 + 16, tone = Math.abs(own.v) > half ? colour(own) : "var(--mantine-color-gray-6)";
  const heading = (y: number, text: string) => <text x={0} y={y} fontSize={11} fontWeight={600} fill={INK}>{text}</text>;
  const mid = middle(o, end);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ maxWidth: 480, fontSize: 10, display: "block" }} role="img"
      aria-label={`${me} now ${signed(own.v)}. The middle match was ${signed(mid.then)} at ${o.age} and ${signed(mid.later)} at ${o.from} to ${o.to}. Best later: ${s.best.map((m) => names.get(m.id)).join(", ")}. Lowest later: ${s.worst.map((m) => names.get(m.id)).join(", ")}.`}>
      <line x1={X(0)} x2={X(0)} y1={barY - 3} y2={y2} stroke={DIM} strokeWidth={1} opacity={0.5} />
      {heading(11, `${me} now`)}
      <text x={W} y={11} fontSize={11} fontWeight={600} textAnchor="end" fill={tone === "var(--mantine-color-gray-6)" ? INK : tone}>{signed(own.v)}</text>
      <rect x={X(-half)} width={X(half) - X(-half)} y={barY} height={14} rx={3} fill="var(--zone)" opacity={0.55} />
      <rect x={Math.min(X(0), X(own.v))} width={Math.abs(X(own.v) - X(0))} y={barY + 3.5} height={7} rx={3} fill={tone} />
      <line x1={X(0)} x2={X(0)} y1={barY} y2={barY + 14} stroke={DIM} strokeWidth={2} />
      {heading(barY + 14 + LABEL + 3, `His matches at ${o.age}`)}
      {dotRow(then, tagged, y1, false).marks}
      <line x1={0} x2={W} y1={y1} y2={y1} stroke={DIM} opacity={0.6} />
      {heading(y1 + LABEL, `The same players at ${o.from} to ${o.to}`)}
      {dotRow(after, tagged, y2, true).marks}
      <line x1={0} x2={W} y1={y2} y2={y2} stroke={DIM} opacity={0.6} />
      <text x={0} y={H - 3} fill={DIM}>← worse</text>
      <text x={X(0)} y={H - 3} textAnchor="middle" fill={DIM}>average skater</text>
      <text x={W} y={H - 3} textAnchor="end" fill={DIM}>better →</text>
    </svg>
  );
}

const MOVED = 0.03, MOST = 0.6;   // "usually": the middle match moved this much, and this share of them went that way
function verb(o: Outlook, end: End): string {
  const m = middle(o, end), d = m.later - m.then;
  const rose = o.shown.filter((p) => p.later![end].v > p.then[end].v).length / o.shown.length;
  return d > MOVED && rose >= MOST ? "usually improved" : d < -MOVED && rose <= 1 - MOST ? "usually slipped" : "mostly held steady";
}
const Swatch = ({ kind }: { kind: string }) => <i className={`rs-dot ${kind}`} />;

export function PlayerOutlook({ id, name, birth, season, teams, impact, defence }: { id: number; name: string; birth: string; season: number; teams: string | null; impact: Now["impact"]; defence: boolean }) {
  const path = defence ? "career_d.json" : "career.json", many = (defence ? DEFENCEMEN : FORWARDS).many;
  const data = useLoad(`outlook-${id}-${season}-${teams}-${path}`, async () => {
    const [file, now, info] = await Promise.all([loadJson<CareerFile>(path), loadNow(id, season, teams, impact), loadCsv<PlayerInfo>("player_info.csv")]);
    return { o: outlook(file, id, birth, now), min: file.min_5v5, names: new Map(info.map((p) => [p.player_id, p.name ?? `Player ${p.player_id}`])) };
  });
  if (data.error) return <LoadError message={data.error} />;
  if (!data.data) return <Loading />;
  const { o, min, names } = data.data;
  if (!o) return <Text size="sm" c="dimmed">Not enough to match him on yet: this needs a season of {min}+ 5v5 minutes, and enough past {many} his age.</Text>;

  const me = lastName(name), last = new Map([...names].map(([k, v]) => [k, lastName(v)]));
  const total = o.shown.length + o.gone.length;
  const off = middle(o, "off"), def = middle(o, "def"), a = verb(o, "off"), b = verb(o, "def");
  const change = (m: Match, end: End) => `${names.get(m.id)} (${signed(m.then[end].v)} to ${signed(m.later![end].v)})`;
  return (
    <Stack gap="md">
      <Answer small title={a === b ? `For players like him, offence and defence ${a}` : `For players like him, offence ${a} and defence ${b}`}
        sub={`The ${total} ${many} most like ${me} at ${o.age}, and where they were at ${o.from} to ${o.to}. One dot is one player.`} />
      <div className="rs-key wrap">
        <span><Swatch kind="bad" />worse</span>{getLevel() >= 80 && <span><Swatch kind="bad lean" />leans worse</span>}
        <span><Swatch kind="even" />can't tell</span>
        {getLevel() >= 80 && <span><Swatch kind="good lean" />leans better</span>}<span><Swatch kind="good" />better</span>
      </div>
      <div className="outlook-cols">
      {([["off", "Offence"], ["def", "Defence"]] as [End, string][]).map(([end, title]) => {
        const m = end === "off" ? off : def, s = standouts(o, end);
        return (
          <div key={end}>
            <Text size="sm" fw={600} ff="heading">{title}</Text>
            <Text size="xs" c="dimmed" mb={6}>Middle match <b>{signed(m.then)}</b> at {o.age}, <b>{signed(m.later)}</b> at {o.from} to {o.to}</Text>
            <Strip o={o} end={end} me={me} names={last} />
            <Text size="xs" mt={6}>Rose most: {change(s.rose, end)}. Fell most: {change(s.fell, end)}.</Text>
          </div>
        );
      })}
      </div>
      {o.gone.length > 0 && (
        <Text size="xs"><b>Not drawn, too little 5v5 time at {o.from} to {o.to}:</b> {o.gone.map((g) => names.get(g)).join(", ")}. Leaving them out flatters the group.</Text>
      )}
      <Text size="xs" c="dimmed" className="prose">
        Named: the two best and two lowest later on. They're outlined in both rows. Matched on points, ixG and 5v5 ice time over up to three seasons, plus 5v5 offence and defence at {o.age}, with defence counted double.
        Impact is xG per 60 against an average skater. Later figures average the seasons, weighted by ice time. A guide, not a forecast: matches beat a plain guess on past players, but only a little on defence. Size, draft position and junior scoring aren't counted.
      </Text>
    </Stack>
  );
}
