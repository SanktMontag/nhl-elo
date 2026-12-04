// A post-game ELO change and its two parts, the result and the chances (xG). One game is never blue or red:
// ink is the result (and the total), grey is the chances. Gains go right of the centre line, losses left.
const signed = (v: number) => (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toFixed(1);

/** Changes this big fill half the bar. The largest single parts this season are under 3 points; a bigger one stops at the end. */
const SPAN = 3;

export type Part = "result" | "chances" | "total";

/** True when the model split this change (games rated without xG have no parts). */
export const hasParts = (result: unknown, xg: unknown) => typeof result === "number" && typeof xg === "number";

export function EloBar({ v, part, thin }: { v: number; part: Part; thin?: boolean }) {
  const width = Math.min(Math.abs(v) / SPAN, 1) * 50;
  return (
    <div className={`ebar${thin ? " thin" : ""}`} aria-hidden>
      {width > 0 && <div className={`ebar-fill ${part}`} style={{ left: `${v >= 0 ? 50 : 50 - width}%`, width: `${width}%` }} />}
      <div className="ebar-mid" />
    </div>
  );
}

export function EloKey() {
  return (
    <div className="ekey">
      <span><i className="ebar-fill result" /> Result</span>
      <span><i className="ebar-fill chances" /> Chances (xG)</span>
    </div>
  );
}

function Row({ label, sub, v, part }: { label: string; sub?: string; v: number; part: Part }) {
  return (
    <div className={`erow${part === "total" ? " total" : ""}`}>
      <div className="erow-label"><div>{label}</div>{sub && <div className="erow-sub">{sub}</div>}</div>
      <EloBar v={v} part={part} />
      <div className="erow-value num">{signed(v)}</div>
    </div>
  );
}

/** The game page's card, from one team's side (the other team's figures are the exact reverse). */
export function EloCard({ team, after, chance, total, result, xg, resultSub, chancesSub }: {
  team: string; after: number; chance: number; total: number; result: number | null; xg: number | null;
  resultSub: string; chancesSub: string;
}) {
  const split = hasParts(result, xg);
  return (
    <div className="panel ecard">
      <div className="ecard-head"><b>{team}</b> <span>now {after} · {Math.round(chance)}% to win beforehand</span></div>
      {split && <Row label="Result" sub={resultSub} v={result!} part="result" />}
      {split && <Row label="Chances" sub={chancesSub} v={xg!} part="chances" />}
      <Row label="ELO change" sub={split ? undefined : resultSub} v={total} part="total" />
    </div>
  );
}
