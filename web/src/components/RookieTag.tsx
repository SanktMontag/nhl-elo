import { Text } from "@mantine/core";

/** A small "R" after a name: an NHL rookie (see lib/rookie.ts for the rules). */
export function RookieTag({ title = "NHL rookie (Calder rules)" }: { title?: string }) {
  return <Text span size="xs" fw={700} c="dimmed" ml={5} title={title} aria-label="Rookie">R</Text>;
}
