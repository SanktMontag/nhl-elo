import { Group, Text } from "@mantine/core";
import { Link } from "react-router";
import { useBase } from "./League";
import type { RecordVsPlay } from "../lib/overview";

// The site's opening picture: every team as one square, red or blue only when its share of 5v5 expected goals is
// clearly below or above 50%, grey otherwise; grouped that way, worst to best within each group.
// Each square opens the team page.

export function TeamWaffle({ rows: all, what = "5v5 expected goals" }: { rows: RecordVsPlay[]; what?: string }) {
  const base = useBase();
  // grouped (clearly worse, can't tell, clearly better), then worst to best within each group: a share alone doesn't
  // decide the colour (fewer games means a wider margin), so plain share order would interleave red and grey
  const rank = { bad: 0, even: 1, good: 2 } as const;
  const rows = all.filter((r) => r.xg.share != null).sort((a, b) => rank[a.verdict] - rank[b.verdict] || (a.xg.share ?? 0) - (b.xg.share ?? 0));
  if (!rows.length) return null;
  const n = (v: string) => rows.filter((r) => r.verdict === v).length;
  return (
    <div>
      <div className="waffle" role="list" aria-label={`Every team by share of ${what}, worst to best`}>
        {rows.map((r) => (
          <Link key={r.code} to={`${base}/teams/${r.code}`} role="listitem" className={`waffle-tile ${r.verdict}`}
            aria-label={`${r.name}: ${((r.xg.share ?? 0) * 100).toFixed(1)}% of ${what}, ${r.verdict === "even" ? "can't tell yet" : r.verdict === "good" ? "clearly better" : "clearly worse"}`}>
            {r.code}
          </Link>
        ))}
      </div>
      <Group justify="space-between" gap={4} wrap="nowrap" mt={6} className="waffle-key">
        <span className="bad"><b>{n("bad")}</b> clearly worse</span>
        <span className="even"><b>{n("even")}</b> can't tell yet</span>
        <span className="good"><b>{n("good")}</b> clearly better</span>
      </Group>
      <Text size="xs" c="dimmed" mt={2}>Each square is a team, by its share of {what}, worst to best. Tap one.</Text>
    </div>
  );
}
