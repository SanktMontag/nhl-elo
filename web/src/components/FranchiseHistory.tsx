import { ShowAll, RECENT } from "./ShowAll";
import { useState } from "react";
import { SimpleGrid, Table, Text } from "@mantine/core";
import { loadCsv, useLoad, useMeta } from "../data";
import { niceDate } from "../format";
import { extreme, seasonName, seasonKey, type FGame } from "../lib/franchiseElo";
import type { EloTeam } from "../lib/teams";
import { StatTile } from "./StatTile";
import { Th } from "./HeadTip";
import { FranchiseEloChart } from "./FranchiseEloChart";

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
  const meta = useMeta();
  const [all, setAll] = useState(false);
  const fr0 = d.data?.r.find((t) => t.Abbrev === code)?.franchise;
  // every game since 2005-06 for the chart (optional: the section still shows the season table without it)
  const g = useLoad(`franchise-games-${fr0}`, () => (fr0 == null ? Promise.resolve([] as FGame[]) : loadCsv<FGame>(`elo_franchise_${fr0}.csv`)));
  if (!d.data) return null;   // optional section: skip quietly while loading or if the file is missing
  const fr = d.data.r.find((t) => t.Abbrev === code)?.franchise;
  const rows = d.data.h.filter((x) => x.franchise === fr).sort((a, b) => a.season - b.season);
  if (!rows.length) return null;
  const peak = rows.reduce((a, b) => (b["Peak ELO"] > a["Peak ELO"] ? b : a));
  const games = g.data ?? [];
  const top = games.length ? games[extreme(games, "hi").i] : null;
  const best = Math.min(...rows.filter((x) => x.GP > 0).map((x) => x.Rank));
  const bestSeasons = rows.filter((x) => x.Rank === best).map((x) => x.Season);
  const poSeasons = rows.filter((x) => x["PO W"] + x["PO L"] > 0).length;
  const names = [...new Set(rows.map((x) => x.Team))];

  return (
    <div>
      <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="xs" mb="xs">
        <StatTile label="All-time peak ELO" value={top?.post ?? peak["Peak ELO"]} sub={top ? `${niceDate(top.date)} · ${seasonName(seasonKey(top.game_id))}` : peak.Season}
          help="The franchise's highest rating after any game since 2005-06." />
        <StatTile label="Best season finish" value={`#${best}`} sub={bestSeasons.join(", ")}
          help="Best end-of-season ELO rank in the league." />
        <StatTile label="Playoff seasons" value={poSeasons} sub={`of ${rows.length} since ${rows[0].Season}`}
          help="Seasons with at least one playoff game." />
        <StatTile label="Names" value={names.length} sub={names.join(" → ")}
          help="Ratings follow the franchise through relocations and renames (Atlanta → Winnipeg, Phoenix/Arizona → Utah)." />
      </SimpleGrid>
      {games.length > 0 && meta.data
        ? <FranchiseEloChart games={games} rows={rows} current={meta.data.current_season} />
        : <Text size="xs" c="dimmed" mb="xs">{g.error ? "The game-by-game chart isn't available right now." : "Loading the game-by-game chart…"}</Text>}
      <div style={{ height: 10 }} />
      <Table.ScrollContainer minWidth={620}>
        <Table striped fz="sm" verticalSpacing={4} withTableBorder>
          <Table.Thead><Table.Tr>
            <Table.Th>Season</Table.Th><Table.Th>Team</Table.Th><Table.Th ta="right">Rank</Table.Th><Table.Th ta="right">Start</Table.Th>
            <Table.Th ta="right">End</Table.Th><Table.Th ta="right">Peak</Table.Th><Th ta="right">W–L–OTL</Th>
            <Th ta="right">PTS</Th><Table.Th ta="right">Playoffs W–L</Table.Th>
          </Table.Tr></Table.Thead>
          <Table.Tbody>
            {[...rows].reverse().slice(0, all ? undefined : RECENT).map((r) => (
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
      <ShowAll all={all} set={setAll} total={rows.length} />
    </div>
  );
}
