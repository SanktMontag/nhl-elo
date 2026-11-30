import { SimpleGrid, Text } from "@mantine/core";
import { RatingTile } from "./Rating";
import { PELO_HELP, type Pelo } from "../lib/pelo";

const sgn = (v: number, d = 0) => {
  const s = Math.abs(v).toFixed(d);
  return Number(s) === 0 ? s : `${v > 0 ? "+" : "−"}${s}`;
};

/** pELO tile plus where it comes from: each part in goals this season, as signed bars from a centre line. */
export function PeloPanel({ p, goalie = false }: { p: Pelo; goalie?: boolean }) {
  const parts = goalie
    ? [["Goaltending", p.parts.gk]]
    : [["5v5", p.parts.ev], ["Power play", p.parts.pp], ["Penalty kill", p.parts.pk], ["Finishing", p.parts.fin]];
  const span = Math.max(1, ...parts.map(([, v]) => Math.abs(v as number)));
  return (
    <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xs" maw={760}>
      <RatingTile label="pELO" value={p.pelo} sd={p.se} span={15} format={(v) => sgn(v)} help={PELO_HELP}
        note={`≈ ${sgn(p.goals, 1)} goals above average this season${p.goalsSe != null ? ` (±${p.goalsSe.toFixed(1)} SE)` : ""}`} />
      <div className="panel tile">
        <Text size="xs" c="dimmed">Where it comes from, goals this season</Text>
        {parts.map(([label, v]) => {
          const x = v as number, w = (Math.abs(x) / span) * 50;
          return (
            <div className="ctx-row" key={label as string}>
              <Text size="xs">{label}</Text>
              <div className="ctx-track" aria-hidden>
                <div className="ctx-mid" />
                <div className="ctx-fill even" style={{ left: x >= 0 ? "50%" : `${50 - w}%`, width: `${w}%` }} />
              </div>
              <Text size="xs" ta="right" className="num">{sgn(x, 1)}</Text>
            </div>
          );
        })}
        <Text fz={11} c="dimmed" lh={1.25}>
          {goalie ? "Talent × expected goals faced." : "Rating × ice time for 5v5, PP and PK; (finishing − 1) × his ixG."} The parts
          aren't coloured: the tile's range covers them all.
        </Text>
      </div>
    </SimpleGrid>
  );
}
