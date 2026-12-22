import { Anchor, Image, List, SimpleGrid, Stack, Text, Title } from "@mantine/core";
import { FoldSections, type Fold } from "../components/FoldSections";

// The site's tenets, then two annotated cards. The pictures are fixed examples (public/guide/, numbered markers
// added once); the words beside them describe what every card of that kind shows, not that one game.
const TENETS: [string, string][] = [
  ["Blue or red only when it's clear.", "Grey means the data can't tell yet, and that is an answer, not a gap."],
  ["One game is mostly luck.", "A single game is never coloured unless it lands outside that player's or team's usual range."],
  ["Every player rating comes with its range.", "pELO, Impact, finishing and talent show how sure we are. Team ELO and the odds are single best estimates; Model accuracy shows how they have held up."],
  ["We say what chance alone would give.", "\"3 of 18 outside their usual; chance alone puts about 2 there\": a few names aren't a story."],
  ["Better always reads to the right.", "Even where fewer is better, like chances allowed on the penalty kill, the bar is drawn so better sits right."],
  ["Team colours are identity, not data.", "Blue and red mean better and worse, never a team. No logos, no headshots."],
];

function Guide({ src, alt, items }: { src: string; alt: string; title?: string; items: [string, string][] }) {
  return (
    <div>
      <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md">
        <Image src={src} alt={alt} radius="sm" style={{ border: "1px solid var(--mantine-color-default-border)" }} />
        <List type="ordered" spacing={8} size="sm">
          {items.map(([k, v]) => <List.Item key={k}><b>{k}</b> {v}</List.Item>)}
        </List>
      </SimpleGrid>
    </div>
  );
}

