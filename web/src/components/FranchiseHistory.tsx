import { ShowAll, RECENT } from "./ShowAll";
import { useState } from "react";
import { SegmentedControl, Table, Text } from "@mantine/core";
import { loadCsv, useLoad, useMeta } from "../data";
import { niceDate } from "../format";
import { extreme, type FGame } from "../lib/franchiseElo";
import type { EloTeam } from "../lib/teams";
import { Answer } from "./Answer";
import { Th } from "./HeadTip";
import { FranchiseEloChart } from "./FranchiseEloChart";
import { CoachHistory } from "./CoachHistory";
import type { CoachStint } from "../lib/coaches";

interface Hist {
  season: number; Season: string; franchise: number; Franchise: string; Team: string; Rank: number;
  "Start ELO": number; "End ELO": number; "Peak ELO": number; GP: number; W: number; L: number; OTL: number; PTS: number;
  "PO W": number; "PO L": number;
}

/** Every season of the franchise since 2005-06 (follows relocations and renames). */
export function FranchiseHistory({ code }: { code: string }) {
  const d = useLoad("franchise-history", async () => {
    const [h, r, c] = await Promise.all([loadCsv<Hist>("elo_history.csv"), loadCsv<EloTeam>("elo_ratings.csv"),
      loadCsv<CoachStint>("coach_stints.csv").catch(() => [] as CoachStint[])]);
    return { h, r, c };
  });
  const meta = useMeta();
  const [all, setAll] = useState(false);
  const [by, setBy] = useState("coach");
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

  const stints = d.data.c.filter((x) => x.franchise === fr).sort((a, b) => a.stint - b.stint);
  const byCoach = by === "coach" && stints.length > 0 && games.length > 0 && meta.data != null;
  const pickView = stints.length > 0 && (
    <SegmentedControl size="sm" mb="xs" value={by} onChange={setBy} aria-label="Franchise history by"
      data={[{ value: "coach", label: "By coach" }, { value: "season", label: "By season" }]} />
  );
  if (byCoach) return <div>{pickView}<CoachHistory games={games} rows={rows} current={meta.data!.current_season} stints={stints} /></div>;

  return (
    <div>
      {pickView}
      <Answer small title={`Peak ELO ${top?.post ?? peak["Peak ELO"]}, ${top ? `${niceDate(top.date)}` : peak.Season}. Playoffs in ${poSeasons} of ${rows.length} seasons.`}
        sub={`Best finish #${best} (${bestSeasons.join(", ")}).${names.length > 1 ? ` Followed through ${names.join(" → ")}.` : ""} Every game since ${rows[0].Season}. Ratings here are the team base; since 2025-26 it leaves out the lineup, so they don't match the ELO at the top.`} />
      <div style={{ height: 8 }} />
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
