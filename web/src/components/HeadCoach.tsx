import { Anchor, Text } from "@mantine/core";
import { Link } from "react-router";
import { loadCsv, useLoad } from "../data";
import { tenureLong, type CoachStint } from "../lib/coaches";
import type { EloTeam } from "../lib/teams";

/** "Head coach: Lane Lambert, since October 2025" under a team's name, linked to his page. Nothing while loading or without the file. */
export function HeadCoach({ code }: { code: string }) {
  const d = useLoad("head-coaches", async () => {
    const [stints, teams] = await Promise.all([loadCsv<CoachStint>("coach_stints.csv"), loadCsv<EloTeam>("elo_ratings.csv")]);
    return { stints, teams };
  });
  const fr = d.data?.teams.find((t) => t.Abbrev === code)?.franchise;
  const s = d.data?.stints.find((x) => x.franchise === fr && x.current);
  return <Text size="sm" mt={4} mih={22}>{s && <>Head coach: <Anchor component={Link} to={`/coach/${s.slug}`} size="sm" fw={600}>{s.coach}</Anchor>, {tenureLong(s)}</>}</Text>;
}
