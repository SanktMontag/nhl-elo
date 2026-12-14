import { Group, SimpleGrid, Table, Text } from "@mantine/core";
import { loadCsv, useLoad } from "../data";
import { z } from "../lib/confidence";
import { often } from "../lib/posts/breakdown";
import { ledger, stLine, type StLine, type StRow } from "../lib/specialTeams";
import { Bar, KeyPicture, Tag } from "./NightPanel";
import { TeamChip } from "./TeamStripe";

// A game's special teams: where each side's goals came from (by situation), then each team's power play and penalty
// kill against its own usual for that much time. Same picture rules as the skater panels: fixed scale, grey band for
// luck, tick at the usual, colour only outside the band; better is always to the right (the kill is drawn as chances
// allowed, leftwards, with its own 0–2 numbers and captions so no number looks negative).

const EXT = 2.15, MAX = 2, TICKS = [-2, -1, 0, 1, 2];
const mmss = (min: number) => `${Math.floor(min)}:${String(Math.round((min % 1) * 60) % 60).padStart(2, "0")}`;
const ROW: React.CSSProperties = { display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 44%) 2.9rem 2.7rem", gap: 6, alignItems: "center", padding: "3px 0" };

interface Shot { team: string; state: string; result: string; xg_flurry: number }

function Line({ l }: { l: StLine }) {
  const pp = l.kind === "pp", strong = l.call === "above" || l.call === "below";
  const name = pp ? "Power play" : "Penalty kill";
  if (l.call === "none") return (
    <div style={ROW}>
      <Text size="sm" fw={500}>{name}</Text>
      <Text fz={11} c="dimmed">{l.minutes > 0 ? `only ${mmss(l.minutes)}: too little to judge` : "none tonight"}</Text>
      <span /><span />
    </div>
  );
  const s = pp ? 1 : -1;   // the kill is chances allowed, drawn leftwards so better stays right
  const lo = s > 0 ? l.lo! : -l.hi!, hi = s > 0 ? l.hi! : -l.lo!;
  return (
    <div style={ROW}>
      <div style={{ minWidth: 0 }}>
        <Text component="div" size="sm" fw={strong ? 700 : 500} lh={1.2} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: 6 }}>
          <span>{name}</span>{strong && <Tag call={l.call as "above" | "below"} />}
        </Text>
        <Text fz={11} c="dimmed" lh={1.2} className="num">{mmss(l.minutes)} · {l.goals} {pp ? (l.goals === 1 ? "goal" : "goals") : "against"}</Text>
      </div>
      <div style={{ minWidth: 0 }}>
        <Bar v={s * l.xg} lo={lo} hi={hi} tick={s * l.typical!} ext={EXT} max={MAX} ticks={TICKS} call={l.call} />
        <div style={{ position: "relative", height: 13 }} aria-hidden>
          {[0, 1, 2].map((t) => <Text key={t} fz={10} c="dimmed" className="num" style={{ position: "absolute", left: `${50 + (s * t / EXT) * 50}%`, transform: "translateX(-50%)", lineHeight: "13px" }}>{t}</Text>)}
        </div>
        <Group justify="space-between" gap={4} wrap="nowrap" aria-hidden>
          <Text fz={10} c="dimmed" lh={1.2}>{pp ? "" : "← more allowed"}</Text>
          <Text fz={10} c="dimmed" lh={1.2}>{pp ? "more made, better →" : "fewer, better →"}</Text>
        </Group>
      </div>
      <div style={{ textAlign: "right" }}>
        <Text size="sm" className="num" fw={strong ? 700 : 500} lh={1.2}
          style={{ color: l.call === "above" ? "var(--good)" : l.call === "below" ? "var(--bad)" : undefined }}>{l.xg.toFixed(2)}</Text>
        <Text fz={9} c="dimmed" lh={1.2}>{pp ? "made" : "allowed"}</Text>
      </div>
      <div style={{ textAlign: "right" }}>
        <Text fz="xs" c="dimmed" className="num" lh={1.2}>{l.typical!.toFixed(2)}</Text>
        <Text fz={9} c="dimmed" lh={1.2}>usual</Text>
      </div>
    </div>
  );
}

/** One plain line: what happened, against the team's usual for that much time. */
function say(l: StLine) {
  const pp = l.kind === "pp", t = l.typical!.toFixed(2), higher = l.xg >= l.typical!;
  const cmp = pp ? (higher ? "above" : "below") : (higher ? "worse than" : "better than");
  return <><b>{pp ? "Power play" : "Penalty kill"}:</b> {l.xg.toFixed(2)} xG {pp ? "made" : "allowed"} in {mmss(l.minutes)}, {cmp} its usual {t} ({l.call === "usual" ? "a normal night" : "outside a normal night"}).</>;
}

