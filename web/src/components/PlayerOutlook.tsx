import { Stack, Text } from "@mantine/core";
import { loadCsv, loadJson, useLoad, type PlayerInfo } from "../data";
import { DEFENCEMEN, FORWARDS, type CareerFile, type Now } from "../lib/career";
import { getLevel, z } from "../lib/confidence";
import { call, dotRow, middle, outlook, SPAN, standouts, trend, type End, type Est, type Match, type Outlook } from "../lib/outlook";
import { Answer } from "./Answer";
import { loadNow } from "./CareerCompare";
import { lastName, signed } from "./RoleParts";
import { LoadError, Loading } from "./States";

const W = 358, PAD = 8;
const X = (v: number) => PAD + (Math.min(SPAN, Math.max(-SPAN, v)) + SPAN) / (2 * SPAN) * (W - 2 * PAD);
const INK = "var(--mantine-color-text)", DIM = "var(--mantine-color-dimmed)";

function colour(est: Est): string {
  const { side, lean } = call(est);
  return side === "even" ? "var(--mantine-color-gray-6)" : lean ? `color-mix(in srgb, var(--${side}) 50%, var(--mantine-color-body))` : `var(--${side})`;
}

const SIZE = { x: X, r: 4.6, step: 10, char: 5.6, line: 11, left: 0, right: W };

/** A row of dots and its names, standing on the line at `floor`. */
function Row({ row, floor }: { row: ReturnType<typeof dotRow>; floor: number }) {
  return (
    <g transform={`translate(0,${floor})`}>
      {row.dots.map((d) => <circle key={d.id} cx={d.x} cy={d.y} r={SIZE.r} fill={colour(d.est)} stroke={d.named ? INK : "none"} strokeWidth={1.5} />)}
      {row.labels.map((l) => (
        <g key={l.text}>
          {l.dotTop - l.y > 6 && <line x1={l.dotX} x2={l.dotX} y1={l.y + 2} y2={l.dotTop - 1} stroke={DIM} strokeWidth={0.8} />}
          <text x={l.cx} y={l.y} textAnchor="middle" fill={INK}>{l.text}</text>
        </g>
      ))}
    </g>
  );
}

/** His rating as the site's usual bar, then his matches at his age and later, all on one axis. */
function Strip({ o, end, me, names }: { o: Outlook; end: End; me: string; names: Map<number, string> }) {
  const own = o.me[end], half = z() * own.se, s = standouts(o, end);
  const tagged = new Map([...s.best, ...s.worst].map((m) => [m.id, names.get(m.id) ?? ""]));
  const at = (get: (m: Match) => Est) => o.shown.map((m) => ({ id: m.id, est: get(m) }));
  const then = dotRow(at((m) => m.then[end]), tagged, SIZE, false), after = dotRow(at((m) => m.later![end]), tagged, SIZE, true);
  const LABEL = 15, barY = LABEL + 5;
  const y1 = barY + 14 + LABEL + 8 + then.height;
  const y2 = y1 + LABEL + 8 + after.height;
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
      <Row row={then} floor={y1} />
      <line x1={0} x2={W} y1={y1} y2={y1} stroke={DIM} opacity={0.6} />
      {heading(y1 + LABEL, `The same players at ${o.from} to ${o.to}`)}
      <Row row={after} floor={y2} />
      <line x1={0} x2={W} y1={y2} y2={y2} stroke={DIM} opacity={0.6} />
      <text x={0} y={H - 3} fill={DIM}>← worse</text>
      <text x={X(0)} y={H - 3} textAnchor="middle" fill={DIM}>average skater</text>
      <text x={W} y={H - 3} textAnchor="end" fill={DIM}>better →</text>
    </svg>
  );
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
  const off = middle(o, "off"), def = middle(o, "def"), a = trend(o, "off"), b = trend(o, "def");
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
