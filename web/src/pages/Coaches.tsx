import { Anchor, Button, Stack, Table, Text, TextInput, Title } from "@mantine/core";
import { IconSearch } from "@tabler/icons-react";
import { useState } from "react";
import { Link } from "react-router";
import { Answer } from "../components/Answer";
import { LoadError, Loading } from "../components/States";
import { TeamChip } from "../components/TeamStripe";
import { loadCsv, useLoad } from "../data";
import { recordText, surname, tenure, tenureLong, type CoachStint } from "../lib/coaches";
import type { EloTeam } from "../lib/teams";

const plain = (s: string) => s.normalize("NFKD").replace(/[\u0300-\u036f.'’-]/g, "").toLowerCase();   // "st louis" finds St. Louis, "brindamour" Brind'Amour

/** The way in to every coach page: the 32 current coaches in team order, then everyone else since 2009-10 by surname.
 *  A directory, not a ranking: single coaches can't be told apart, so there is no ELO column and nothing to sort by. */
export default function Coaches() {
  const [q, setQ] = useState(""), [all, setAll] = useState(false);
  const d = useLoad("coaches-list", async () => {
    const [stints, teams] = await Promise.all([loadCsv<CoachStint>("coach_stints.csv"), loadCsv<EloTeam>("elo_ratings.csv")]);
    return { stints, team: new Map(teams.map((t) => [t.franchise, t])) };
  });
  if (d.error) return <LoadError message={d.error} />;
  if (!d.data) return <Loading />;
  const { stints, team } = d.data;
  const name = (s: CoachStint) => team.get(s.franchise)?.Team ?? "", code = (s: CoachStint) => team.get(s.franchise)?.Abbrev ?? "";
  const now = stints.filter((s) => s.current).sort((a, b) => name(a).localeCompare(name(b)));
  const newest = now.reduce<CoachStint | null>((a, b) => (!a || b.start > a.start ? b : a), null);
  const working = new Set(now.map((s) => s.slug));
  const past = new Map<string, CoachStint[]>();
  for (const s of stints) if (!working.has(s.slug)) past.set(s.slug, [...(past.get(s.slug) ?? []), s]);
  const former = [...past.values()].map((x) => x.sort((a, b) => (a.start < b.start ? -1 : 1)))
    .sort((a, b) => surname(a[0].coach).localeCompare(surname(b[0].coach)) || a[0].coach.localeCompare(b[0].coach));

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
        sub="Pick a coach to see what his teams' ELO and chances did. In team order, not ranked: a coach's results include his roster, goalies and luck." />}
      <TextInput aria-label="Find a coach or team" placeholder="Find a coach or team" leftSection={<IconSearch size={16} />} value={q}
        onChange={(e) => setQ(e.currentTarget.value)} maw={620} />

      {showNow.length > 0 && <section>
        <Title order={2} size="h3" mb={6}>Current head coaches</Title>
        <Table fz="sm" verticalSpacing={7} withTableBorder maw={620}>
          <Table.Thead><Table.Tr><Table.Th>Team</Table.Th><Table.Th>Coach</Table.Th><Table.Th ta="right">W–L–OTL</Table.Th></Table.Tr></Table.Thead>
          <Table.Tbody>
            {showNow.map((s) => (
              <Table.Tr key={s.franchise}>
                <Table.Td><TeamChip code={code(s)} to /></Table.Td>
                <Table.Td><Anchor component={Link} to={`/coach/${s.slug}`} size="sm" fw={600}>{s.coach}</Anchor>
                  <Text size="xs" c="dimmed">{tenureLong(s)}</Text></Table.Td>
                <Table.Td ta="right" className="num">{recordText(s)}</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
        <Text size="xs" c="dimmed" mt={6}>Regular-season record with this team, since 2009-10.</Text>
      </section>}

      {showPast.length > 0 && <section>
        <Title order={2} size="h3" mb={6}>Past head coaches, since 2009-10</Title>
        {find || all ? (
          <Table fz="sm" verticalSpacing={7} withTableBorder maw={620}>
            <Table.Thead><Table.Tr><Table.Th>Coach</Table.Th><Table.Th>Teams</Table.Th></Table.Tr></Table.Thead>
            <Table.Tbody>
              {showPast.map((x) => (
                <Table.Tr key={x[0].slug}>
                  <Table.Td><Anchor component={Link} to={`/coach/${x[0].slug}`} size="sm" fw={600}>{x[0].coach}</Anchor></Table.Td>
                  <Table.Td>{x.map((s) => <Text key={`${s.franchise}-${s.stint}`} size="xs"><b>{code(s)}</b> <Text component="span" inherit c="dimmed">{tenure(s)}</Text></Text>)}</Table.Td>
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
