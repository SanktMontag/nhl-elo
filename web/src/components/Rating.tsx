import { Popover, Text, UnstyledButton } from "@mantine/core";
import { IconInfoCircle } from "@tabler/icons-react";
import { Z90 } from "../format";

/** How a rating compares with average, given its 90% range. */
export function verdict(lo: number, hi: number, avg: number, better: "higher" | "lower" = "higher"): { text: string; cls: string } {
  const above = lo > avg, below = hi < avg;
  if (!above && !below) return { text: "Can't tell from average yet", cls: "even" };
  const good = better === "higher" ? above : below;
  return { text: good ? "Better than average" : "Worse than average", cls: good ? "good" : "bad" };
}

/** A horizontal 90% range with the estimate as a tick and average as a vertical line. */
function RangeBar({ v, lo, hi, avg, span, cls }: { v: number; lo: number; hi: number; avg: number; span: number; cls: string }) {
  const W = 160, pad = 4;
  const x = (t: number) => pad + ((Math.max(avg - span, Math.min(avg + span, t)) - (avg - span)) / (2 * span)) * (W - 2 * pad);
  return (
    <svg width="100%" viewBox={`0 0 ${W} 14`} role="img" aria-label={`range ${lo.toFixed(2)} to ${hi.toFixed(2)}`} style={{ maxWidth: W, display: "block" }}>
      <line x1={pad} x2={W - pad} y1={7} y2={7} stroke="var(--mantine-color-default-border)" strokeWidth={2} />
      <line x1={x(avg)} x2={x(avg)} y1={1} y2={13} stroke="var(--mantine-color-dimmed)" strokeWidth={1} />
      <line x1={x(lo)} x2={x(hi)} y1={7} y2={7} className={cls} stroke="currentColor" strokeWidth={4} strokeLinecap="round" opacity={0.45} />
      <circle cx={x(v)} cy={7} r={4} className={cls} fill="currentColor" />
    </svg>
  );
}

export interface RatingTileProps {
  label: string;
  help: string;            // one or two sentences: what the number means
  value: number | null;
  sd: number | null;       // standard error; null = no estimate of uncertainty (e.g. carried over from last season)
  avg?: number;            // the average player's value (0 for ratings, 1 for multipliers)
  span: number;            // half-width of the bar around average
  digits?: number;
  format?: (v: number) => string;
  note?: string;           // minutes / sample behind it
  tooFew?: boolean;        // too few minutes this season for the number to mean much
}

const signed = (v: number, d: number) => (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toFixed(d);

export function RatingTile({ label, help, value, sd, avg = 0, span, digits = 2, format, note, tooFew = false }: RatingTileProps) {
  const show = format ?? ((v: number) => signed(v, digits));
  const has = value != null && !Number.isNaN(value);
  const lo = has && sd != null ? value - Z90 * sd : null;
  const hi = has && sd != null ? value + Z90 * sd : null;
  const vd = tooFew ? { text: "Too few minutes this season to rate", cls: "even" }
    : lo != null && hi != null ? verdict(lo, hi, avg)
    : { text: has ? "Last season's estimate (no minutes yet this season)" : "No rating", cls: "even" };
  return (
    <div className="panel tile">
      <div className="tile-head">
        <Text size="sm" fw={600} ff="heading">{label}</Text>
        <Popover width={260} position="bottom-end" withArrow shadow="sm">
          <Popover.Target>
            <UnstyledButton aria-label={`What ${label} means`} className="help"><IconInfoCircle size={16} /></UnstyledButton>
          </Popover.Target>
          <Popover.Dropdown><Text size="sm">{help}</Text></Popover.Dropdown>
        </Popover>
      </div>
      <Text className={`num ${vd.cls}`} fw={600} ff="heading" fz={26} lh={1.1}>{has ? show(value) : "–"}</Text>
      <Text size="xs" className={vd.cls} fw={500}>{vd.text}</Text>
      {lo != null && hi != null && has && !tooFew && (
        <>
          <RangeBar v={value} lo={lo} hi={hi} avg={avg} span={Math.max(span, Math.abs(lo - avg), Math.abs(hi - avg))} cls={vd.cls} />
          <Text size="xs" c="dimmed">90% range {show(lo)} to {show(hi)}</Text>
        </>
      )}
      {note && <Text size="xs" c="dimmed">{note}</Text>}
    </div>
  );
}
