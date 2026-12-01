import { Accordion, Anchor, SegmentedControl, Stack, Table, Text } from "@mantine/core";
import { useState } from "react";
import { Link } from "react-router";
import { loadCsv, useLoad, type PlayerInfo } from "../data";
import { pct } from "../format";
import { PARTS, rankIn, signed, xgPct, type ContextRow, type LinemateRow } from "../lib/context";
import { posGroup } from "../lib/skaters";
import { ordinal } from "../lib/skaters";

/** Loads the season's context and linemate files once (small: one row per skater-team). */
export function useContext(season: string) {
  return useLoad(`context-${season}`, async () => {
    const [ctx, lm, info] = await Promise.all([
      loadCsv<ContextRow>(`context_${season}.csv`), loadCsv<LinemateRow>(`linemates_${season}.csv`).catch(() => [] as LinemateRow[]),
      loadCsv<PlayerInfo>("player_info.csv"),
    ]);
    return { ctx, lm, names: new Map(info.map((p) => [p.player_id, p.name ?? String(p.player_id)])), pos: new Map(info.map((p) => [p.player_id, p.position ?? ""])) };
  });
}

/** One bar of the breakdown: signed, from a centre line, scaled to the biggest part shown. */
function PartBar({ label, v, max, cls = "even", help, typ }: { label: string; v: number; max: number; cls?: string; help: string; typ?: number | null }) {
  const half = Math.min(Math.abs(v) / max, 1) * 50;
  const tick = typ == null ? null : 50 + Math.max(-1, Math.min(1, typ / max)) * 50;
  return (
    <div className="ctx-row" title={help}>
      <Text fz={12} truncate>{label}</Text>
      <div className="ctx-track" aria-hidden>
        <div className="ctx-mid" />
        <div className={`ctx-fill ${cls}`} style={v >= 0 ? { left: "50%", width: `${half}%` } : { left: `${50 - half}%`, width: `${half}%` }} />
        {tick != null && <div className="ctx-typ" style={{ left: `${tick}%` }} />}
      </div>
      <Text fz={12} className={`num ${cls === "even" ? "" : cls}`} ta="right">{signed(v)}</Text>
    </div>
  );
}

