import { Stack, Text, Title } from "@mantine/core";

export default function Teams() {
  return (
    <Stack gap="sm" className="prose">
      <Title order={1}>Teams</Title>
      <Text>
        Team ELO ratings, playoff and Stanley Cup odds, and game predictions are still on the original site while
        they move here. They'll arrive after the player pages, with xG added to each team's page.
      </Text>
    </Stack>
  );
}
