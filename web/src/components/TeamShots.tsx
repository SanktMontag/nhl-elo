import { SegmentedControl, Text } from "@mantine/core";
import { useState } from "react";
import { loadCsv, useLoad } from "../data";
import type { TeamXgGame } from "../lib/teams";
import { ShotHeat } from "./ShotHeat";
import { Loading } from "./States";

/** A team's season shot map, for or against, in the banded style of the player maps. */
export function TeamShots({ code, season }: { code: string; season: number }) {
  const [side, setSide] = useState("for");
  const games = useLoad(`team-shot-games-${season}`, () => loadCsv<TeamXgGame>(`team_xg_${season}.csv`));
  if (games.error) return <Text size="sm" c="dimmed">Shot locations aren't available.</Text>;
  if (!games.data) return <Loading />;
  const ids = games.data.filter((g) => g.team === code).map((g) => g.game_id);
  return (
    <>
      <SegmentedControl size="xs" mb={6} value={side} onChange={setSide} color="dark"
        data={[{ value: "for", label: `${code} shooting` }, { value: "against", label: `Against ${code}` }]} />
      <ShotHeat key={side} id={code} season={String(season)} gameIds={ids} team={{ code, against: side === "against" }} />
    </>
  );
}
