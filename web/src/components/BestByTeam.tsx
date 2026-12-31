import { Stack, Text } from "@mantine/core";
import { getLevel } from "../lib/confidence";
import { Glyph, KeyLine, PlayerRows } from "./Answer";
import { MiniBars } from "./Minis";
import { FoldSections } from "./FoldSections";

type Row = { id: number; name: string; team: string; v: number; m: number; note?: string };

/** A closed row on the leader pages: each team's highest pELO (PWHL: ixG/60 above average), best first. `rows` is every eligible player. */
export function BestByTeam({ rows, hint, note, pwhl, digits, unit = "pELO: ELO points he adds per game", what = "pELO" }: {
  rows: Row[]; hint: string; note: string; pwhl?: boolean; digits?: number; unit?: string; what?: string;
}) {
  const best = new Map<string, Row>();
  for (const r of rows) if (r.team && !(best.get(r.team)?.v! >= r.v)) best.set(r.team, r);
  const list = [...best.values()].sort((a, b) => b.v - a.v);
  if (!list.length) return null;
  const clear = list.filter((r) => r.v - r.m > 0).length;
  return (
    <FoldSections items={[{ id: "teams", title: "Best on each team", hint, aside: <MiniBars v={list.map((r) => r.v)} strong={list.map((r) => Math.abs(r.v) > r.m)} />, body: (
      <Stack gap={6}>
        <Text size="sm" c="dimmed" className="prose">
          {clear} of {list.length} team leaders {clear === 1 ? "is" : "are"} clearly above average. {note}
        </Text>
        <PlayerRows pwhl={pwhl} digits={digits} unit={unit} rows={list} />
        <KeyLine items={[[<Glyph kind="range" />, `${what}, ${getLevel()}% range; centre line = average`]]} />
      </Stack>
    ) }]} />
  );
}
