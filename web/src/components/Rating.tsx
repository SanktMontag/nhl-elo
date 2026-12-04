import { Popover, Text, UnstyledButton } from "@mantine/core";
import { IconInfoCircle } from "@tabler/icons-react";
import { z } from "../format";

/** How a rating compares with average, given its 90% range. */
export function verdict(lo: number, hi: number, avg: number, better: "higher" | "lower" = "higher"): { text: string; cls: string } {
  const above = lo > avg, below = hi < avg;
  if (!above && !below) return { text: "Can't tell from average yet", cls: "even" };
  const good = better === "higher" ? above : below;
  return { text: good ? "Better than average" : "Worse than average", cls: good ? "good" : "bad" };
}

/**
 * The site's player bar: a grey band for the margin around average, a bar from average to the estimate and a line at
 * average. A bar past the band is clearly better or worse, and only then is it coloured. Same picture as .rbar.
 */
function RangeBar({ v, lo, hi, avg, span, cls }: { v: number; lo: number; hi: number; avg: number; span: number; cls: string }) {
  const half = (hi - lo) / 2;
  const at = (t: number) => `${((Math.max(avg - span, Math.min(avg + span, t)) - (avg - span)) / (2 * span)) * 100}%`;
  const between = (a: number, b: number) => ({ left: at(a), width: `calc(${at(b)} - ${at(a)})` });
  return (
    <div className={`rbar tile-bar ${cls}`} role="img" aria-label={`range ${lo.toFixed(2)} to ${hi.toFixed(2)}, average ${avg}`}>
      <div className="rbar-band" style={between(avg - half, avg + half)} />
      <div className="rbar-fill" style={between(Math.min(v, avg), Math.max(v, avg))} />
      <div className="rbar-mid" style={{ left: "50%" }} />
    </div>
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
  const lo = has && sd != null ? value - z() * sd : null;
  const hi = has && sd != null ? value + z() * sd : null;
  const vd = tooFew ? { text: "Too few minutes to rate", cls: "even" }
    : lo != null && hi != null ? verdict(lo, hi, avg)
    : { text: has ? "Last season's estimate" : "No rating", cls: "even" };
  return (
    <div className="panel tile">
      <div className="tile-head">
        <Text size="xs" c="dimmed">{label}</Text>
        <Popover width={260} position="bottom-end" withArrow shadow="sm">
          <Popover.Target>
            <UnstyledButton aria-label={`What ${label} means`} className="help"><IconInfoCircle size={14} /></UnstyledButton>
          </Popover.Target>
          <Popover.Dropdown><Text size="sm">{help}</Text></Popover.Dropdown>
        </Popover>
      </div>
      <Text className={`num ${vd.cls}`} fw={600} ff="heading" fz={22} lh={1.15}>{has ? show(value) : "–"}</Text>
      <Text fz={11} className={vd.cls} fw={500} lh={1.25}>{vd.text}</Text>
      {lo != null && hi != null && has && !tooFew && (
        <>
          <RangeBar v={value} lo={lo} hi={hi} avg={avg} span={Math.max(span, Math.abs(lo - avg), Math.abs(hi - avg))} cls={vd.cls} />
          <Text fz={11} c="dimmed" className="num">{show(lo)} to {show(hi)}</Text>
        </>
      )}
      {note && <Text fz={11} c="dimmed" lh={1.25}>{note}</Text>}
    </div>
  );
}
