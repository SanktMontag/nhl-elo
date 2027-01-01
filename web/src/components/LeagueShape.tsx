// The league's spread behind a player's number: where he sits among everyone, not just his rank.
import { useId, type ReactNode } from "react";
import type { Shape } from "../lib/leagueShape";
import { getLevel } from "../lib/confidence";

const area = (pts: [number, number][]) => `M${pts[0][0].toFixed(2)},100 ${pts.map(([x, y]) => `L${x.toFixed(2)},${(100 - y * 96).toFixed(2)}`).join(" ")} L${pts[pts.length - 1][0].toFixed(2)},100Z`;

/** The shape itself: pale = everyone, darker = the middle half, and for one player his range tinted into it. */
export function ShapeArea({ s, range, cls }: { s: Shape; range?: [number, number] | null; cls?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg className="ls-area" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
      <path d={area(s.pts)} className="ls-all" />
      <path d={area(s.mid)} className="ls-mid" />
      {range && <><defs><clipPath id={id}><path d={area(s.pts)} /></clipPath></defs>
        <rect className={`ls-range ${cls ?? ""}`} x={range[0]} y={0} width={Math.max(range[1] - range[0], 0.5)} height={100} clipPath={`url(#${id})`} /></>}
    </svg>
  );
}

/** One player on the shape: his range tinted in, a line up from the base and a dot where he sits. Blue or red only when clear of average. */
export function StatShape({ s, v, margin, avg, cls }: { s: Shape; v: number | null; margin: number | null; avg: number | null; cls: string }) {
  const ends = v != null && margin != null && Number.isFinite(margin) ? [s.at(v - margin), s.at(v + margin)].sort((a, b) => a - b) as [number, number] : null;
  const top = v == null ? 0 : (1 - s.height(v) * 0.96) * 100;
  return (
    <div className="ls-plot" aria-hidden>
      <ShapeArea s={s} range={ends} cls={cls} />
      {avg != null && <span className="ls-avg" style={{ left: `${s.at(avg)}%` }} />}
      {ends && <span className={`ls-base ${cls}`} style={{ left: `${ends[0]}%`, width: `${Math.max(ends[1] - ends[0], 0.5)}%` }} />}
      {v != null && <><span className={`ls-stem ${cls}`} style={{ left: `${s.at(v)}%`, top: `${top}%` }} /><span className={`ls-dot ${cls}`} style={{ left: `${s.at(v)}%`, top: `${top}%` }} /></>}
    </div>
  );
}

/** Key entries for a page of StatShapes. */
export const shapeKey = (who: string, range = true): [ReactNode, string][] => [
  [<span className="ls-key"><i className="all" /></span>, `${who}; darker = the middle half`],
  ...(range ? [[<span className="ls-key"><i className="range" /></span>, `${getLevel()}% range`] as [ReactNode, string]] : []),
  [<span className="ls-key"><i className="avg" /></span>, "average; better is always to the right"],
];