function TeamPanel({ team, home, pp, pk }: { team: string; home?: boolean; pp: StLine | null; pk: StLine | null }) {
  const lines = [pp, pk].filter((l): l is StLine => !!l && l.call !== "none");
  return (
    <div className="panel" style={{ padding: "10px 12px" }}>
      <Text fw={700} ff="heading" size="xl"><TeamChip code={team} home={home} to /></Text>
      {lines.length > 0 && (
        <Text component="div" size="sm" lh={1.35} mt={6} mb={4}>
          {lines.map((l) => <div key={l.kind}>{say(l)}</div>)}
        </Text>
      )}
      {pp ? <Line l={pp} /> : <Text size="sm" c="dimmed">Power-play data isn't published for this game.</Text>}
      {pk && <Line l={pk} />}
    </div>
  );
}

export function SpecialTeams({ season, gameId, A, H, shots, level }: { season: string; gameId: number; A: string; H: string; shots: Shot[]; level: number }) {
  const st = useLoad(`special-teams-${season}`, () => loadCsv<StRow>(`special_teams_${season}.csv`)
    // a file not published yet (404, or the site's index page) is expected until the next nightly; anything else is an error
    .catch((e: Error) => { if (/isn't published yet|HTTP 404/.test(e.message)) return [] as StRow[]; throw e; }));
  if (!shots.length) return null;
  const zz = z();
  const row = (t: string) => st.data?.find((r) => r.game_id === gameId && r.team === t) ?? null;
  const la = ledger(shots, A, row(A)), lh = ledger(shots, H, row(H));
  const cell = (x: { g: number; xg: number; n: number }, xgToo = true) =>
    !x.n ? <Text span c="dimmed">–</Text> : <><b className="num">{x.g}</b>{xgToo && <Text span c="dimmed" className="num"> ({x.xg.toFixed(2)})</Text>}</>;
  const rows: [string, keyof typeof la, boolean][] = [["Even strength", "EV", true], ["Power play", "PP", true], ["Short-handed", "SH", true], ["Empty net", "EN", false]];
  const lines = (team: string) => (st.data?.length ? { pp: stLine(st.data, gameId, team, "pp", zz), pk: stLine(st.data, gameId, team, "pk", zz) } : { pp: null, pk: null });
  const a = lines(A), h = lines(H);
  return (
    <div>
      <Text fw={700} ff="heading" size="xl" mb={4}>Where the goals came from</Text>
      <Table withTableBorder={false} verticalSpacing={4} maw={520} mb={4}>
        <Table.Thead><Table.Tr><Table.Th>Goals (expected goals)</Table.Th><Table.Th ta="right">{A}</Table.Th><Table.Th ta="right">{H}</Table.Th></Table.Tr></Table.Thead>
        <Table.Tbody>
          {rows.filter(([, k]) => la[k].n || lh[k].n).map(([label, k, xgToo]) => (
            <Table.Tr key={k}><Table.Td>{label}</Table.Td><Table.Td ta="right">{cell(la[k], xgToo)}</Table.Td><Table.Td ta="right">{cell(lh[k], xgToo)}</Table.Td></Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      <Text size="xs" c="dimmed" mb="md">
        Even strength includes 4-on-4, 3-on-3 overtime and 6-on-5 with a goalie pulled. Empty-net goals are shown without expected goals, which overrate those shots. Shootout goals aren't counted.
      </Text>
      <Text fw={700} ff="heading" size="xl" mb={4}>Power play and penalty kill</Text>
      <Group gap="md" mb={4} style={{ rowGap: 4 }}>
        <Group gap={6} wrap="nowrap"><KeyPicture kind={0} /><Text size="sm">a usual night for it</Text></Group>
        <Group gap={6} wrap="nowrap"><KeyPicture kind={1} /><Text size="sm">better than usual</Text></Group>
        <Group gap={6} wrap="nowrap"><KeyPicture kind={-1} /><Text size="sm">worse than usual</Text></Group>
      </Group>
      <Group gap={6} wrap="nowrap" align="flex-start" mb={8}>
        <KeyPicture kind="tick" />
        <Text size="sm" c="dimmed">
          <b style={{ color: "var(--mantine-color-text)" }}>Grey band:</b> {often(level)} of its ordinary nights land here, for this much time on the power play or kill.{" "}
          <b style={{ color: "var(--mantine-color-text)" }}>Tick:</b> its usual. <b style={{ color: "var(--mantine-color-text)" }}>Right is better:</b> each row has its own scale from 0;
          the kill counts chances allowed, so its bar grows to the left.
        </Text>
      </Group>
      {st.error && <Text size="sm" c="dimmed">Couldn't load the special-teams numbers: {String(st.error)}</Text>}
      {st.data && st.data.length === 0 && <Text size="sm" c="dimmed">Special-teams numbers arrive with the nightly update.</Text>}
      {st.data && st.data.length > 0 && (
        <SimpleGrid cols={{ base: 1, md: 2 }} spacing="sm">
          <TeamPanel team={A} pp={a.pp} pk={a.pk} />
          <TeamPanel team={H} home pp={h.pp} pk={h.pk} />
        </SimpleGrid>
      )}
      <Text size="xs" c="dimmed" mt={4}>
        Power-play time comes from the skaters' ice time. Usual: the team's own rate in its earlier games this season, for tonight's minutes; the band's width
        blends how much it swings with how much teams usually do. Tested on this season, about 1 in 10 power plays and kills land outside the 90% band, as they should.
      </Text>
    </div>
  );
}
