// The NHL played-game card for a PWHL game, and its upcoming-game card.
import { Button, Group, Text } from "@mantine/core";
import { Link } from "react-router";
import { niceDate } from "../format";
import { DESERVED_GAP, isUpset, VERDICT_WORDS, type GameVerdict } from "../lib/overview";
import type { PwhlGame } from "../lib/pwhl";
import { Goals, TeamChip } from "./TeamStripe";

export function PwhlGameCard({ g, details = true }: { g: PwhlGame; details?: boolean }) {
  const homeWon = g.home_goals > g.away_goals;
  const winner = homeWon ? g.home : g.away;
  const chance = homeWon ? g.home_chance : 1 - g.home_chance;
  const edge = homeWon ? g.home_xg - g.away_xg : g.away_xg - g.home_xg;
  const verdict: GameVerdict = edge >= DESERVED_GAP ? "earned" : edge <= -DESERVED_GAP ? "stole" : "coin flip";
  const side = (code: string, goals: number, xg: number) => (
    <div className="gc-row">
      <Text fw={code === winner ? 700 : 500} ff="heading" size="lg" style={{ whiteSpace: "nowrap" }}>
        <TeamChip pwhl to code={code} home={code === g.home} />
      </Text>
      <Text fw={700} ff="heading" size="lg" className="num"><Goals n={goals} won={code === winner} /></Text>
      <Text size="xs" c="dimmed" className="num" ta="right">{xg.toFixed(1)} xG</Text>
    </div>
  );
  return (
    <div className="panel game-card static">
      {side(g.away, g.away_goals, g.away_xg)}
      {side(g.home, g.home_goals, g.home_xg)}
      <Text size="xs" c="dimmed">
        {g.extra ? `Final (${g.extra})` : "Final"} · <Text span size="xs" fw={600} c="var(--mantine-color-text)">{VERDICT_WORDS[verdict]}</Text>
      </Text>
      <Text size="xs" c="dimmed">{isUpset(chance) && "Upset: "}{winner} had a {Math.round(chance * 100)}% chance to win going in</Text>
      {details && (
      <Group gap={4} mt={4} grow wrap="nowrap">
        <Button component={Link} to={`/pwhl/game/${g.id}`} size="compact-xs" variant="default"
          aria-label={`${g.away} ${g.away_goals}, ${g.home} ${g.home_goals}: game page`}>Details</Button>
      </Group>
      )}
    </div>
  );
}

export function PwhlUpcomingCard({ g }: { g: { date: string; home: string; away: string; home_chance: number } }) {
  const side = (code: string, p: number) => (
    <div className="gc-row">
      <Text ff="heading" size="lg"><TeamChip pwhl to code={code} home={code === g.home} /></Text>
      <Text fw={700} ff="heading" className="num" style={{ gridColumn: "span 2" }} ta="right">{Math.round(p * 100)}%</Text>
    </div>
  );
  return (
    <div className="panel game-card static">
      {side(g.away, 1 - g.home_chance)}
      {side(g.home, g.home_chance)}
      <Text size="xs" c="dimmed">{niceDate(g.date, false)} · ELO and home ice only</Text>
    </div>
  );
}
