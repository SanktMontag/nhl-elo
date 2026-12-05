import { Anchor, Group, Text } from "@mantine/core";
import { Link } from "react-router";
import { TeamChip } from "./TeamStripe";
import { signed } from "../lib/posts/svg";
import { highDanger } from "../lib/posts/breakdown";
import type { Breakdown, GoalieLine, SkaterLine } from "../lib/posts/breakdown";

const mmss = (min: number) => `${Math.floor(min)}:${String(Math.round((min % 1) * 60) % 60).padStart(2, "0")}`;
const shortName = (name: string) => {
  const [first, ...rest] = name.split(" ");
  return rest.length ? `${first[0]}. ${rest.join(" ")}` : name;
};
const hue = (call: string) => (call === "above" ? "var(--good)" : call === "below" ? "var(--bad)" : "var(--mantine-color-gray-6)");

/** The bar area: a band (his usual range), a bar from zero to tonight's value, a tick at his typical night. */
function Bar({ v, lo, hi, tick, ext, call }: { v: number; lo: number | null; hi: number | null; tick: number | null; ext: number; call: string }) {
  const at = (x: number) => `${Math.min(100, Math.max(0, 50 + (x / ext) * 50))}%`;
  const a = Math.min(0, v), b = Math.max(0, v);
  return (
    <div style={{ position: "relative", height: 22 }} aria-hidden>
      <div style={{ position: "absolute", left: "50%", top: 0, bottom: 0, width: 1, background: "var(--mantine-color-default-border)" }} />
      {lo != null && hi != null && <div style={{ position: "absolute", top: 1, bottom: 1, left: at(lo), width: `calc(${at(hi)} - ${at(lo)})`, minWidth: 2, borderRadius: 4, background: "var(--mantine-color-default-border)", opacity: 0.7 }} />}
      <div style={{ position: "absolute", top: 7, height: 8, left: at(a), width: `max(2px, calc(${at(b)} - ${at(a)}))`, borderRadius: 3, background: hue(call) }} />
      {tick != null && <div style={{ position: "absolute", top: 2, bottom: 2, left: at(tick), width: 2, marginLeft: -1, background: "var(--mantine-color-text)" }} />}
    </div>
  );
}

function Tag({ call }: { call: "above" | "below" }) {
  return <span style={{ background: hue(call), color: "#fff", fontSize: 9, fontWeight: 700, letterSpacing: 0.4, padding: "1px 6px", borderRadius: 8, whiteSpace: "nowrap" }}>{call === "above" ? "ABOVE" : "BELOW"}</span>;
}

const ROW: React.CSSProperties = { display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 46%) 3.1rem", gap: 8, alignItems: "center", padding: "3px 0" };

/** Name then tag; the tag drops to its own line rather than being cut off when the column is narrow (phones). */
const NAME: React.CSSProperties = { display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: 6 };

function SkaterRow({ l, ext }: { l: SkaterLine; ext: number }) {
  const strong = l.call === "above" || l.call === "below";
  return (
    <div style={ROW}>
      <div style={{ minWidth: 0 }}>
        <Text component="div" size="sm" fw={strong ? 700 : 500} lh={1.2} style={NAME}>
          <Anchor component={Link} to={`/player/${l.id}`} c="inherit" underline="hover" size="sm" fw="inherit">{shortName(l.name)}</Anchor>
          {strong && <Tag call={l.call as "above" | "below"} />}
        </Text>
        <Text fz={11} c="dimmed" lh={1.2} className="num">{mmss(l.toi5)} 5v5 · {l.g} G, {l.ixg.toFixed(2)} ixG{l.call === "few games" ? " · few games" : ""}</Text>
      </div>
      <Bar v={l.net} lo={l.lo} hi={l.hi} tick={l.typical} ext={ext} call={l.call} />
      <Text size="sm" ta="right" className="num" fw={strong ? 700 : 500} style={{ color: strong ? hue(l.call) : undefined }}>{signed(l.net, 2)}</Text>
    </div>
  );
}

function GoalieRow({ g, ext }: { g: GoalieLine; ext: number }) {
  const strong = g.call !== "usual", hd = highDanger(g);
  return (
    <div style={ROW}>
      <div style={{ minWidth: 0 }}>
        <Text component="div" size="sm" fw={strong ? 700 : 500} lh={1.2} style={NAME}><span>{shortName(g.name)}</span>{strong && <Tag call={g.call as "above" | "below"} />}</Text>
        <Text fz={11} c="dimmed" lh={1.2} className="num">{g.ga} GA on {g.xga.toFixed(1)} xGA</Text>
        {hd && <Text fz={11} c="dimmed" lh={1.2} className="num">{hd}</Text>}
      </div>
      <Bar v={g.gsax} lo={g.lo} hi={g.hi} tick={g.expected} ext={ext} call={g.call} />
      <Text size="sm" ta="right" className="num" fw={strong ? 700 : 500} style={{ color: strong ? hue(g.call) : undefined }}>{signed(g.gsax, 1)}</Text>
    </div>
  );
}

/** One team's "whose night was real?": every skater's 5v5 on-ice xG for minus against against his own usual range, then the goalie. */
export function NightPanel({ b, ext, gExt, home }: { b: Breakdown; ext: number; gExt: number; home?: boolean }) {
  const skaters = [...b.forwards, ...b.defence];
  const outside = skaters.filter((l) => l.call === "above" || l.call === "below").length;
  const rated = skaters.filter((l) => l.call !== "few games").length;
  const label = (s: string) => <Text size="xs" c="dimmed" fw={600} tt="uppercase" mt={8}>{s}</Text>;
  return (
    <div className="panel" style={{ padding: "10px 12px" }}>
      <Group justify="space-between" align="baseline" wrap="nowrap">
        <Text fw={700} ff="heading" size="xl" style={{ whiteSpace: "nowrap" }}>
          <TeamChip code={b.team} home={home} to />
        </Text>
        <Text size="xs" c="dimmed" ta="right">{outside} of {rated} skaters outside their usual range</Text>
      </Group>
      {b.forwards.length > 0 && <>{label("Forwards")}{b.forwards.map((l) => <SkaterRow key={l.id} l={l} ext={ext} />)}</>}
      {b.defence.length > 0 && <>{label("Defence")}{b.defence.map((l) => <SkaterRow key={l.id} l={l} ext={ext} />)}</>}
      {b.goalies.length > 0 && <>{label("In net · goals saved above expected")}{b.goalies.map((g) => <GoalieRow key={g.name} g={g} ext={gExt} />)}</>}
    </div>
  );
}
