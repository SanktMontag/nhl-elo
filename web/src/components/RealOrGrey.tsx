import { Anchor, Text } from "@mantine/core";
import { Link } from "react-router";
import { TeamStripe } from "./TeamStripe";
import type { RecordVsPlay } from "../lib/overview";

const AXIS: [number, number] = [0.38, 0.62];
const at = (v: number) => `${Math.min(100, Math.max(0, ((v - AXIS[0]) / (AXIS[1] - AXIS[0])) * 100))}%`;

/** The 5v5 xG share as a dot, its range as a band, 50% as the centre line. Coloured only when the band clears 50%. */
export function RangeBar({ r }: { r: RecordVsPlay }) {
  const s = r.xg.share;
  if (s == null) return null;
  return (
    <div className={`rbar ${r.verdict}`} role="img"
      aria-label={`5v5 xG share ${(s * 100).toFixed(1)}%${r.lo != null ? `, range ${(r.lo * 100).toFixed(1)} to ${(r.hi! * 100).toFixed(1)}%` : ""}`}>
      <div className="rbar-axis" />
      <div className="rbar-mid" style={{ left: "50%" }} />
      {r.lo != null && <div className="rbar-band" style={{ left: at(r.lo), width: `calc(${at(r.hi!)} - ${at(r.lo)})` }} />}
      <div className="rbar-dot" style={{ left: at(s) }} />
    </div>
  );
}

/** Every team, best 5v5 play first: the site version of the weekly "Real or grey?" card. */
export function AllTeams({ rows, only }: { rows: RecordVsPlay[]; only?: "even" }) {
  const sorted = [...rows].filter((r) => r.xg.share != null && (!only || r.verdict === only)).sort((a, b) => b.xg.share! - a.xg.share!);
  const flagged = new Set(sorted.filter((r) => r.verdict !== "even" && r.recordAbove !== (r.xg.share! > 0.5)).map((r) => r.code));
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
      {sorted.map((r) => (
        <div key={r.code} className="rog-all-row">
          <Anchor component={Link} to={`/teams/${r.code}`} size="sm" fw={600} ff="heading" style={{ whiteSpace: "nowrap" }}>
            <TeamStripe code={r.code} h={14} />{r.code}
          </Anchor>
          <RangeBar r={r} />
          <Text span size="sm" fw={600} className={`num ${r.verdict}`} ta="right">{((r.xg.share ?? 0) * 100).toFixed(1)}%</Text>
          <Text span size="xs" c="dimmed" className="num" ta="right">{r.record}{flagged.has(r.code) ? " *" : ""}</Text>
        </div>
      ))}
      {!only && <Text size="xs" c="dimmed" mt={6}>
        {flagged.size
          ? <>* Record and 5v5 play point opposite ways: {[...flagged].join(", ")}.</>
          : "No team's record clearly disagrees with its 5v5 play right now."}
      </Text>}
    </div>
  );
}

