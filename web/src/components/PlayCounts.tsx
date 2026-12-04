import { Anchor, Group, Text, UnstyledButton } from "@mantine/core";
import { useState } from "react";
import { Link } from "react-router";
import { TeamChip } from "./TeamStripe";
import type { RecordVsPlay } from "../lib/overview";

const GROUPS = [
  { v: "bad", label: "clearly worse" },
  { v: "even", label: "can't tell yet" },
  { v: "good", label: "clearly better" },
] as const;

/** Real or grey in one bar, worse on the left and better on the right like every bar here: how many teams are in each group at 5v5. Tap a part to see which teams. */
export function PlayCounts({ rows: all }: { rows: RecordVsPlay[] }) {
  const rows = all.filter((r) => r.xg.share != null);   // no 5v5 data yet is not "can't tell"
  const [open, setOpen] = useState<RecordVsPlay["verdict"] | null>(null);
  const groups = GROUPS.map((g) => ({
    ...g, rows: rows.filter((r) => r.verdict === g.v).sort((a, b) => (b.xg.share ?? 0) - (a.xg.share ?? 0)),
  }));
  const shown = groups.find((g) => g.v === open);
  const toggle = (v: RecordVsPlay["verdict"]) => setOpen((o) => (o === v ? null : v));
  if (!rows.length) return null;
  return (
    <div className="panel play-counts">
      <Text fw={600} ff="heading">5v5 play, {rows.length === all.length ? "all " : ""}{rows.length} teams <Text span size="xs" c="dimmed" ff="text" fw={400}>tap to see who</Text></Text>
      <div className="play-bar" aria-hidden="true">
        {groups.filter((g) => g.rows.length).map((g) => (
          <button key={g.v} type="button" tabIndex={-1} className={`play-part ${g.v}`} style={{ flexGrow: g.rows.length }} data-open={open === g.v || undefined} onClick={() => toggle(g.v)}><span /></button>
        ))}
      </div>
      <Group justify="space-between" gap={4} wrap="nowrap">
        {groups.map((g) => (
          <UnstyledButton key={g.v} className={`play-label ${g.v}`} aria-expanded={open === g.v} disabled={!g.rows.length} onClick={() => toggle(g.v)}>
            <b>{g.rows.length}</b> {g.label}
          </UnstyledButton>
        ))}
      </Group>
      {shown && (
        <div className="play-teams">
          {shown.rows.map((r) => <TeamChip key={r.code} code={r.code} to />)}
          <Anchor component={Link} to="/teams#real-or-grey" size="xs">Compare all 32 →</Anchor>
        </div>
      )}
    </div>
  );
}
