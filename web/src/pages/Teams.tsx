import { Anchor, SimpleGrid, Stack, Text, Title, UnstyledButton } from "@mantine/core";
import { Link } from "react-router";
import { loadCsv, loadTeams, useLoad, useMeta, type SkaterRow } from "../data";
import { LoadError, Loading } from "../components/States";

export default function Teams() {
  const meta = useMeta();
  const season = meta.data?.current_season;
  const data = useLoad(`teams-${season}`, async () => {
    if (!season) return null;
    const [teams, sk] = await Promise.all([loadTeams(season), loadCsv<SkaterRow>(`skaters_${season}.csv`)]);
    const count = new Map<string, number>();
    for (const r of sk) count.set(r.team, (count.get(r.team) ?? 0) + 1);
    return { teams: [...teams.values()], count };
  });
  if (meta.error || data.error) return <LoadError message={(meta.error ?? data.error)!} />;
  if (!data.data) return <Loading />;
  const { teams, count } = data.data;
  const divisions = [...new Set(teams.map((t) => t.division))].sort();

  return (
    <Stack gap="lg">
      <div className="prose">
        <Title order={1}>Teams</Title>
        <Text c="dimmed" size="sm">
          Pick a team to see its current roster with every player's numbers and ratings. Team ELO ratings, playoff odds
          and game predictions are still on the{" "}
          <Anchor href="https://nhl-elo.streamlit.app" target="_blank" rel="noopener noreferrer" size="sm">original site</Anchor> while they
          move here.
        </Text>
      </div>
      {divisions.map((div) => (
        <div key={div}>
          <Title order={2} mb="xs">{div}</Title>
          <SimpleGrid cols={{ base: 2, sm: 4, xl: 8 }} spacing="xs">
            {teams.filter((t) => t.division === div).sort((a, b) => a.name.localeCompare(b.name)).map((t) => (
              <UnstyledButton key={t.code} component={Link} to={`/teams/${t.code}`} className="panel team-tile">
                <Text fw={600} ff="heading" size="lg" lh={1.1}>{t.code}</Text>
                <Text size="xs" c="dimmed" lh={1.25}>{t.name}</Text>
                <Text size="xs" c="dimmed">{count.get(t.code) ?? 0} skaters this season</Text>
              </UnstyledButton>
            ))}
          </SimpleGrid>
        </div>
      ))}
    </Stack>
  );
}
