import { SimpleGrid, Text } from "@mantine/core";
import { formatValue, metric, ordinal, settledRank, verdictOf, type Percentiles, type Skater } from "../lib/skaters";

/** The groups of bars on a skater's card, in reading order. Keys are metrics in lib/skaters.ts. */
export const BAR_GROUPS: { title: string; keys: string[]; currentOnly?: boolean }[] = [
  { title: "pELO, Impact and finishing", keys: ["pelo", "ev_net", "ev_off", "ev_def", "pp", "pk", "fin"], currentOnly: true },
  { title: "Shooting", keys: ["g", "ixg", "ixg_per60", "g_minus_ixg", "isog"] },
  { title: "On-ice 5v5", keys: ["xgf60", "xga60", "xgf_pct", "rel_xgf", "gf_ga"] },
];

/**
 * One row of a meter list: the stat's name, a 0–100 bar of his percentile and the percentile itself, with the value
 * underneath. The bar's colour follows the site's rule (blue / red only when the value is clearly better / worse than
 * average, grey otherwise); a percentile alone never makes it blue or red.
 */
function Bar({ k, r, pct, groupWord }: { k: string; r: Skater; pct: Percentiles; groupWord: string }) {
  const m = metric(k)!;
  const rec = pct.get(r.player_id), p = rec?.[k], lo = rec?.[`${k}_lo`], hi = rec?.[`${k}_hi`];
  const tooFew = m.tooFew?.(r);
  const range = !tooFew && lo != null && hi != null ? `${ordinal(lo)}–${ordinal(hi)}` : null;
  const vd = verdictOf(m, r);
  const cls = vd === "good" || vd === "bad" ? vd : "even";
  const value = formatValue(m, m.get(r));
  const label = tooFew ? `${m.label}: too few minutes this season to rate`
    : p == null ? `${m.label}: no percentile`
    : `${m.label} ${value}: ${ordinal(p)} percentile among ${groupWord}${range ? `, range ${range}` : ""}`;
  return (
    <div className="pbar" title={label} aria-label={label} role="img">
      <div className="pbar-head">
        <Text fz={12} fw={500} lh={1.2} truncate>{m.label}</Text>
        <Text fz={12} fw={600} lh={1.2} className="num">{tooFew || p == null ? "–" : ordinal(p)}</Text>
      </div>
      <div className="pbar-track" aria-hidden>
        <div className="pbar-mid" />
        {range && settledRank(lo, hi) && <div className="pbar-range" style={{ left: `${lo}%`, width: `${Math.max(hi! - lo!, 1)}%` }} />}
        {!tooFew && p != null && <div className={`pbar-fill ${cls}`} style={{ width: `${Math.max(p, 1.5)}%` }} />}
      </div>
      <Text fz={11} c="dimmed" lh={1.2} className="num">
        {tooFew ? "too few minutes to rate" : <><span className={vd === "none" ? "" : vd}>{value}</span>{range ? ` · range ${range}` : vd === "even" && " · within margin"}</>}
      </Text>
    </div>
  );
}

export function PercentileBars({ r, pct, groupWord, isCurrent, only }: { r: Skater; pct: Percentiles; groupWord: string; isCurrent: boolean; only?: string }) {
  return (
    <>
      {BAR_GROUPS.filter((g) => only ? g.title === only : isCurrent || !g.currentOnly).map((g) => (
        <div key={g.title}>
          {!only && <Text size="sm" fw={600} ff="heading" mb={4}>{g.title}</Text>}
          <SimpleGrid cols={{ base: 2, sm: 3, lg: 6 }} spacing="xs" verticalSpacing={8}>
            {g.keys.map((k) => <Bar key={k} k={k} r={r} pct={pct} groupWord={groupWord} />)}
          </SimpleGrid>
        </div>
      ))}
    </>
  );
}
