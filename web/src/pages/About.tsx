import { Stack, Text, Title } from "@mantine/core";

export default function About() {
  return (
    <Stack gap="md" className="prose">
      <Title order={1}>About the numbers</Title>
      <Text>
        Everything here is rebuilt every night from the NHL's public play-by-play, shift charts and box scores.
      </Text>
      <Title order={2}>Expected goals (xG)</Title>
      <Text>
        Each unblocked shot gets the chance that an average shooter scores on an average goalie from that spot and
        situation: distance, angle, shot type, rebounds, rushes, the shooter's off wing and the strength state. A
        player's ixG adds up his own shots; on-ice xG adds up every shot while he was on the ice. Rebound-heavy
        sequences are capped at one goal so a scramble isn't counted as three chances.
      </Text>
      <Title order={2}>Impact: 5v5, power play and penalty kill</Title>
      <Text>
        On-ice numbers mostly measure who a player plays with and against. The ratings separate those effects with a
        regularized regression (RAPM): every stretch of play with the same ten skaters is one observation, and the model
        credits each skater for the xG created and allowed, adjusting for teammates, opponents, home ice, score and zone
        starts. Each season starts from the player's previous estimate. The site calls these Impact. They are xG per 60 minutes relative to an
        average skater, so +0.30 means about 0.3 more net expected goals per hour of 5v5 play.
      </Text>
      <Title order={2}>Finishing and goaltending</Title>
      <Text>
        Finishing is goals per expected goal on a player's own shots, pulled toward 1.00 until he has taken enough
        shots for his record to count. Goaltending works the same way on goals allowed per expected goal faced,
        shown as goals saved per 100 expected goals.
      </Text>
      <Title order={2}>Reading the colours and ranges</Title>
      <Text>
        Every rating comes with a margin of uncertainty, shown as ± or as a 90% range: we're about 90% sure the
        player's true value is inside it. Blue means the whole range is better than average, red means it's all
        worse, and grey means the range still includes average, so the data can't yet tell him apart from an average
        player. A grey number isn't zero; it's a best guess that needs more games.
      </Text>
      <Text>
        Raw results (G − ixG, GSAx) have no model behind them, so their margin is how far luck alone moves them:
        goals scored or allowed vary around the expected number by about its square root. A goalie with 100 xGA faced
        is grey unless his GSAx is beyond about ±16.
      </Text>
      <Text>
        On-ice rates (5v5 xGF/60, xGA/60, xGF%, Rel xGF%) describe what happened with a player on the ice, so they
        carry his linemates, usage and opponents along with him: they're results, not his own talent (that's what the
        ratings are for). Their margin comes from how much his numbers swing from game to game, which captures those
        swings as well as plain shot luck. With fewer than 10 games that have an NHL shift chart, they stay grey.
      </Text>
      <Text>
        90% is the default because it's a common standard and keeps false alarms rare: a truly average player shows
        blue or red by chance only about 1 time in 10. Early in a season that leaves most players grey, so the colour
        key on each page has a confidence setting (50%, 68%, 80%, 90%, 95%). Lower levels narrow the ranges and colour
        more players, at the cost of more false alarms (about 1 in 3 at 68%), and the words soften to match: "clearly"
        at 90% and above, "likely" at 80%, "leans" below. The setting is remembered on your device.
      </Text>
      <Title order={2}>Percentiles</Title>
      <Text>
        A percentile ranks a player among skaters of the same position group (forwards or defencemen) who have played
        at least the minimum ice time this season: 90 means he's ahead of 90% of them. Players with too few power-play
        or penalty-kill minutes are left out of those rankings. A percentile is a ranking, not a verdict: a
        95th-percentile G − ixG can still be grey, because a season of shots doesn't rule out luck.
      </Text>
      <Title order={2}>Missing data</Title>
      <Text>
        With a few hundred minutes, a 5v5 Impact margin is often as large as the gaps between players. The NHL hasn't published shift charts for some games, so on-ice numbers cover only games that have
        one, and each player's games with shift charts are listed next to his totals.
      </Text>
    </Stack>
  );
}
