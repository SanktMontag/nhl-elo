import { Anchor, Group, Text } from "@mantine/core";
import { Link } from "react-router";
import { TeamChip } from "./TeamStripe";
import { useBase, usePronoun } from "./League";
import { signed } from "../lib/posts/svg";
import { GOALIE_EXT, GOALIE_MAX, GOALIE_TICKS, highDanger, often, SKATER_EXT, SKATER_MAX, SKATER_TICKS, tooShort } from "../lib/posts/breakdown";
import type { Breakdown, GoalieLine, SkaterLine } from "../lib/posts/breakdown";

// Same rules as the player breakdown card: fixed scales (the same on every game), goalies apart on their own scale,
// a picture key, and "Tonight" next to "Usual". Colour only outside the band; the level follows the reader's setting.

const mmss = (min: number) => { const s = Math.round(min * 60); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
const points = (g: number, a: number) => [g && `${g} G`, a && `${a} A`].filter(Boolean).join(", ");
export const shortName = (name: string) => {
  const [first, ...rest] = name.split(" ");
  return rest.length ? `${first[0]}. ${rest.join(" ")}` : name;
};
const hue = (call: string) => (call === "above" ? "var(--good)" : call === "below" ? "var(--bad)" : "var(--mantine-color-gray-6)");
const BAND = "var(--mantine-color-default-border)";
const clip = (v: number, m: number) => Math.max(-m, Math.min(m, v));

/** Gridlines at the scale's whole-number ticks (behind a row's bar). */
function Grid({ ticks, ext }: { ticks: number[]; ext: number }) {
  return <>{ticks.filter((t) => t % 1 === 0).map((t) => (
    <div key={t} style={{ position: "absolute", top: 0, bottom: 0, left: `${50 + (t / ext) * 50}%`, width: 1,
      background: t === 0 ? "var(--mantine-color-dimmed)" : BAND, opacity: t === 0 ? 0.7 : 0.45 }} />
  ))}</>;
}

/** A band (his usual range), a bar from zero to tonight's value, a tick at his usual night. Bars stop at the outer tick
 *  and end in an arrow past it. */
export function Bar({ v, lo, hi, tick, ext, max, ticks, call }: {
  v: number; lo: number | null; hi: number | null; tick: number | null; ext: number; max: number; ticks: number[]; call: string;
}) {
  const at = (x: number) => 50 + (clip(x, max) / ext) * 50;
  const a = Math.min(0, v), b = Math.max(0, v), past = Math.abs(v) > max;
  return (
    <div style={{ position: "relative", height: 24 }} aria-hidden>
      <Grid ticks={ticks} ext={ext} />
      {lo != null && hi != null && <div style={{ position: "absolute", top: 2, bottom: 2, left: `${at(lo)}%`, width: `${at(hi) - at(lo)}%`, minWidth: 2, borderRadius: 4, background: BAND, opacity: 0.8 }} />}
      <div style={{ position: "absolute", top: 8, height: 8, left: `${at(a)}%`, width: `max(2px, ${at(b) - at(a)}%)`, borderRadius: 3, background: hue(call) }} />
      {past && <div style={{ position: "absolute", top: 6, left: `${at(v)}%`, marginLeft: v > 0 ? 0 : -7, width: 0, height: 0,
        borderTop: "6px solid transparent", borderBottom: "6px solid transparent", [v > 0 ? "borderLeft" : "borderRight"]: `7px solid ${hue(call)}` }} />}
      {tick != null && <div style={{ position: "absolute", top: 2, bottom: 2, left: `${at(tick)}%`, width: 2, marginLeft: -1, background: "var(--mantine-color-text)" }} />}
    </div>
  );
}

export function Tag({ call, word }: { call: "above" | "below"; word?: string }) {
  return <span style={{ background: hue(call), color: "#fff", fontSize: 9, fontWeight: 700, letterSpacing: 0.4, padding: "1px 6px", borderRadius: 8, whiteSpace: "nowrap" }}>{word ?? (call === "above" ? "ABOVE" : "BELOW")}</span>;
}

// name · bar · tonight · usual
const ROW: React.CSSProperties = { display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 44%) 2.9rem 2.7rem", gap: 6, alignItems: "center", padding: "2px 0" };

/** Name then tag; the tag drops to its own line rather than being cut off when the column is narrow (phones). */
const NAME: React.CSSProperties = { display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: 6 };

/** Column heads and the scale's numbers, over the rows. */
function Axis({ ticks, ext, tonight, usual }: { ticks: number[]; ext: number; tonight: string; usual?: string }) {
  return (
    <div style={{ ...ROW, padding: "6px 0 0" }}>
      <span />
      <div style={{ position: "relative", height: 14 }}>
        {ticks.filter((t) => t === 0 || Math.abs(t) % 1 === 0).map((t) => (
          <Text key={t} fz={10} c="dimmed" className="num" style={{ position: "absolute", left: `${50 + (t / ext) * 50}%`, transform: "translateX(-50%)", lineHeight: "14px" }}>
            {t === 0 ? "0" : signed(t, 0)}
          </Text>
        ))}
      </div>
      <Text fz={10} c="dimmed" ta="right">{tonight}</Text>
      <Text fz={10} c="dimmed" ta="right">{usual ?? ""}</Text>
    </div>
  );
}

function SkaterRow({ l }: { l: SkaterLine }) {
  const base = useBase();
  const pp = points(l.ppG, l.ppA), rest = points(Math.max(0, l.g - l.ppG), Math.max(0, l.a - l.ppA));
  const strong = l.call === "above" || l.call === "below";
  return (
    <div style={ROW}>
      <div style={{ minWidth: 0 }}>
        <Text component="div" size="sm" fw={strong ? 700 : 500} lh={1.2} style={NAME}>
          <Anchor component={Link} to={`${base}/player/${l.id}`} c="inherit" underline="hover" size="sm" fw="inherit">{shortName(l.name)}</Anchor>
          {strong && <Tag call={l.call as "above" | "below"} />}
        </Text>
        <Text fz={11} c="dimmed" lh={1.2}><span className="num">{mmss(l.toi5)} 5v5</span>{rest && <> · <span className="num">{rest}</span></>}</Text>
        {pp && <Text fz={11} lh={1.2} fw={600} className="num">PP {mmss(l.ppMin)} · {pp}</Text>}
        {l.call === "few games" && <Text fz={11} c="dimmed" lh={1.2}>{tooShort(l) ? "too short a night to judge" : "few games: no usual range yet"}</Text>}
      </div>
      <Bar v={l.net} lo={l.lo} hi={l.hi} tick={l.typical} ext={SKATER_EXT} max={SKATER_MAX} ticks={SKATER_TICKS} call={l.call} />
      <Text size="sm" ta="right" className="num" fw={strong ? 700 : 500} style={{ color: strong ? hue(l.call) : undefined }}>{signed(l.net, 2)}</Text>
      <Text fz="xs" ta="right" c="dimmed" className="num">{l.typical != null ? signed(l.typical, 2) : ""}</Text>
    </div>
  );
}

function GoalieRow({ g }: { g: GoalieLine }) {
  const strong = g.call !== "usual", hd = highDanger(g);
  return (
    <div style={ROW}>
      <div style={{ minWidth: 0 }}>
        <Text component="div" size="sm" fw={strong ? 700 : 500} lh={1.2} style={NAME}><span>{shortName(g.name)}</span>{strong && <Tag call={g.call as "above" | "below"} />}</Text>
        <Text fz={11} c="dimmed" lh={1.2} className="num">{g.ga} GA on {g.xga.toFixed(1)} xGA</Text>
        {hd && <Text fz={11} c="dimmed" lh={1.2} className="num">{hd}</Text>}
      </div>
      <Bar v={g.gsax} lo={g.lo} hi={g.hi} tick={g.expected} ext={GOALIE_EXT} max={GOALIE_MAX} ticks={GOALIE_TICKS} call={g.call} />
      <Text size="sm" ta="right" className="num" fw={strong ? 700 : 500} style={{ color: strong ? hue(g.call) : undefined }}>{signed(g.gsax, 1)}</Text>
      <Text fz="xs" ta="right" c="dimmed" className="num">{g.expected != null ? signed(g.expected, 1) : ""}</Text>
    </div>
  );
}

/** A key picture, as on the cards: a band with a bar inside it, past its right end, past its left end; or a band with a tick. */
export function KeyPicture({ kind, size = 1 }: { kind: 0 | 1 | -1 | "tick"; size?: number }) {
  const w = 60 * size, h = 18 * size, z0 = 22 * size;
  const end = kind === 0 ? 44 * size : kind === 1 ? 72 * size : -12 * size;
  return (
    <svg width={90 * size} height={h + 6} viewBox={`${-14 * size} -3 ${90 * size} ${h + 6}`} aria-hidden style={{ flex: "none" }}>
      <rect x={0} y={0} width={w} height={h} rx={4} fill={BAND} opacity={0.8} />
      {kind === "tick"
        ? <line x1={38 * size} x2={38 * size} y1={-1} y2={h + 1} stroke="var(--mantine-color-text)" strokeWidth={2.5} />
        : <>
          <line x1={z0} x2={z0} y1={-3} y2={h + 3} stroke="var(--mantine-color-dimmed)" strokeWidth={1.5} />
          <rect x={Math.min(z0, end)} y={h / 2 - 4 * size} width={Math.abs(end - z0)} height={8 * size} rx={3} fill={hue(kind === 0 ? "usual" : kind === 1 ? "above" : "below")} />
        </>}
    </svg>
  );
}

/** The key for the whole section: three kinds of night, then what the band and tick mean at the reader's level. */
export function NightKey({ level, wide = false }: { level: number; /** the range is drawn wider than the level asks (PWHL) */ wide?: boolean }) {
  const { his, him } = usePronoun();
  const item = (k: 0 | 1 | -1, s: string) => <Group gap={6} wrap="nowrap"><KeyPicture kind={k} /><Text size="sm">{s}</Text></Group>;
  return (
    <div>
      <Group gap="md" mb={6} style={{ rowGap: 4 }}>{item(0, `a usual night for ${him}`)}{item(1, "unusually good")}{item(-1, "unusually bad")}</Group>
      <Group gap={6} wrap="nowrap" align="flex-start">
        <KeyPicture kind="tick" />
        <Text size="sm" c="dimmed">
          <b style={{ color: "var(--mantine-color-text)" }}>Grey band:</b> {wide && "at least "}{often(level)} of {his} ordinary nights land here, at this ice time.{" "}
          <b style={{ color: "var(--mantine-color-text)" }}>Tick:</b> {his} usual night; <b style={{ color: "var(--mantine-color-text)" }}>a good player's sits right of 0.</b>
        </Text>
      </Group>
    </div>
  );
}

/** One team's panel: every skater's 5v5 on-ice xG for minus against against his own usual range, then the goalies in a box of
 *  their own on their own scale. */
export function NightPanel({ b, home }: { b: Breakdown; home?: boolean }) {
  const { his } = usePronoun();
  const skaters = [...b.forwards, ...b.defence];
  const outside = skaters.filter((l) => l.call === "above" || l.call === "below").length;
  const rated = skaters.filter((l) => l.call !== "few games").length;
  const label = (s: string) => <Text size="xs" c="dimmed" fw={600} tt="uppercase" mt={6}>{s}</Text>;
  return (
    <div className="panel" style={{ padding: "10px 12px" }}>
      <Group justify="space-between" align="baseline" wrap="nowrap">
        <Text fw={700} ff="heading" size="xl" style={{ whiteSpace: "nowrap" }}>
          <TeamChip code={b.team} home={home} to />
        </Text>
        <Text size="xs" c="dimmed" ta="right">{outside} of {rated} skaters had a night unlike their usual</Text>
      </Group>
      <Text size="xs" fw={700} mt={8} style={{ letterSpacing: 0.3 }}>SKATERS · 5v5 ON-ICE xG FOR − AGAINST</Text>
      <Axis ticks={SKATER_TICKS} ext={SKATER_EXT} tonight="Tonight" usual="Usual" />
      {b.forwards.length > 0 && <>{label("Forwards")}{b.forwards.map((l) => <SkaterRow key={l.id} l={l} />)}</>}
      {b.defence.length > 0 && <>{label("Defence")}{b.defence.map((l) => <SkaterRow key={l.id} l={l} />)}</>}
      {b.goalies.length > 0 && (
        <div style={{ border: "1px solid var(--mantine-color-default-border)", borderRadius: 8, padding: "8px 10px", marginTop: 10 }}>
          <Text size="xs" fw={700} style={{ letterSpacing: 0.3 }}>IN NET · GOALS SAVED ABOVE EXPECTED · A DIFFERENT SCALE (GOALS, NOT xG)</Text>
          <Text fz={11} c="dimmed" mt={2}>Band: an average goalie's luck on these shots ({often(b.level)}). Tick and Usual: what {his} talent expects.</Text>
          <Axis ticks={GOALIE_TICKS} ext={GOALIE_EXT} tonight="Tonight" usual="Usual" />
          {b.goalies.map((g) => <GoalieRow key={g.name} g={g} />)}
        </div>
      )}
    </div>
  );
}
