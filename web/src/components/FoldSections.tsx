import { Accordion, Stack, Text, Title } from "@mantine/core";
import { useEffect, useState, type ReactNode } from "react";
import { SectionLink } from "./SectionLink";

export interface Fold { id: string; title: string; hint: string; body: ReactNode; group?: string; aside?: ReactNode }   // rows next to each other with the same group share a heading

/** Page sections as fold-open rows, closed unless named in `initial`; any number can be open. A body is built when its row is first
 *  opened (charts need a visible width, and closed rows then load no files), and kept after that. `links` is a path such as "/model":
 *  each row then gets a button that copies /model/<id>, an address the page has to open and scripts/pages.ts has to write. */
export function FoldSections({ items, initial = [], links }: { items: Fold[]; initial?: string[]; links?: string }) {
  const [open, setOpen] = useState<string[]>(initial);   // rows a link points straight at
  const [seen, setSeen] = useState<ReadonlySet<string>>(new Set(initial));
  const target = initial.join();
  useEffect(() => {   // a link followed while already on the page opens its row too
    if (!target) return;
    const ids = target.split(",");
    setOpen((o) => [...new Set([...o, ...ids])]);
    setSeen((s) => new Set([...s, ...ids]));
  }, [target]);
  const groups: { name?: string; rows: Fold[] }[] = [];
  for (const f of items) {
    const last = groups[groups.length - 1];
    if (last && last.name === f.group) last.rows.push(f); else groups.push({ name: f.group, rows: [f] });
  }
  return (
    <Stack gap="lg">
      {groups.map((g) => (
        <div key={g.name ?? g.rows[0].id}>
          {g.name && <Title order={2} mb="xs">{g.name}</Title>}
          <Accordion multiple variant="contained" radius="sm" order={g.name ? 3 : 2} value={open}
            onChange={(v) => { setOpen(v); setSeen((s) => new Set([...s, ...v])); }}
            styles={{ content: { paddingInline: "var(--mantine-spacing-xs)" } }}>
            {g.rows.map((f) => (
              <Accordion.Item key={f.id} value={f.id} id={`fold-${f.id}`} style={{ scrollMarginTop: 72 }}>
                <div className={links ? "fold-row" : undefined}>
                  <Accordion.Control>
                    <span className="fold-head">
                      <span>
                        <Title component="span" order={g.name ? 4 : 3} display="block">{f.title}</Title>
                        <Text component="span" size="xs" c="dimmed" display="block">{f.hint}</Text>
                      </span>
                      {f.aside}
                    </span>
                  </Accordion.Control>
                  {links && <SectionLink to={`${links}/${f.id}`} title={f.title} />}
                </div>
                <Accordion.Panel>{seen.has(f.id) && <Stack gap="sm">{f.body}</Stack>}</Accordion.Panel>
              </Accordion.Item>
            ))}
          </Accordion>
        </div>
      ))}
    </Stack>
  );
}
