import { Anchor, Text } from "@mantine/core";
import { Link } from "react-router";
import { TeamChip } from "./TeamStripe";
import type { RecordVsPlay } from "../lib/overview";

const AXIS: [number, number] = [0.38, 0.62];
const at = (v: number) => `${Math.min(100, Math.max(0, ((v - AXIS[0]) / (AXIS[1] - AXIS[0])) * 100))}%`;

/**
 * The 5v5 xG share as a bar from 50% to the share, over a grey band for the margin around even.
 * A bar past the band is clearly better or worse, and only then is it coloured.
 */
export function RangeBar({ r }: { r: RecordVsPlay }) {
  const s = r.xg.share;
  if (s == null) return null;
  const half = r.lo != null ? (r.hi! - r.lo) / 2 : null;
  return (
    <div className={`rbar ${r.verdict}`} role="img"
      aria-label={`5v5 xG share ${(s * 100).toFixed(1)}%${half == null ? "" : r.verdict === "even" ? `, inside the ${(half * 100).toFixed(1)}-point margin around 50%`
        : `, ${r.verdict === "good" ? "above" : "below"} 50% by more than the ${(half * 100).toFixed(1)}-point margin`}`}>
      {half != null && <div className="rbar-band" style={{ left: at(0.5 - half), width: `calc(${at(0.5 + half)} - ${at(0.5 - half)})` }} />}
      <div className="rbar-fill" style={{ left: at(Math.min(s, 0.5)), width: `calc(${at(Math.max(s, 0.5))} - ${at(Math.min(s, 0.5))})` }} />
      <div className="rbar-mid" style={{ left: "50%" }} />
    </div>
  );
}

const GROUPS = [
  { v: "good", label: "Clearly better" },
  { v: "even", label: "Grey area: can't tell yet" },
  { v: "bad", label: "Clearly worse" },
] as const;

/** Every team in three groups, best 5v5 play first: the site version of the weekly "Real or grey?" card. */
export function AllTeams({ rows, only }: { rows: RecordVsPlay[]; only?: "even" }) {
  const sorted = [...rows].filter((r) => r.xg.share != null && (!only || r.verdict === only)).sort((a, b) => b.xg.share! - a.xg.share!);
  const flagged = new Set(sorted.filter((r) => r.verdict !== "even" && r.recordAbove !== (r.xg.share! > 0.5)).map((r) => r.code));
  const groups = GROUPS.map((g) => ({ ...g, rows: sorted.filter((r) => r.verdict === g.v) })).filter((g) => g.rows.length);
  const row = (r: RecordVsPlay) => (
    <div key={r.code} className="rog-all-row">
      <Anchor component={Link} to={`/teams/${r.code}`} size="sm" fw={600} ff="heading" style={{ whiteSpace: "nowrap" }}>
        <TeamChip code={r.code} />
      </Anchor>
      <RangeBar r={r} />
      <Text span size="sm" fw={600} className={`num ${r.verdict}`} ta="right">{((r.xg.share ?? 0) * 100).toFixed(1)}%</Text>
      <Text span size="xs" c="dimmed" className="num" ta="right">{r.record}{flagged.has(r.code) ? " *" : ""}</Text>
    </div>
  );
  return (
    <div className="panel rog-all">
      <div className="rog-all-row rog-all-head" aria-hidden>
        <span />
        <div className="rog-all-axis">
          {[0.4, 0.5, 0.6].map((v) => <span key={v} style={{ left: at(v) }} className={v === 0.5 ? "mid" : ""}>{v * 100}%</span>)}
        </div>
        <span className="num">xG share</span>
        <span className="num">Record</span>
      </div>
      {only ? sorted.map(row) : groups.map((g) => (
        <section key={g.v}>
          <h3 className={`rog-group ${g.v}`}>{g.label} · {g.rows.length}</h3>
          {g.rows.map(row)}
        </section>
      ))}
      {!only && <Text size="xs" c="dimmed" mt={6}>
        {flagged.size
          ? <>* Record and 5v5 play point opposite ways: {[...flagged].join(", ")}.</>
          : "No team's record clearly disagrees with its 5v5 play right now."}
      </Text>}
    </div>
  );
}

