import { SegmentedControl, Stack, Text } from "@mantine/core";
import { useElementSize } from "@mantine/hooks";
import { useState, type PointerEvent } from "react";
import { Link } from "react-router";
import { loadCsv, loadJson, useLoad } from "../data";
import type { Pwhl } from "../lib/pwhl";
import { niceDate } from "../format";
import { LoadError, Loading } from "./States";
import { Answer } from "./Answer";

const METRICS = [
  { value: "Playoffs", label: "Playoffs" }, { value: "Div Title", label: "Division" },
  { value: "Conf Final", label: "Conf. final" }, { value: "Stanley Cup", label: "Cup" },
] as const;
type Key = (typeof METRICS)[number]["value"];
type Row = { Abbrev: string; Date: string } & Record<Key, number>;

const odds = (p: number) => (p >= 0.995 ? ">99%" : p > 0 && p < 0.005 ? "<1%" : `${Math.round(p * 100)}%`);

/** One team's simulated chances after each day of this season. */
export function TeamOdds({ code, pwhl = false }: { code: string; pwhl?: boolean }) {
  const data = useLoad(pwhl ? "pwhl-odds-history" : "odds-history", () => (pwhl
    ? loadJson<Pwhl>("pwhl.json").then((d) => (d.odds_history ?? []).flatMap((h) => Object.entries(h.odds).map(([c, p]) => ({ Abbrev: c, Date: h.date, Playoffs: p }) as Row)))
    : loadCsv<Row>("elo_simulation_history.csv")));
  const even = pwhl ? 2 / 3 : 0.5;   // the dashed line: what a team with nothing known about it would get
  const runs = pwhl ? "20,000" : "10,000";
  const [key, setKey] = useState<Key>("Playoffs");
  const [hover, setHover] = useState<number | null>(null);
  const { ref, width } = useElementSize();
  if (data.error) return <LoadError message={data.error} />;
  if (!data.data) return <Loading />;
  const rows = data.data.filter((r) => r.Abbrev === code && r.Date !== "preseason").sort((a, b) => a.Date.localeCompare(b.Date));
  if (rows.length < 2) return <Text size="sm" c="dimmed">There isn't enough odds history yet.</Text>;

  const at = hover == null || hover >= rows.length ? rows.length - 1 : hover;
  // playoffs on the full scale; the long shots get a shorter one so their movement shows
  const top = key === "Playoffs" ? 1 : Math.min(1, Math.max(0.2, Math.ceil(Math.max(...rows.map((r) => r[key])) * 10) / 10));
  const W = Math.max(width, 280), H = 200, padL = 40, padR = 46, padT = 18, padB = 24;
  const X = (i: number) => padL + (i / (rows.length - 1)) * (W - padL - padR);
  const Y = (v: number) => padT + (1 - v / top) * (H - padT - padB);
  const pick = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - box.left) / box.width) * W;
    setHover(Math.max(0, Math.min(rows.length - 1, Math.round(((x - padL) / (W - padL - padR)) * (rows.length - 1)))));
  };
  const label = METRICS.find((m) => m.value === key)!.label;

  const now = rows[rows.length - 1], last = new Date(`${now.Date}T12:00:00Z`).getTime();
  const month = rows.reduce((b, r) => (Math.abs(new Date(`${r.Date}T12:00:00Z`).getTime() - (last - 30 * 86400e3)) < Math.abs(new Date(`${b.Date}T12:00:00Z`).getTime() - (last - 30 * 86400e3)) ? r : b), rows[0]);
  const hi = rows.reduce((a, r) => (r.Playoffs > a.Playoffs ? r : a)), lo = rows.reduce((a, r) => (r.Playoffs < a.Playoffs ? r : a));
  const move = Math.round(now.Playoffs * 100) - Math.round(month.Playoffs * 100);
  return (
    <Stack gap={6}>
      <Answer small title={`${odds(now.Playoffs)} to make the playoffs${move === 0 ? ", the same as" : move > 0 ? `, up from` : `, down from`} ${move === 0 ? "" : odds(month.Playoffs)} on ${niceDate(month.Date, false)}.`}
        sub={`High ${odds(hi.Playoffs)} on ${niceDate(hi.Date, false)}, low ${odds(lo.Playoffs)} on ${niceDate(lo.Date, false)}. From ${runs} simulated seasons, rerun every night.${pwhl ? " Two teams in three make it, so 67% is no information." : ""}`} />
      {!pwhl && <SegmentedControl size="xs" value={key} onChange={(v) => setKey(v as Key)} data={[...METRICS]} />}
      {hover != null && <Text size="sm"><b className="num">{odds(rows[at][key])}</b> {key === "Playoffs" ? "playoff" : label.toLowerCase()} chance, {niceDate(rows[at].Date)}</Text>}
      <div ref={ref} className="panel" style={{ padding: 4 }}>
        <svg width="100%" viewBox={`0 0 ${W} ${H}`} role="img" onPointerMove={pick} onPointerDown={pick}
          onPointerLeave={(e) => { if (e.pointerType === "mouse") setHover(null); }}
          aria-label={`${label} chance over time: ${odds(rows[0][key])} on ${niceDate(rows[0].Date)}, ${odds(rows[rows.length - 1][key])} on ${niceDate(rows[rows.length - 1].Date)}`}
          style={{ display: "block", touchAction: "pan-y" }}>
          {[0, 0.5, 1].map((f) => (
            <g key={f}>
              <line x1={padL} x2={W - padR} y1={Y(f * top)} y2={Y(f * top)} stroke="var(--mantine-color-default-border)" />
              <text x={padL - 6} y={Y(f * top) + 4} textAnchor="end" fontSize={11} fill="var(--mantine-color-dimmed)">{Math.round(f * top * 100)}%</text>
            </g>
          ))}
          <path d={rows.map((r, i) => `${i ? "L" : "M"}${X(i).toFixed(1)},${Y(r[key]).toFixed(1)}`).join("")} fill="none"
            stroke="var(--mantine-color-text)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          {key === "Playoffs" && <line x1={padL} x2={W - padR} y1={Y(even)} y2={Y(even)} stroke="var(--mantine-color-dimmed)" strokeDasharray="4 3" />}
          {(() => {
            const iHi = rows.reduce((b, r, i) => (r[key] > rows[b][key] ? i : b), 0);
            return iHi !== rows.length - 1 && (
              <g pointerEvents="none">
                <circle cx={X(iHi)} cy={Y(rows[iHi][key])} r={3.5} fill="var(--mantine-color-body)" stroke="var(--mantine-color-text)" strokeWidth={1.5} />
                <text x={X(iHi)} y={Y(rows[iHi][key]) - 8} textAnchor="middle" fontSize={11} fontWeight={600} fill="var(--mantine-color-text)">High {odds(rows[iHi][key])}</text>
              </g>
            );
          })()}
          {hover != null && <line x1={X(at)} x2={X(at)} y1={padT} y2={H - padB} stroke="var(--mantine-color-dimmed)" />}
          <circle cx={X(at)} cy={Y(rows[at][key])} r={4.5} fill="var(--mantine-color-text)" stroke="var(--mantine-color-body)" strokeWidth={2} />
          <text x={X(rows.length - 1) + 8} y={Y(rows[rows.length - 1][key]) + 5} fontSize={15} fontWeight={700} fontFamily="var(--mantine-font-family-headings)" fill="var(--mantine-color-text)">{odds(rows[rows.length - 1][key])}</text>
          <text x={padL} y={H - 6} fontSize={11} fill="var(--mantine-color-dimmed)">{niceDate(rows[0].Date, false)}</text>
          <text x={W - padR} y={H - 6} fontSize={11} textAnchor="end" fill="var(--mantine-color-dimmed)">{niceDate(rows[rows.length - 1].Date, false)}</text>
        </svg>
      </div>
      <Text size="xs" c="dimmed">
        Each point: {runs} seasons simulated from that day. Tap to read a day. Other teams: <Link to={pwhl ? "/pwhl/outlook" : "/outlook"}>Season outlook</Link>.
      </Text>
    </Stack>
  );
}
