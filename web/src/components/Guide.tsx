import { Accordion, Group, Text } from "@mantine/core";

export interface Term { term: string; def: string }

/** "What the columns mean": definitions under a table, collapsed by default so the table stays on screen. */
export function ColumnGuide({ terms, title = "What the columns mean" }: { terms: Term[]; title?: string }) {
  return (
    <Accordion variant="contained" radius="sm">
      <Accordion.Item value="guide">
        <Accordion.Control><Text size="sm" fw={500}>{title}</Text></Accordion.Control>
        <Accordion.Panel>
          <dl className="guide">
            {terms.map((t) => (
              <div key={t.term}><dt>{t.term}</dt><dd>{t.def}</dd></div>
            ))}
          </dl>
        </Accordion.Panel>
      </Accordion.Item>
    </Accordion>
  );
}

/** The colour key, shown wherever coloured numbers appear. */
export function ColourKey({ raw = false }: { raw?: boolean }) {
  return (
    <Group gap="lg" wrap="wrap">
      <Text size="xs"><span className="good">Blue</span>: clearly better than average</Text>
      <Text size="xs"><span className="bad">Red</span>: clearly worse</Text>
      <Text size="xs"><span className="even">Grey</span>: within the margin of uncertainty
        {raw ? " (for raw results: within what luck alone produces 90% of the time)" : " (90% range includes average)"}</Text>
    </Group>
  );
}
