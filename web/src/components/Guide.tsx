import { Accordion, Group, SegmentedControl, Stack, Text } from "@mantine/core";
import type { ReactNode } from "react";
import { useConfidence } from "../format";
import { LEVELS, setLevel, strength, type Level } from "../lib/confidence";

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

/** The confidence picker: one site-wide setting, remembered on this device. */
export function ConfidencePicker() {
  const level = useConfidence();
  return (
    <Group gap={8} wrap="nowrap">
      <Text size="xs" fw={500}>Confidence</Text>
      <SegmentedControl size="xs" value={String(level)} onChange={(v) => setLevel(Number(v) as Level)}
        data={LEVELS.map((l) => ({ value: String(l), label: `${l}%` }))} aria-label="Confidence level for the colours" />
    </Group>
  );
}

/** The colour key, shown wherever coloured numbers appear, with the confidence picker beside it (unless the page
 *  already has one above). */
export function ColourKey({ raw = false, picker = true }: { raw?: boolean; picker?: boolean }) {
  const level = useConfidence();
  const s = strength(level).toLowerCase();
  return (
    <Group gap="lg" wrap="wrap" align="center">
      {picker && <ConfidencePicker />}
      <Text size="xs"><span className="good">Blue</span>: {s} better than average</Text>
      <Text size="xs"><span className="bad">Red</span>: {s} worse</Text>
      <Text size="xs"><span className="even">Grey</span>: within the margin of uncertainty
        {raw ? ` (for raw results: within what luck alone produces ${level}% of the time)` : ` (${level}% range includes average)`}</Text>
      <Text size="xs" c="dimmed" w="100%">
        {level === 90 ? "90% is the default." : `Showing ${level}% ranges (default 90%).`} Lower levels colour more players
        but cry wolf more often: a truly average player shows blue or red by chance about {100 - level}% of the time.
      </Text>
    </Group>
  );
}

/** "How to read this": longer explanation folded away under the numbers it explains. */
export function HowToRead({ children }: { children: ReactNode }) {
  return (
    <Accordion variant="contained" radius="sm">
      <Accordion.Item value="how">
        <Accordion.Control><Text size="sm" fw={500}>How to read this</Text></Accordion.Control>
        <Accordion.Panel><Stack gap="xs">{children}</Stack></Accordion.Panel>
      </Accordion.Item>
    </Accordion>
  );
}
