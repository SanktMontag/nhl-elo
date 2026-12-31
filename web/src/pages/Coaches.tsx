import { Anchor, Button, Stack, Table, Text, TextInput, Title, UnstyledButton } from "@mantine/core";
import { IconSearch } from "@tabler/icons-react";
import { useState } from "react";
import { Link } from "react-router";
import { Answer } from "../components/Answer";
import { LoadError, Loading } from "../components/States";
import { TeamChip } from "../components/TeamStripe";
import { loadCsv, useLoad } from "../data";
import { useConfidence } from "../format";
import { moved, recordText, signedInt, surname, tenure, tenureLong, type CoachStint } from "../lib/coaches";
import type { EloTeam } from "../lib/teams";

const plain = (s: string) => s.normalize("NFKD").replace(/[\u0300-\u036f.'’-]/g, "").toLowerCase();   // "st louis" finds St. Louis, "brindamour" Brind'Amour

type Key = "team" | "coach" | "gain" | "total";
interface Sort { key: Key; desc: boolean }

/** A column heading that sorts: names A to Z first, ELO highest first; a second tap turns it round. */
function SortTh({ k, label, sub, sort, set, right }: { k: Key; label: string; sub?: string; sort: Sort; set: (s: Sort) => void; right?: boolean }) {
  const on = sort.key === k, first = k === "gain" || k === "total";
  return (
    <Table.Th ta={right ? "right" : undefined} aria-sort={on ? (sort.desc ? "descending" : "ascending") : "none"}>
      <UnstyledButton onClick={() => set({ key: k, desc: on ? !sort.desc : first })} style={{ font: "inherit", textAlign: "inherit", lineHeight: 1.25 }}>
        <span style={{ whiteSpace: "nowrap" }}>{label} <span aria-hidden="true" style={{ opacity: on ? 1 : 0.35 }}>{on ? (sort.desc ? "↓" : "↑") : "↕"}</span></span>
        {sub && <Text component="span" display="block" size="xs" c="dimmed" fw={400}>{sub}</Text>}
      </UnstyledButton>
    </Table.Th>
  );
}

/** The way in to every coach page: the 32 current coaches, then everyone else since 2009-10. Opens in name order; the ELO columns
 *  sort on request. ELO won or lost includes the roster, goalies and luck, so the page says it doesn't rank coaches, and bold
 *  marks the few stretches outside the usual swing. */
export default function Coaches() {
  const [q, setQ] = useState(""), [all, setAll] = useState(false), level = useConfidence();
  const [sort, setSort] = useState<Sort>({ key: "team", desc: false }), [pastSort, setPastSort] = useState<Sort>({ key: "coach", desc: false });
  const d = useLoad("coaches-list", async () => {
    const [stints, teams] = await Promise.all([loadCsv<CoachStint>("coach_stints.csv"), loadCsv<EloTeam>("elo_ratings.csv")]);
    return { stints, team: new Map(teams.map((t) => [t.franchise, t])) };
  });
  if (d.error) return <LoadError message={d.error} />;
  if (!d.data) return <Loading />;
  const { stints, team } = d.data;
  const name = (s: CoachStint) => team.get(s.franchise)?.Team ?? "", code = (s: CoachStint) => team.get(s.franchise)?.Abbrev ?? "";
  const totals = new Map<string, number>();   // every job since 2009-10
  for (const s of stints) totals.set(s.slug, (totals.get(s.slug) ?? 0) + s.gain);
  const total = (s: CoachStint) => totals.get(s.slug)!;
  const byName = (a: CoachStint, b: CoachStint) => surname(a.coach).localeCompare(surname(b.coach)) || a.coach.localeCompare(b.coach);
  const order = ({ key, desc }: Sort) => (a: CoachStint, b: CoachStint) =>
    (key === "team" ? name(a).localeCompare(name(b)) : key === "coach" ? byName(a, b) : key === "gain" ? a.gain - b.gain : total(a) - total(b)) * (desc ? -1 : 1) || byName(a, b);
  const now = stints.filter((s) => s.current).sort(order(sort));
  const newest = now.reduce<CoachStint | null>((a, b) => (!a || b.start > a.start ? b : a), null);
  const working = new Set(now.map((s) => s.slug));
  const past = new Map<string, CoachStint[]>();
  for (const s of stints) if (!working.has(s.slug)) past.set(s.slug, [...(past.get(s.slug) ?? []), s]);
  const former = [...past.values()].map((x) => x.sort((a, b) => (a.start < b.start ? -1 : 1)))
    .sort((a, b) => order(pastSort)(a[0], b[0]));

  const find = plain(q.trim());
  const hit = (...words: string[]) => !find || words.some((w) => plain(w).includes(find));
  // a team search finds its past coaches too, and a current coach by any team he has had
  const teamsOf = (xs: CoachStint[]) => xs.flatMap((s) => [name(s), code(s)]);
  const showNow = now.filter((s) => hit(s.coach, ...teamsOf(stints.filter((x) => x.slug === s.slug))));
  const showPast = former.filter((x) => hit(x[0].coach, ...teamsOf(x)));

  return (
    <Stack gap="md">
      <Title order={1}>Coaches</Title>
      {newest && <Answer title={`Newest behind the bench: ${newest.coach}, ${name(newest)}, ${tenureLong(newest)}.`}
        sub="Pick a coach to see what his teams' ELO and chances did. Sorting by ELO doesn't rank the coaches: it includes their rosters, goalies and luck, and long stays have more time to add up." />}
      <TextInput aria-label="Find a coach or team" placeholder="Find a coach or team" leftSection={<IconSearch size={16} />} value={q}
        onChange={(e) => setQ(e.currentTarget.value)} maw={620} />

      {showNow.length > 0 && <section>
        <Title order={2} size="h3" mb={6}>Current head coaches</Title>
        <Table fz="sm" verticalSpacing={7} withTableBorder maw={620}>
          <Table.Thead><Table.Tr>
            <SortTh k="team" label="Team" sort={sort} set={setSort} /><SortTh k="coach" label="Coach" sort={sort} set={setSort} />
            <SortTh k="gain" label="ELO" sub="this team" sort={sort} set={setSort} right /><SortTh k="total" label="ELO" sub="all jobs" sort={sort} set={setSort} right />
          </Table.Tr></Table.Thead>
          <Table.Tbody>
            {showNow.map((s) => (
              <Table.Tr key={s.franchise}>
                <Table.Td><TeamChip code={code(s)} to /></Table.Td>
                <Table.Td><Anchor component={Link} to={`/coach/${s.slug}`} size="sm" fw={600}>{s.coach}</Anchor>
                  <Text size="xs" c="dimmed">{tenure(s)}</Text><Text size="xs" c="dimmed" className="num">{recordText(s)}</Text></Table.Td>
                <Table.Td ta="right" className="num" fw={moved(s, level) ? 700 : 400}>{signedInt(s.gain)}</Table.Td>
                <Table.Td ta="right" className="num">{signedInt(total(s))}</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
        <Text size="xs" c="dimmed" mt={6}>ELO won or lost in games, playoffs included, without the off-season pull to 1500. Bold: outside the usual swing for that many games, at {level}%. All jobs adds up every team since 2009-10, when names start, and has no usual swing to compare with. Records are regular season with this team.</Text>
      </section>}

      {showPast.length > 0 && <section>
        <Title order={2} size="h3" mb={6}>Past head coaches, since 2009-10</Title>
        {find || all ? (
          <Table fz="sm" verticalSpacing={7} withTableBorder maw={620}>
            <Table.Thead><Table.Tr><SortTh k="coach" label="Coach" sort={pastSort} set={setPastSort} /><Table.Th>Teams</Table.Th><SortTh k="total" label="ELO" sub="all jobs" sort={pastSort} set={setPastSort} right /></Table.Tr></Table.Thead>
            <Table.Tbody>
              {showPast.map((x) => (
                <Table.Tr key={x[0].slug}>
                  <Table.Td><Anchor component={Link} to={`/coach/${x[0].slug}`} size="sm" fw={600}>{x[0].coach}</Anchor></Table.Td>
                  <Table.Td>{x.map((s) => <Text key={`${s.franchise}-${s.stint}`} size="xs"><b>{code(s)}</b> <Text component="span" inherit c="dimmed">{tenure(s)}</Text></Text>)}</Table.Td>
                  <Table.Td ta="right" className="num">{signedInt(total(x[0]))}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        ) : <Button variant="default" size="xs" onClick={() => setAll(true)}>Show all {former.length} past coaches</Button>}
      </section>}
      {!showNow.length && !showPast.length && <Text size="sm">No NHL head coach since 2009-10 matches "{q.trim()}".</Text>}
    </Stack>
  );
}
