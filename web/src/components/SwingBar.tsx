/**
 * The site's bar for ELO won or lost under a coach: grey band = the usual swing over that many games, a bar from 0 to the value,
 * a line at 0. Always ink, never blue or red (lib/coaches.ts says why).
 */
export function SwingBar({ v, lo, hi, span, label }: { v: number; lo: number; hi: number; span: number; label: string }) {
  const at = (x: number) => ((Math.max(-span, Math.min(span, x)) + span) / (2 * span)) * 100;
  const between = (a: number, b: number) => ({ left: `${at(a)}%`, width: `${at(b) - at(a)}%` });
  return (
    <div className="rbar swing-bar" role="img" aria-label={label}>
      <div className="rbar-band" style={between(lo, hi)} />
      <div className="rbar-fill" style={between(Math.min(v, 0), Math.max(v, 0))} />
      <div className="rbar-mid" style={{ left: "50%" }} />
    </div>
  );
}
