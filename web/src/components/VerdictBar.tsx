import { Group } from "@mantine/core";
import type { ReactNode } from "react";

/**
 * The site's player bar at table size: grey band = the margin around average, a bar from average to the value and a line
 * at average (worse left, better right), with the number beside it. Colour comes from the verdict, never from the bar.
 */
export function VerdictBar({ v, margin, span, cls, text, label }: {
  v: number | null; margin: number | null; span: number; cls: string; text: ReactNode; label: string;
}) {
  const at = (t: number) => ((Math.max(-span, Math.min(span, t)) + span) / (2 * span)) * 100;
  const between = (a: number, b: number) => ({ left: `${at(a)}%`, width: `${at(b) - at(a)}%` });
  return (
    <Group gap={8} wrap="nowrap" justify="flex-end">
      {v != null && (
        <div className={`rbar table-bar ${cls}`} role="img" aria-label={label}>
          {margin != null && Number.isFinite(margin) && <div className="rbar-band" style={between(-margin, margin)} />}
          <div className="rbar-fill" style={between(Math.min(v, 0), Math.max(v, 0))} />
          <div className="rbar-mid" style={{ left: "50%" }} />
        </div>
      )}
      <span className="table-bar-value">{text}</span>
    </Group>
  );
}

/** Half-width, in ELO points per game, of the pELO bar in tables (a longer bar stops at the end; the number carries on). */
export const PELO_SPAN = 45;

/** Projected points: the band 8 in 10 simulations ended in and a line at the average, on one scale for every team. */
export function PointsRange({ lo, hi, mean, min, max }: { lo: number; hi: number; mean: number; min: number; max: number }) {
  const at = (v: number) => (max > min ? ((v - min) / (max - min)) * 100 : 50);
  return (
    <div className="pts-range" role="img" aria-label={`${lo} to ${hi} points, average ${Math.round(mean)}`}>
      <div className="pts-band" style={{ left: `${at(lo)}%`, width: `${at(hi) - at(lo)}%` }} />
      <div className="pts-mid" style={{ left: `${at(mean)}%` }} />
    </div>
  );
}
