import { Answer } from "./Answer";
import { ShowAll, RECENT } from "./ShowAll";
import { Anchor, Group, Table, Text } from "@mantine/core";
import { IconCheck, IconX } from "@tabler/icons-react";
import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router";
import { loadCsv, seasonLabel, useLoad } from "../data";
import type { EloTeam } from "../lib/teams";
import { Th } from "./HeadTip";

interface Cp {
  season: number; checkpoint: string; as_of: string; franchise: number; Team: string; Abbrev: string;
  "Proj PTS": number; Playoffs: number; picked: number; made_playoffs: number | null; final_pts: number | null;
}
const CHECKPOINTS = ["Opening night", "Thanksgiving", "Christmas", "All-Star break", "Trade deadline"];
const SHORT: Record<string, string> = { "Opening night": "Opening night", Thanksgiving: "Thanksgiving", Christmas: "Christmas", "All-Star break": "All-Star", "Trade deadline": "Deadline" };

const tips = new Map<string, string>([
  ["Opening night", "Playoff chance from 10,000 simulated seasons on opening night, using only games played before that day."],
  ["Thanksgiving", "Playoff chance on US Thanksgiving, from games played before that day."],
  ["Christmas", "Playoff chance at the Christmas break, from games played before it."],
  ["All-Star", "Playoff chance at the All-Star break, from games played before it."],
  ["Deadline", "Playoff chance on trade deadline day, from games played before it."],
  ["Points", "Points the simulation projected on opening night, and the points the team actually finished with."],
  ["Result", "Whether the team made the playoffs."],
]);

/** One small cell: the chance, a bar from 0 to 100% with a tick at 50%, and whether the call was right. */
function Chance({ r }: { r: Cp }) {
  const right = r.made_playoffs == null ? null : (r.picked === 1) === (r.made_playoffs === 1);
  const p = r.Playoffs;
  const label = p > 0 && p < 0.005 ? "<1%" : p > 0.995 && p < 1 ? ">99%" : `${Math.round(p * 100)}%`;
  return (
    <div style={{ minWidth: 64 }}>
      <Group gap={4} justify="flex-end" wrap="nowrap">
        <span className="num">{label}</span>
        {right == null ? <span style={{ width: 14 }} />
          : right ? <IconCheck size={14} stroke={2.5} aria-label="called right" />
          : <IconX size={14} stroke={2.5} color="var(--mantine-color-dimmed)" aria-label="called wrong" />}
      </Group>
      <svg width="100%" height="6" viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden style={{ display: "block", marginTop: 2 }}>
        <rect x="0" y="1" width="100" height="4" rx="2" fill="var(--mantine-color-default-border)" />
        <rect x="0" y="1" width={Math.max(1, p * 100)} height="4" rx="2" fill="var(--mantine-color-dimmed)" />
        <line x1="50" x2="50" y1="0" y2="6" stroke="var(--mantine-color-text)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
      </svg>
    </div>
  );
}

/** Every past season for one franchise: what the season simulation said at each checkpoint, and what happened. */
export function TeamPredictions({ code }: { code: string }) {
  const d = useLoad("team-predictions", async () => {
    const [cp, r] = await Promise.all([loadCsv<Cp>("elo_checkpoints.csv").catch(() => [] as Cp[]), loadCsv<EloTeam>("elo_ratings.csv")]);
    return { cp, r };
  });
  const { hash } = useLocation();
  const [all, setAll] = useState(false);
  useEffect(() => {   // arriving from Model accuracy's team picker: jump here once the table exists
    if (hash === "#predictions" && d.data) document.getElementById("predictions")?.scrollIntoView();
  }, [hash, d.data]);
  if (!d.data) return null;   // optional section: skip quietly while loading or if the file is missing
  const fr = d.data.r.find((t) => t.Abbrev === code)?.franchise;
  const mine = d.data.cp.filter((x) => x.franchise === fr);
  if (!mine.length) return null;
  const seasons = [...new Set(mine.map((x) => x.season))].sort((a, b) => b - a);
  const at = (s: number, c: string) => mine.find((x) => x.season === s && x.checkpoint === c);
  const finished = seasons.filter((s) => mine.some((x) => x.season === s && x.made_playoffs != null));
  const rightAt = (c: string) => {
    const rows = finished.map((s) => at(s, c)).filter((x): x is Cp => !!x);
    return { right: rows.filter((x) => (x.picked === 1) === (x.made_playoffs === 1)).length, n: rows.length };
  };
  const open = rightAt("Opening night"), dead = rightAt("Trade deadline");
  const made = finished.filter((s) => at(s, "Opening night")?.made_playoffs === 1).length;
  return (
    <div id="predictions" style={{ scrollMarginTop: 64 }}>
      {open.n > 0 && <Answer small title={`The opening-night call was right ${open.right} of ${open.n} times; by the trade deadline, ${dead.right} of ${dead.n}.`}
        sub={`They made the playoffs in ${made} of ${finished.length} finished seasons.`} />}
      <Text size="xs" c="dimmed" className="prose" mb={6} mt={4}>
        Each season since 2013-14 (2019-20 and 2020-21 left out) re-simulated at five points with only the games played
        before that day, as the <Anchor component={Link} to="/outlook" size="sm">season outlook</Anchor> would have shown it.
        The call is <b>in</b> when the team was among its conference's 8 best playoff chances, <b>out</b> otherwise.
{" "}
        <Anchor component={Link} to="/accuracy" size="sm">Every team, every season</Anchor>.
      </Text>
      <Table.ScrollContainer minWidth={640}>
        <Table striped fz="sm" verticalSpacing={4} withTableBorder>
          <Table.Thead><Table.Tr>
            <Table.Th>Season</Table.Th>
            {CHECKPOINTS.map((c) => <Th key={c} ta="right" tips={tips}>{SHORT[c]}</Th>)}
            <Th ta="right" tips={tips}>Points</Th><Th tips={tips}>Result</Th>
          </Table.Tr></Table.Thead>
          <Table.Tbody>
            {seasons.slice(0, all ? undefined : RECENT).map((s) => {
              const o = at(s, "Opening night"), any = mine.find((x) => x.season === s)!;
              const done = any.made_playoffs != null;
              return (
                <Table.Tr key={s}>
                  <Table.Td style={{ whiteSpace: "nowrap" }}>{seasonLabel(s)}{any.Abbrev !== code ? <Text span size="xs" c="dimmed"> {any.Abbrev}</Text> : null}</Table.Td>
                  {CHECKPOINTS.map((c) => { const r = at(s, c); return <Table.Td key={c} ta="right">{r ? <Chance r={r} /> : <Text span c="dimmed">–</Text>}</Table.Td>; })}
                  <Table.Td ta="right" className="num">{o ? `${Math.round(o["Proj PTS"])} → ${any.final_pts ?? "…"}` : "–"}</Table.Td>
                  <Table.Td>{!done ? <Text span size="sm" c="dimmed">In progress</Text> : any.made_playoffs === 1 ? "Made it" : "Missed"}</Table.Td>
                </Table.Tr>
              );
            })}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      <ShowAll all={all} set={setAll} total={seasons.length} />
      <Text size="xs" c="dimmed" mt={4}>Bar: playoff chance from 0 to 100%, tick at 50%. ✓ the in/out call was right, ✗ it was wrong. Points: projected on opening night → final.</Text>
    </div>
  );
}
