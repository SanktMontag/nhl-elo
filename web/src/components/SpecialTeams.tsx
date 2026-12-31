import { Anchor, Group, SimpleGrid, Table, Text } from "@mantine/core";
import { Link } from "react-router";
import { loadCsv, useLoad, type GameRow } from "../data";
import { z } from "../lib/confidence";
import { often } from "../lib/posts/breakdown";
import { ledger, ppUnit, stLine, stSkaters, UNIT_EXT, UNIT_MAX, UNIT_TICKS, unitBar, word, type StLine, type StpRow, type StRow } from "../lib/specialTeams";
import { Answer } from "./Answer";
import { Bar, shortName, Tag } from "./NightPanel";
import { TeamChip } from "./TeamStripe";
import { useBase } from "./League";

// A game's special teams: where each side's goals came from, then two matchups, each power play against the other
// side's kill. The same chances get two verdicts, because each unit is measured against its own usual. Same picture
// rules as the skater panels: fixed scale, grey band for luck, tick at the usual, colour only outside the band, and
// right of the tick is good (chances made grow right, chances allowed grow left).

export const mmss = (min: number) => { const s = Math.round(min * 60); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

interface Shot { team: string; state: string; result: string; xg_flurry: number }

/** A file the nightly hasn't published yet (404, or the site's index page) is expected; anything else is an error. */
const orEmpty = <T,>(e: Error) => { if (/isn't published yet|HTTP 404/.test(e.message)) return [] as T[]; throw e; };

/** The season's special-teams rows: the NHL file, or the ones a PWHL page passes in. */
const useSt = (season: string, given?: StRow[]) => useLoad(given ? `special-teams-given-${given.length}` : `special-teams-${season}`,
  () => (given ? Promise.resolve(given) : loadCsv<StRow>(`special_teams_${season}.csv`).catch(orEmpty<StRow>)));

/** One unit in a matchup: its usual in words, its verdict, and its bar. */
function Unit({ team, l }: { team: string; l: StLine }) {
  const pp = l.kind === "pp", out = l.call === "above" || l.call === "below", b = unitBar(l);
  return (
    <div>
      <Group justify="space-between" gap={8} wrap="nowrap" mt={4}>
        <Text size="sm" lh={1.3}><b>{team} {pp ? "power play" : "kill"}</b> usually {pp ? "makes" : "allows"} <span className="num">{l.typical!.toFixed(2)}</span></Text>
        {out ? <Tag call={l.call as "above" | "below"} word={l.call === "above" ? "BETTER" : "WORSE"} /> : <Text fz={11} c="dimmed" style={{ whiteSpace: "nowrap" }}>a usual night</Text>}
      </Group>
      <Bar {...b} ext={UNIT_EXT} max={UNIT_MAX} ticks={UNIT_TICKS} call={l.call} />
    </div>
  );
}

/** One side's power play against the other side's kill. */
function Matchup({ team, opp, home, pp, pk }: { team: string; opp: string; home: boolean; pp: StLine | null; pk: StLine | null }) {
  const judged = [pp, pk].filter((l) => l && l.call !== "none").length > 0;
  return (
    <div className="panel" style={{ padding: "10px 12px" }}>
      <Text component="h3" m={0} fw={700} ff="heading" size="lg"><TeamChip code={team} home={home} to /> power play v <TeamChip code={opp} home={!home} to /> kill</Text>
      {!pp ? <Text size="sm" c="dimmed" mt={4}>Power-play data isn't published for this game.</Text>
        : pp.minutes <= 0 ? <Text size="sm" c="dimmed" mt={4}>No power play for {team}.</Text> : (
          <Text size="sm" mt={4}><b className="num">{pp.goals} {pp.goals === 1 ? "goal" : "goals"} on {pp.xg.toFixed(2)} xG</b> <Text span c="dimmed" className="num">in {mmss(pp.minutes)}{judged ? "" : ": too little to judge"}</Text></Text>
        )}
      {pp && pp.call !== "none" && <Unit team={team} l={pp} />}
      {pk && pk.call !== "none" && <Unit team={opp} l={pk} />}
      {judged && <>
        <div style={{ position: "relative", height: 14 }} aria-hidden>
          {UNIT_TICKS.map((t) => <Text key={t} fz={11} c="dimmed" className="num" style={{ position: "absolute", left: `${50 + (t / UNIT_EXT) * 50}%`, transform: "translateX(-50%)", lineHeight: "14px" }}>{Math.abs(t)}</Text>)}
        </div>
        <Group justify="space-between" gap={4} wrap="nowrap" aria-hidden>
          <Text fz={11} c="dimmed" lh={1.2}>← more allowed</Text><Text fz={11} c="dimmed" lh={1.2}>more made →</Text>
        </Group>
      </>}
    </div>
  );
}

/** The headline and one line of context, from official goals (`goals`: shootout winner left out). */
function summary(A: string, H: string, la: ReturnType<typeof ledger>, lh: ReturnType<typeof ledger>, goals: { a: number; h: number }) {
  const sa = la.PP.g + la.SH.g, sh = lh.PP.g + lh.SH.g, pp = la.PP.g + lh.PP.g, total = goals.a + goals.h;
  const title = sa + sh === 0 ? "No special-teams goals" : sa === sh ? `Special teams finished ${sa}–${sh}` : `${sa > sh ? A : H} won special teams ${Math.max(sa, sh)}–${Math.min(sa, sh)}`;
  if (sa + sh === 0) return { title, sub: "" };
  const ra = goals.a - sa, rh = goals.h - sh, en = ra > rh ? la.EN.g : lh.EN.g;
  const rest = ra + rh === 0 ? "" : ra === rh ? ` The rest finished level, ${ra}–${rh}.`
    : ` ${ra > rh ? A : H} won the rest ${Math.max(ra, rh)}–${Math.min(ra, rh)}${en ? `, ${word(en).toLowerCase()} of them into an empty net` : ""}.`;
  return { title, sub: `${word(pp)} of the ${total} goals came on the power play.${rest}` };
}

export function SpecialTeams({ season, gameId, A, H, goals, shots, level, given }: { season: string; gameId: number; A: string; H: string; goals: { a: number; h: number }; shots: Shot[]; level: number; /** the season's rows, already loaded (PWHL) */ given?: StRow[] }) {
  const st = useSt(season, given);
  if (!shots.length) return null;
  const zz = z();
  const row = (t: string) => st.data?.find((r) => r.game_id === gameId && r.team === t) ?? null;
  const la = ledger(shots, A, row(A)), lh = ledger(shots, H, row(H));
  const cell = (x: { g: number; xg: number; n: number }, xgToo = true) =>
    !x.n ? <Text span c="dimmed">–</Text> : <><b className="num">{x.g}</b>{xgToo && <Text span c="dimmed" className="num"> ({x.xg.toFixed(2)})</Text>}</>;
  const rows: [string, keyof typeof la, boolean][] = [["Even strength", "EV", true], ["Power play", "PP", true], ["Short-handed", "SH", true], ["Empty net", "EN", false]];
  const line = (team: string, kind: "pp" | "pk") => (st.data?.length ? stLine(st.data, gameId, team, kind, zz) : null);
  // the shot file calls pulled-goalie shots PP too, so the sentence waits for the special-teams rows
  const s = row(A) && row(H) ? summary(A, H, la, lh, goals) : { title: "Special teams", sub: "" };
  return (
    <div>
      <Answer small title={s.title} sub={s.sub} />
      <Table withTableBorder={false} verticalSpacing={4} maw={520} mt={6} mb={4}>
        <Table.Thead><Table.Tr><Table.Th>Goals (expected goals)</Table.Th><Table.Th ta="right">{A}</Table.Th><Table.Th ta="right">{H}</Table.Th></Table.Tr></Table.Thead>
        <Table.Tbody>
          {rows.filter(([, k]) => la[k].n || lh[k].n).map(([label, k, xgToo]) => (
            <Table.Tr key={k}><Table.Td>{label}</Table.Td><Table.Td ta="right">{cell(la[k], xgToo)}</Table.Td><Table.Td ta="right">{cell(lh[k], xgToo)}</Table.Td></Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      <Text size="xs" c="dimmed" mb="sm">
        Even strength includes 4-on-4, 3-on-3 overtime and 6-on-5 with a goalie pulled. Empty-net goals are shown without expected goals, which overrate those shots.
        Penalty-shot and shootout goals aren't in the table.
      </Text>
      {st.error && <Text size="sm" c="dimmed">Couldn't load the special-teams numbers: {String(st.error)}</Text>}
      {st.data && st.data.length === 0 && <Text size="sm" c="dimmed">Special-teams numbers arrive with the nightly update.</Text>}
      {st.data && st.data.length > 0 && <>
        <SimpleGrid cols={{ base: 1, md: 2 }} spacing="sm">
          <Matchup team={A} opp={H} home={false} pp={line(A, "pp")} pk={line(H, "pk")} />
          <Matchup team={H} opp={A} home pp={line(H, "pp")} pk={line(A, "pk")} />
        </SimpleGrid>
        {([[A, "pp"], [A, "pk"], [H, "pp"], [H, "pk"]] as const).some(([t, k]) => (line(t, k)?.call ?? "none") !== "none") && <>
        <Text size="sm" c="dimmed" mt={6} className="prose">
          <b style={{ color: "var(--mantine-color-text)" }}>Tick:</b> an average night for that unit, for this much time.{" "}
          <b style={{ color: "var(--mantine-color-text)" }}>Right of the tick is good</b>, for the power play and the kill.{" "}
          <b style={{ color: "var(--mantine-color-text)" }}>Grey band:</b> {often(level)} of its ordinary nights land here. Coloured only past the band.
        </Text>
        <Text size="xs" c="dimmed" mt={4}>
          Both sides share the same chances, but each is measured against its own usual: its rate in its earlier games this season. {given ? <>Time comes from the penalties called.
          Tested on 2024-26, about 6% of power plays and kills landed outside the 90% band, where 10% should.</> : <>Time comes from the skaters' ice time.
          Tested on this season, 8% of power plays and 10% of kills landed outside the 90% band, where 10% should.</>}
        </Text>
        </>}
      </>}
    </div>
  );
}

/** Who did the special-teams work, one panel per team: the first power-play unit and anyone else with a power-play
 *  point, then the kill's minutes and its goalies. One game: what happened, so no ranges and no colour (about half of
 *  the skaters with a minute on the power play don't take a shot there, so a range could never flag a bad night). */
export function PowerPlayPanels({ season, gameId, A, H, rows, stp, given }: { season: string; gameId: number; A: string; H: string; rows: GameRow[]; stp: StpRow[]; given?: StRow[] }) {
  const st = useSt(season, given), base = useBase();
  const known = stp.some((r) => r.game_id === gameId);
  const panel = (team: string, home: boolean) => {
    const r = st.data?.find((x) => x.game_id === gameId && x.team === team);
    if (!r) return null;
    const sk = stSkaters(rows, stp, gameId, team), unit = ppUnit(sk, r.pp_min);
    const kill = sk.filter((q) => q.pkMin > 0).sort((a, b) => b.pkMin - a.pkMin).slice(0, 4);
    if (!unit.length && !kill.length) return null;
    return (
      <div className="panel" style={{ padding: "10px 12px" }}>
        <Text component="h3" m={0} fw={700} ff="heading" size="lg"><TeamChip code={team} home={home} to /> on the power play</Text>
        {!unit.length ? <Text size="sm" c="dimmed">No power play.</Text> : <>
          <Text size="sm"><b className="num">{r.pp_g} {r.pp_g === 1 ? "goal" : "goals"} on {r.pp_xg.toFixed(2)} xG</b> <Text span c="dimmed" className="num">in {mmss(r.pp_min)}</Text></Text>
          <Table fz="sm" verticalSpacing={4} horizontalSpacing={6} mt={4}>
            <Table.Thead><Table.Tr>
              <Table.Th pl={0}>Skater</Table.Th><Table.Th ta="right">PP time</Table.Th>
              {known && <><Table.Th ta="right">G</Table.Th><Table.Th ta="right">A</Table.Th><Table.Th ta="right">Shots</Table.Th><Table.Th ta="right" pr={0}>ixG</Table.Th></>}
            </Table.Tr></Table.Thead>
            <Table.Tbody>
              {unit.map((q) => (
                <Table.Tr key={q.id}>
                  <Table.Td pl={0}><Anchor component={Link} to={`${base}/player/${q.id}`} size="sm">{shortName(q.name)}</Anchor></Table.Td>
                  <Table.Td ta="right" className="num">{mmss(q.ppMin)}</Table.Td>
                  {known && <>
                    <Table.Td ta="right" className="num" fw={q.g ? 700 : undefined}>{q.g}</Table.Td><Table.Td ta="right" className="num" fw={q.a ? 700 : undefined}>{q.a}</Table.Td>
                    <Table.Td ta="right" className="num">{q.sog}</Table.Td><Table.Td ta="right" className="num" pr={0}>{q.ixg.toFixed(2)}</Table.Td>
                  </>}
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </>}
        {kill.length > 0 && <Text size="sm" mt={6}><b>Most time on the kill:</b> <Text span c="dimmed">{kill.map((q) => `${shortName(q.name)} ${mmss(q.pkMin)}`).join(", ")}.</Text>{" "}
          <Text span c="dimmed" className="num">{r.pk_ga} against on {r.pk_xga.toFixed(2)} xG.</Text></Text>}
      </div>
    );
  };
  const a = panel(A, false), h = panel(H, true);
  if (!a && !h) return null;
  return (
    <div style={{ marginTop: 12 }}>
      <SimpleGrid cols={{ base: 1, md: 2 }} spacing="sm">{a}{h}</SimpleGrid>
      <Text size="xs" c="dimmed" mt={4}>
        The first unit (half or more of the power-play time), then anyone else with a power-play point. What happened, not verdicts, so nothing is coloured:
        the unit is on the ice together, so it is judged as a unit, in the matchups above.
      </Text>
    </div>
  );
}
