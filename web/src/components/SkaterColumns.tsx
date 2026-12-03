// The skater table's views and columns, shared by the Skaters page and the team pages so they can't drift apart.
import { Anchor } from "@mantine/core";
import type { DataTableColumn } from "mantine-datatable";
import { Link } from "react-router";
import { posLabel } from "../lib/position";
import { formatValue, metric, metricsFor, ordinal, verdictOf, type Metric, type Percentiles, type Skater, type View } from "../lib/skaters";
import { RookieTag } from "./RookieTag";

/** A view's metrics: every view starts the same way (scoring, ice time, then pELO for the current season). */
export function viewMetrics(view: View, isCurrent: boolean): Metric[] {
  const lead = ["g", "a", "pts", "toi_gp", ...(isCurrent ? ["pelo"] : [])];
  return [...lead.map((k) => metric(k)!), ...metricsFor(view, isCurrent).filter((m) => !lead.includes(m.key))];
}

/** The direction a column sorts in first: best first for metrics, A–Z for names, most games first for GP. */
export const natural = (key: string): "asc" | "desc" => {
  const m = metric(key);
  if (m) return m.better === "lower" ? "asc" : "desc";
  return key === "gp" ? "desc" : "asc";
};

/** One metric value: coloured by the confidence rule (90% by default), with its percentile beside it when asked for. */
export function Cell({ m, r, pct, showPct }: { m: Metric; r: Skater; pct: Percentiles; showPct: boolean }) {
  if (m.tooFew?.(r)) return <span className="even" title="Too few minutes this season to rate" style={{ fontSize: 11, whiteSpace: "nowrap" }}>too few min</span>;
  const v = m.get(r);
  const vd = verdictOf(m, r);
  const carried = m.currentOnly && r.rating?.ev_source === "prior" && m.key.startsWith("ev_");
  const title = carried ? "Last season's estimate: no 5v5 minutes rated this season yet"
    : vd === "even" ? "Within the margin of uncertainty: can't be told apart from average yet" : undefined;
  const p = pct.get(r.player_id)?.[m.key];
  return (
    <span className="num">
      <span className={vd === "none" ? "" : vd} title={title}>{formatValue(m, v)}</span>
      {showPct && m.better && <span className="pctl" aria-label={p != null ? `${ordinal(p)} percentile` : "no percentile"}>{p ?? "–"}</span>}
    </span>
  );
}

/** Player, age, (team), pos, GP, then the view's metrics. */
export function skaterColumns({ metrics, pct, showPct = false, rookies, withTeam = true }: {
  metrics: Metric[]; pct: Percentiles; showPct?: boolean; rookies?: Set<number>; withTeam?: boolean;
}): DataTableColumn<Skater>[] {
  return [
    { accessor: "name", title: "Player", sortable: true, width: 140,
      render: (r) => <><Anchor component={Link} to={`/player/${r.player_id}`} size="sm" fw={500}>{r.name}</Anchor>{rookies?.has(r.player_id) && <RookieTag />}</> },
    { accessor: "age", title: "Age", sortable: true, textAlign: "right" },
    ...(withTeam ? [{ accessor: "team", title: "Team", sortable: true,
      render: (r: Skater) => <Anchor component={Link} to={`/teams/${r.team}`} size="sm" title={r.teams}>{r.teams}</Anchor> }] : []),
    { accessor: "pos", title: "Pos", sortable: true, render: (r) => posLabel(r.pos) },
    { accessor: "gp", title: "GP", sortable: true, textAlign: "right" },
    ...metrics.map((m): DataTableColumn<Skater> => ({
      accessor: m.key, title: m.label, sortable: true, textAlign: "right",
      render: (r) => <Cell m={m} r={r} pct={pct} showPct={showPct} />,
    })),
  ];
}
