import { SimpleGrid, Table, Text, Title } from "@mantine/core";
import { useElementSize } from "@mantine/hooks";
import { loadCsv, useLoad } from "../data";
import type { EloTeam } from "../lib/teams";
import { StatTile } from "./StatTile";
import { Th } from "./HeadTip";

interface Hist {
  season: number; Season: string; franchise: number; Franchise: string; Team: string; Rank: number;
  "Start ELO": number; "End ELO": number; "Peak ELO": number; GP: number; W: number; L: number; OTL: number; PTS: number;
  "PO W": number; "PO L": number;
}

/** Every season of the franchise since 2005-06 (follows relocations and renames). */
export function FranchiseHistory({ code }: { code: string }) {
  const d = useLoad("franchise-history", async () => {
    const [h, r] = await Promise.all([loadCsv<Hist>("elo_history.csv"), loadCsv<EloTeam>("elo_ratings.csv")]);
    return { h, r };
  });
  const { ref, width } = useElementSize();
  if (!d.data) return null;   // optional section: skip quietly while loading or if the file is missing
  const fr = d.data.r.find((t) => t.Abbrev === code)?.franchise;
  const rows = d.data.h.filter((x) => x.franchise === fr).sort((a, b) => a.season - b.season);
  if (!rows.length) return null;
  const peak = rows.reduce((a, b) => (b["Peak ELO"] > a["Peak ELO"] ? b : a));
  const best = Math.min(...rows.filter((x) => x.GP > 0).map((x) => x.Rank));
  const bestSeasons = rows.filter((x) => x.Rank === best).map((x) => x.Season);
  const poSeasons = rows.filter((x) => x["PO W"] + x["PO L"] > 0).length;
  const names = [...new Set(rows.map((x) => x.Team))];

  const W = Math.max(width, 280), H = 150, padL = 40, padR = 10, padT = 8, padB = 20;
  const vs = rows.map((x) => x["End ELO"]).concat(1500);
  const y0 = Math.floor((Math.min(...vs) - 10) / 50) * 50, y1 = Math.ceil((Math.max(...vs) + 10) / 50) * 50;
  const X = (i: number) => padL + (rows.length === 1 ? 0.5 : i / (rows.length - 1)) * (W - padL - padR);
  const Y = (v: number) => padT + (1 - (v - y0) / (y1 - y0)) * (H - padT - padB);
  const ticks: number[] = [];
  for (let v = y0; v <= y1; v += 50) ticks.push(v);

  return (
    <div>
      <Title order={2} mb={6}>Franchise history</Title>
      <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="xs" mb="xs">
        <StatTile label="All-time peak ELO" value={peak["Peak ELO"]} sub={peak.Season}
          help="The franchise's highest rating after any game since 2005-06." />
        <StatTile label="Best season finish" value={`#${best}`} sub={bestSeasons.join(", ")}
          help="Best end-of-season ELO rank in the league." />
        <StatTile label="Playoff seasons" value={poSeasons} sub={`of ${rows.length} since ${rows[0].Season}`}
          help="Seasons with at least one playoff game." />
        <StatTile label="Names" value={names.length} sub={names.join(" → ")}
          help="Ratings follow the franchise through relocations and renames (Atlanta → Winnipeg, Phoenix/Arizona → Utah)." />
      </SimpleGrid>
      <div ref={ref} className="panel" style={{ padding: 8 }}>
        <svg width="100%" viewBox={`0 0 ${W} ${H}`} role="img" style={{ display: "block" }}
          aria-label={`End-of-season ELO by season, ${rows[0].Season} to ${rows[rows.length - 1].Season}`}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={padL} x2={W - padR} y1={Y(t)} y2={Y(t)} stroke={t === 1500 ? "var(--mantine-color-dimmed)" : "var(--mantine-color-default-border)"} strokeWidth={1} />
              <text x={padL - 6} y={Y(t) + 4} textAnchor="end" fontSize={11} fill="var(--mantine-color-dimmed)">{t}</text>
            </g>
          ))}
          <path d={rows.map((r, i) => `${i ? "L" : "M"}${X(i).toFixed(1)},${Y(r["End ELO"]).toFixed(1)}`).join("")}
            fill="none" stroke="var(--mantine-color-text)" strokeWidth={2} strokeLinejoin="round" />
          {rows.map((r, i) => (
            <g key={r.season}>
              <circle cx={X(i)} cy={Y(r["End ELO"])} r={4} fill="var(--mantine-color-text)" stroke="var(--mantine-color-body)" strokeWidth={2}>
                <title>{`${r.Season}: ${r["End ELO"]} (#${r.Rank})`}</title>
              </circle>
              {((i % 4 === 0 && rows.length - 1 - i >= 3) || i === rows.length - 1) && <text x={X(i)} y={H - 4} fontSize={10} textAnchor="middle" fill="var(--mantine-color-dimmed)">{r.Season}</text>}
            </g>
          ))}
        </svg>
      </div>
      <Text size="xs" c="dimmed" mt={4} mb="xs">ELO at the end of each season (the current one: so far). The darker line is the 1500 average.</Text>
      <Table.ScrollContainer minWidth={620}>
        <Table striped fz="sm" verticalSpacing={4} withTableBorder>
          <Table.Thead><Table.Tr>
            <Table.Th>Season</Table.Th><Table.Th>Team</Table.Th><Table.Th ta="right">Rank</Table.Th><Table.Th ta="right">Start</Table.Th>
            <Table.Th ta="right">End</Table.Th><Table.Th ta="right">Peak</Table.Th><Th ta="right">W–L–OTL</Th>
            <Th ta="right">PTS</Th><Table.Th ta="right">Playoffs W–L</Table.Th>
          </Table.Tr></Table.Thead>
          <Table.Tbody>
            {[...rows].reverse().map((r) => (
              <Table.Tr key={r.season}>
                <Table.Td>{r.Season}</Table.Td><Table.Td>{r.Team}</Table.Td>
                <Table.Td ta="right" className="num">#{r.Rank}</Table.Td><Table.Td ta="right" className="num">{r["Start ELO"]}</Table.Td>
                <Table.Td ta="right" className="num">{r["End ELO"]}</Table.Td><Table.Td ta="right" className="num">{r["Peak ELO"]}</Table.Td>
                <Table.Td ta="right" className="num">{r.W}–{r.L}–{r.OTL}</Table.Td><Table.Td ta="right" className="num">{r.PTS}</Table.Td>
                <Table.Td ta="right" className="num">{r["PO W"] + r["PO L"] ? `${r["PO W"]}–${r["PO L"]}` : "–"}</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
    </div>
  );
}