export default function About() {
  const cardFolds: Fold[] = [
    { id: "card-game", title: "Team game card", hint: "Verdict, replays, the chances and each skater's night", body: <>
      <Guide src="/guide/team-game.webp" title="Team game card"
        alt="A team game card, New York Islanders 3, Colorado 5, with eight numbered markers explained beside it."
        items={[
          ["The verdict.", "\"Carried the play\" when a side wins at least 3 in 4 replays of the night's chances; \"won against the play\" when the loser did; otherwise \"close\". Most games are close."],
          ["Same shots, played again.", "Each shot scores at its expected-goals chance, replayed many times: the share of replays each side wins. Ties are split."],
          ["How the chances added up.", "Expected goals building through the game for each side; circles are goals, labelled with the scorer. (PP) marks a power-play goal."],
          ["The base rate.", "How many skaters were outside their usual, and how many chance alone would put there. When the two are close, the names below are mostly noise."],
          ["The power play and kill.", "Shown only when one lands outside its own usual, ahead of the skaters. Chances made grow right from 0, chances allowed grow left, so right of the tick is good for both."],
          ["A skater's night.", "The grey band is where 9 in 10 of his ordinary nights land at that ice time; the tick is his usual night. A bar past the band is blue or red. Same scale on every card."],
          ["In net.", "Goals saved above expected, on its own scale. The band is an average goalie's luck on the same shots; the tick is what this goalie's talent expects."],
          ["The season.", "Over a whole season colour is allowed when the number is clearly above or below 50%. Playoff chance and the pre-game chance are model outputs, never coloured."],
        ]} />
    </> },
    { id: "card-breakdown", title: "Player breakdown", hint: "Anyone out of the ordinary?", body: <>
      <Guide src="/guide/breakdown.webp" title="Player breakdown: anyone out of the ordinary?"
        alt="A player breakdown card for Colorado's win over the New York Islanders, with ten numbered markers explained beside it."
        items={[
          ["The answer first.", "How many skaters had a night unlike their usual. Most nights it's one or two, about what chance alone gives."],
          ["Tonight and usual.", "Tonight: his 5v5 on-ice expected goals for minus against. Usual: what he typically posts at that ice time."],
          ["Points.", "One dot each, goals first: filled is a goal, open is an assist. Dark means it came on the power play, grey any other time."],
          ["The grey band.", "Where 9 in 10 of his ordinary nights land, for the minutes he played. Wider for more ice time (more minutes, more room to swing) and for players whose nights vary more."],
          ["The tick.", "His usual night. A good player's tick sits right of 0, so the same tonight can be ordinary for one player and unusual for another."],
          ["Few games.", "Too few games yet to know his usual: no band, no colour."],
          ["Outside the band.", "Only a bar past the band is coloured, and the row says ABOVE or BELOW. Same scale on every card, so cards can be compared."],
          ["In net.", "Goalies on their own scale, in goals saved above expected. The band is an average goalie's luck on the same shots; the tick is his talent."],
          ["Special teams.", "The power play and kill against their own usual for that much time. The kill's bar grows left, so right of the tick is good for both. Coloured only past the band."],
          ["Most involved.", "Four from the power play, by points there, then the two with the most time on the kill who aren't already listed. Minutes, not a rating."],
        ]} />
    </> },
    { id: "card-player", title: "Player card", hint: "pELO, ratings, percentiles, game by game", body: <>
      <Guide src="/guide/player-card.webp" title="Player card"
        alt="A player card for Connor McDavid with six numbered markers explained beside it."
        items={[
          ["pELO and its range.", "The one-number summary, with the range we're 90% sure his true value sits in. Blue only when the whole range is above average."],
          ["The headline.", "Counts only ratings that clearly differ from average; the rest are too close to call."],
          ["Each rating.", "The grey band is \"too close to average to call\"; a bar reaching past it is blue or red. Right is better."],
          ["Percentiles.", "His rank among forwards or defencemen. A range is given only when the rank is settled; otherwise it says \"rank not settled\", which is most players near the middle."],
          ["Game by game.", "Each bar is one game against his own usual, not the league: band = 9 in 10 of his ordinary nights."],
          ["The base rate.", "How many games were outside his usual, and how many chance alone would give."],
        ]} />
    </> }
  ];
  const numberFolds: Fold[] = [
    { id: "xg", title: "Expected goals (xG)", hint: "Each shot's chance to score", body: <>
      <Text>
        Each unblocked shot gets the chance that an average shooter scores on an average goalie from that spot and
        situation: distance, angle, shot type, rebounds, rushes, the shooter's off wing and the strength state. A
        player's ixG adds up his own shots; on-ice xG adds up every shot while he was on the ice. Rebound-heavy
        sequences are capped at one goal so a scramble isn't counted as three chances.
      </Text>
    </> },
    { id: "impact", title: "Impact: 5v5, power play and penalty kill", hint: "What a player adds, apart from teammates and opponents", body: <>
      <Text>
        On-ice numbers mostly measure who a player plays with and against. The ratings separate those effects with a
        regularized regression (RAPM): every stretch of play with the same ten skaters is one observation, and the model
        credits each skater for the xG created and allowed, adjusting for teammates, opponents, home ice, score and zone
        starts. Each season starts from the player's previous estimate. The site calls these Impact. They are xG per 60 minutes relative to an
        average skater, so +0.30 means about 0.3 more net expected goals per hour of 5v5 play.
      </Text>
    </> },
    { id: "finishing", title: "Finishing and goaltending", hint: "Goals per expected goal, pulled toward average", body: <>
      <Text>
        Finishing is goals per expected goal on a player's own shots, pulled toward 1.00 until he has taken enough
        shots for his record to count. Goaltending works the same way on goals allowed per expected goal faced,
        shown as goals saved per 100 expected goals.
      </Text>
    </> },
    { id: "colours", title: "Reading the colours and ranges", hint: "Why most numbers are grey, and the confidence setting", body: <>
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
        blue or red by chance only about 1 time in 10. Early in a season that leaves most players grey, so the
        "90%" button in the top bar sets the confidence level (50%, 68%, 80%, 90%, 95%) for the whole site. Lower levels narrow the ranges and colour
        more players, at the cost of more false alarms (about 1 in 3 at 68%), and the words soften to match: "clearly"
        at 90% and above, "likely" at 80%, "leans" below. The setting is remembered on your device.
      </Text>
    </> },
    { id: "percentiles", title: "Percentiles", hint: "A ranking, not a verdict", body: <>
      <Text>
        A percentile ranks a player among skaters of the same position group (forwards or defencemen) who have played
        at least the minimum ice time this season: 90 means he's ahead of 90% of them. Players with too few power-play
        or penalty-kill minutes are left out of those rankings. A percentile is a ranking, not a verdict: a
        95th-percentile G − ixG can still be grey, because a season of shots doesn't rule out luck.
      </Text>
    </> },
    { id: "missing", title: "Missing data", hint: "Games without shift charts", body: <>
      <Text>
        With a few hundred minutes, a 5v5 Impact margin is often as large as the gaps between players. The NHL hasn't published shift charts for some games, so on-ice numbers cover only games that have
        one, and each player's games with shift charts are listed next to his totals.
      </Text>
    </> }
  ];
  return (
    <Stack gap="md" className="prose">
      <Title order={1}>About the numbers</Title>
      <Text>
        Everything here is rebuilt every night from the NHL's public play-by-play, shift charts and box scores.
      </Text>
      <Title order={2}>Hockey numbers, honestly</Title>
      <Text>Blue or red when it's clear. Grey when it isn't. Six rules every page and card follows:</Text>
      <List type="ordered" spacing={6}>
        {TENETS.map(([k, v]) => <List.Item key={k}><b>{k}</b> {v}</List.Item>)}
      </List>
      <Text size="sm" c="dimmed">
        If you find a page or card that breaks one of these, tell us on <Anchor href="https://x.com/greyareahockey" target="_blank" rel="noopener noreferrer">X</Anchor>.
      </Text>

      <Title order={2} id="cards">How to read the cards</Title>
      <Text>The cards we post most, using real examples. Every card of the same kind reads the same way.</Text>
      <FoldSections items={cardFolds} />

      <Title order={2}>The numbers, explained</Title>
      <FoldSections items={numberFolds} />
    </Stack>
  );
}
