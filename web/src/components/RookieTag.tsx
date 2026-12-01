import { Text } from "@mantine/core";

/** A small "R" after a name: an NHL rookie (see lib/rookie.ts for the rules). */
export function RookieTag() {
  return <Text span size="xs" fw={700} c="dimmed" ml={5} title="NHL rookie (Calder rules)" aria-label="Rookie">R</Text>;
}
