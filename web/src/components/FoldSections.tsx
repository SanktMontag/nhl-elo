import { Accordion, Stack, Text, Title } from "@mantine/core";
import { useState, type ReactNode } from "react";

export interface Fold { id: string; title: string; hint: string; body: ReactNode }

/** Page sections as fold-open rows, closed to start; any number can be open. A body is built when its row is first
 *  opened (charts need a visible width, and closed rows then load no files), and kept after that. */
export function FoldSections({ items }: { items: Fold[] }) {
  const [open, setOpen] = useState<string[]>([]);
  const [seen, setSeen] = useState<ReadonlySet<string>>(new Set());
  return (
    <Accordion multiple variant="contained" radius="sm" order={2} value={open}
      onChange={(v) => { setOpen(v); setSeen((s) => new Set([...s, ...v])); }}
      styles={{ content: { paddingInline: "var(--mantine-spacing-xs)" } }}>
      {items.map((f) => (
        <Accordion.Item key={f.id} value={f.id}>
          <Accordion.Control>
            <Title component="span" order={3} display="block">{f.title}</Title>
            <Text component="span" size="xs" c="dimmed" display="block">{f.hint}</Text>
          </Accordion.Control>
          <Accordion.Panel>{seen.has(f.id) && <Stack gap="sm">{f.body}</Stack>}</Accordion.Panel>
        </Accordion.Item>
      ))}
    </Accordion>
  );
}
