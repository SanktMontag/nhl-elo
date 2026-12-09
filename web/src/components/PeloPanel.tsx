import { SimpleGrid, Text } from "@mantine/core";
import type { ReactNode } from "react";
import { RatingTile } from "./Rating";
import { ELO_PER_GOAL, PELO_HELP, type Pelo } from "../lib/pelo";

const sgn = (v: number, d = 0) => {
  const s = Math.abs(v).toFixed(d);
  return Number(s) === 0 ? s : `${v > 0 ? "+" : "−"}${s}`;
};

/** pELO tile plus where it comes from: each part in goals this season, as signed bars from a centre line. */
export function PeloPanel({ p, goalie = false, lead }: { p: Pelo; goalie?: boolean; lead?: ReactNode }) {
  const parts = goalie
    ? [["Goaltending", p.parts.gk]]
    : [["5v5", p.parts.ev], ["Power play", p.parts.pp], ["Penalty kill", p.parts.pk], ["Finishing", p.parts.fin]];
  const span = Math.max(1, ...parts.map(([, v]) => Math.abs(v as number)));
  return (
    <SimpleGrid cols={{ base: 1, sm: lead ? 3 : 2 }} spacing="xs" maw={lead ? 1140 : 760}>
      {lead}
      <RatingTile label="pELO" value={p.pelo} sd={p.se} span={15} format={(v) => sgn(v)} help={PELO_HELP}
        note={`≈ ${sgn(p.goals, 1)} goals above average this season${p.goalsSe != null ? ` (±${p.goalsSe.toFixed(1)} SE)` : ""}`} />
      <div className="panel tile">
        <Text size="xs" c="dimmed">How pELO is built: goals this season</Text>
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
        <div style={{ borderTop: "1px solid var(--mantine-color-default-border)", marginTop: 6, paddingTop: 6, marginBottom: 6 }}>
          {[
            ["Total goals above average", sgn(p.goals, 1), false],
            [`÷ ${Number.isInteger(Math.round(p.games * 10) / 10) ? Math.round(p.games) : (Math.round(p.games * 10) / 10).toFixed(1)} games`, `${sgn(p.pelo / ELO_PER_GOAL, 2)} a game`, false],
            [`× ${ELO_PER_GOAL.toFixed(0)} ELO per goal`, `${sgn(p.pelo)} pELO`, true],
          ].map(([l, v, b]) => (
            <div key={l as string} style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
              <Text size="sm" fw={b ? 700 : 400}>{l}</Text><Text size="sm" fw={b ? 700 : 400} className="num">{v}</Text>
            </div>))}
        </div>
        <Text fz={11} c="dimmed" lh={1.25}>
          {goalie
            ? "His talent (every season since 2021-22) × the expected goals he has faced this season. It follows his talent, not this season's GSAx."
            : "Impact × ice time for 5v5, PP and PK; (finishing − 1) × his ixG. The parts aren't coloured: the tile's range covers them all."}
        </Text>
      </div>
    </SimpleGrid>
  );
}