export function ContextPanel({ id, name, teams, season, guide = true }: { id: number; name: string; teams: string; season: string; guide?: boolean }) {
  const d = useContext(season);
  const order = String(teams).split("/").filter(Boolean);
  const [pick, setPick] = useState<string | null>(null);
  if (d.error) return <Text size="sm" c="dimmed">The deployment breakdown isn't published yet; it arrives with the next nightly update.</Text>;
  if (!d.data) return null;
  const mine = d.data.ctx.filter((r) => r.player_id === id);
  if (!mine.length) return <Text size="sm" c="dimmed">No 5v5 shifts with a shift chart for {name} yet.</Text>;
  const tabs = [...(mine.some((r) => r.team === "ALL") ? ["ALL"] : []), ...order.filter((t) => mine.some((r) => r.team === t))];
  const team = pick && tabs.includes(pick) ? pick : tabs[0];
  const r = mine.find((x) => x.team === team) ?? mine[0];
  const max0 = Math.max(0.2, Math.abs(r.raw_net60), ...PARTS.map((p) => Math.abs(r[p.key] as number)));

  // percentiles for the descriptions: same position group, one row per skater (his whole season), 100+ 5v5 minutes
  const group = posGroup(d.data.pos.get(id) ?? "C");
  const season1 = new Map<number, ContextRow>();
  for (const x of d.data.ctx) if (x.team === "ALL" || !season1.has(x.player_id)) season1.set(x.player_id, x);
  const pool = [...season1.values()].filter((x) => x.toi_5v5 >= 100 && posGroup(d.data!.pos.get(x.player_id) ?? "C") === group);
  const pr = (k: "qot" | "qoc" | "oz_pct") => rankIn(pool.map((x) => x[k] as number), r[k] as number);
  const median = (k: keyof ContextRow) => {
    const xs = pool.map((x) => x[k] as number).filter((x) => x != null && !Number.isNaN(x)).sort((a, b) => a - b);
    return xs.length ? xs[Math.floor(xs.length / 2)] : null;
  };
  const typ = Object.fromEntries([...PARTS.map((p) => p.key), "raw_net60"].map((k) => [k, median(k as keyof ContextRow)])) as Record<string, number | null>;
  const max = Math.max(max0, ...Object.values(typ).map((v) => Math.abs(v ?? 0)));
  const groupWord = group === "D" ? "defencemen" : "forwards";
  const mates = d.data.lm.filter((m) => m.player_id === id && (team === "ALL" ? true : m.team === team))
    .sort((a, b) => b.toi_with - a.toi_with).slice(0, team === "ALL" ? 4 : 3);

  return (
    <Stack gap={8}>
      {tabs.length > 1 && <SegmentedControl size="xs" value={team} onChange={setPick} style={{ alignSelf: "flex-start" }}
        data={tabs.map((t) => ({ value: t, label: t === "ALL" ? "Whole season" : `With ${t}` }))} />}
      <Text size="sm">
        Raw 5v5 with him on the ice: <span className="num">{r.xgf60.toFixed(2)}</span> xG for and{" "}
        <span className="num">{r.xga60.toFixed(2)}</span> against per 60, a net of <b className="num">{signed(r.raw_net60)}</b> over{" "}
        <span className="num">{Math.round(r.toi_5v5)}</span> minutes. Where that comes from:
      </Text>
      <div className="panel" style={{ padding: "8px 10px" }}>
        {PARTS.map((p) => (
          <PartBar key={p.key} label={p.label} v={r[p.key] as number} max={max} help={p.def} cls="even" typ={typ[p.key as string]} />
        ))}
        <div className="ctx-sum"><PartBar label="Raw on-ice net" v={r.raw_net60} max={max} help="xGF/60 − xGA/60 with him on the ice: the sum of the parts above." typ={typ.raw_net60} /></div>
      </div>
      <Text size="sm">
        Linemates' average rating <b className="num">{signed(r.qot)}</b>{pr("qot") != null && <> ({ordinal(pr("qot")!)} percentile of {groupWord})</>};
        opponents' <b className="num">{signed(r.qoc)}</b>{pr("qoc") != null && <> ({ordinal(pr("qoc")!)})</>};
        {" "}{r.oz_pct == null ? "no zone starts" : <><b className="num">{pct(r.oz_pct, 0)}</b> of his zone starts in the offensive zone{pr("oz_pct") != null && <> ({ordinal(pr("oz_pct")!)})</>}</>}.
      </Text>
      {mates.length > 0 && (
        <Table.ScrollContainer minWidth={420}>
          <Table fz="sm" verticalSpacing={4} withTableBorder striped>
            <Table.Thead><Table.Tr>
              <Table.Th>Most common linemates</Table.Th>{team === "ALL" && <Table.Th>Team</Table.Th>}<Table.Th ta="right">Minutes together</Table.Th>
              <Table.Th ta="right">xG% together</Table.Th><Table.Th ta="right">His xG% without</Table.Th>
            </Table.Tr></Table.Thead>
            <Table.Tbody>
              {mates.map((m) => (
                <Table.Tr key={`${m.team}-${m.mate_id}`}>
                  <Table.Td><Anchor component={Link} to={`/player/${m.mate_id}`} size="sm">{d.data!.names.get(m.mate_id) ?? m.mate_id}</Anchor></Table.Td>
                  {team === "ALL" && <Table.Td>{m.team}</Table.Td>}
                  <Table.Td ta="right" className="num">{Math.round(m.toi_with)}</Table.Td>
                  <Table.Td ta="right" className="num">{pct(xgPct(m.xgf_with, m.xga_with))}</Table.Td>
                  <Table.Td ta="right" className="num">{m.toi_without >= 30 ? pct(xgPct(m.xgf_without, m.xga_without)) : "–"}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      )}
      {guide && <ContextGuide group={groupWord} />}
    </Stack>
  );
}

/** Definitions for the context panel. Compare shows one box under both players' panels. */
export function ContextGuide({ group }: { group?: string }) {
  const terms = [
    ...PARTS.map((p) => ({ term: p.label, def: p.def })),
    { term: "Linemates' / opponents' rating", def: "Average 5v5 rating of the skaters he played with / against, weighted by time together. Percentiles compare him with skaters of his position group who have 100+ 5v5 minutes." },
    { term: "Offensive-zone starts", def: "Of his shifts that began with a faceoff in either end, the share in the offensive zone. Coaches give attacking players more of them." },
    { term: "Linemates table", def: "His most common 5v5 linemates, minutes together, his team's expected-goal share with both on the ice, and his share without that linemate (shown once he has 30+ minutes apart). A few dozen minutes is a small sample." },
  ];
  return (
    <Accordion variant="contained" radius="sm">
      <Accordion.Item value="guide">
        <Accordion.Control><Text size="sm" fw={500}>How to read these bars, and what the parts mean</Text></Accordion.Control>
        <Accordion.Panel>
          <ContextNote group={group} />
          <dl className="guide" style={{ marginTop: 10 }}>
            {terms.map((t) => <div key={t.term}><dt>{t.term}</dt><dd>{t.def}</dd></div>)}
          </dl>
        </Accordion.Panel>
      </Accordion.Item>
    </Accordion>
  );
}

/** How to read the "Where that comes from" bars. Compare shows it once under both players. */
export function ContextNote({ group = "his position group" }: { group?: string }) {
  return (
    <div className="ctx-note">
            <ul>
        <li><b>Centre line = zero.</b> Each bar is how much that part added to his net (to the right) or took away (to the
          left), in expected goals per 60 minutes of 5v5. The parts add up to the raw on-ice net.</li>
        <li><b>The small tick = a typical player.</b> It marks the usual value for {group} with 100+ minutes. Typical
          linemates add a little and typical opponents take a little away, because the players who get the most ice
          time are better than average.</li>
        <li><b>Right of the tick = a better situation than a typical player's; left = worse.</b>
          <ul className="ctx-rows">
            <li><b>His own play:</b> right = he's better than typical</li>
            <li><b>His linemates:</b> right = better linemates</li>
            <li><b>Opponents faced:</b> left = tougher opponents</li>
            <li><b>Zone starts:</b> right = more offensive-zone starts</li>
            <li><b>Score and home ice:</b> right = friendlier game situations</li>
            <li><b>Not explained:</b> what's left over, often luck</li>
          </ul></li>
      </ul>
    </div>
  );
}
