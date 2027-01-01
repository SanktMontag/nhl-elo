import { SimpleGrid, Text } from "@mantine/core";
import { metricsOf, shapes, type Shape } from "../lib/leagueShape";
import { avgOf, formatValue, metric, ordinal, verdictOf, type Metric, type Percentiles, type Skater } from "../lib/skaters";
import { StatShape } from "./LeagueShape";

/** The groups of bars on a skater's card, in reading order. Keys are metrics in lib/skaters.ts. */
export const BAR_GROUPS: { title: string; keys: string[]; currentOnly?: boolean }[] = [
  { title: "pELO, Impact and finishing", keys: ["pelo", "ev_net", "ev_off", "ev_def", "pp", "pk", "fin"], currentOnly: true },
  { title: "Shooting", keys: ["g", "ixg", "ixg_per60", "g_minus_ixg", "isog"] },
  { title: "On-ice 5v5", keys: ["xgf60", "xga60", "xgf_pct", "rel_xgf", "gf_ga"] },
];

/**
 * One stat: its name and percentile, his place on the league's spread of it, and the value underneath. Colour follows the
 * site's rule (blue / red only when the value is clearly better / worse than average, grey otherwise); a percentile alone
 * never makes it blue or red.
 */
function Bar({ m, r, pct, groupWord, shape }: { m: Metric; r: Skater; pct: Percentiles; groupWord: string; shape: Shape | undefined }) {
  const k = m.key, rec = pct.get(r.player_id), p = rec?.[k], lo = rec?.[`${k}_lo`], hi = rec?.[`${k}_hi`];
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
      {shape ? <StatShape s={shape} v={tooFew ? null : m.get(r) ?? null} margin={tooFew ? null : m.margin?.(r) ?? null} avg={m.margin ? avgOf(m, r) : null} cls={cls} /> : (
        <div className="pbar-track" aria-hidden>
          <div className="pbar-mid" />
          {!tooFew && p != null && <div className={`pbar-fill ${cls}`} style={{ width: `${Math.max(p, 1.5)}%` }} />}
        </div>
      )}
      <Text fz={11} c="dimmed" lh={1.2} className="num">
        {tooFew ? "too few minutes to rate" : <><span className={vd === "none" ? "" : vd}>{value}</span>{range ? ` · range ${range}` : vd === "even" && (m.margin && !Number.isFinite(m.margin(r)) ? " · too few games for a range" : " · within margin")}</>}
      </Text>
    </div>
  );
}

export function PercentileBars({ r, pct, groupWord, isCurrent, only, pool, of = metric, bars = BAR_GROUPS }: {
  r: Skater; pct: Percentiles; groupWord: string; isCurrent: boolean; only?: string;
  /** everyone he's ranked among: draws the league's spread behind each number */ pool: Skater[];
  /** the league's own groups of bars, if not the NHL's */ bars?: typeof BAR_GROUPS;
  /** the league's own stat definitions, if not the NHL's */ of?: (key: string) => Metric | undefined;
}) {
  const groups = bars.filter((g) => (only ? g.title === only : isCurrent || !g.currentOnly));
  const drawn = shapes(metricsOf(groups.flatMap((g) => g.keys), of), pool, [r]);
  return (
    <>
      {groups.map((g) => (
        <div key={g.title}>
          {!only && <Text size="sm" fw={600} ff="heading" mb={4}>{g.title}</Text>}
          <SimpleGrid cols={{ base: 2, sm: 3, lg: 5 }} spacing="md" verticalSpacing={12}>
            {metricsOf(g.keys, of).map((m) => <Bar key={m.key} m={m} r={r} pct={pct} groupWord={groupWord} shape={drawn.get(m.key)} />)}
          </SimpleGrid>
        </div>
      ))}
    </>
  );
}
