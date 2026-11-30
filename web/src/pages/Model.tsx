import { Anchor, List, Stack, Table, Text, Title } from "@mantine/core";
import { Link } from "react-router";

const A = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <Anchor href={href} target="_blank" rel="noopener noreferrer">{children}</Anchor>
);

export default function Model() {
  return (
    <Stack gap="md" className="model-page" maw={1000}>
      <Title order={1}>The model, and where it comes from</Title>
      <Text>
        This site grew out of a team ELO model: one rating per franchise, updated after every game since 2005-06. On
        top of that sit an expected goals (xG) model, adjusted player ratings, and a team model (v2) that uses both.
        Here's how each part works, how it compares with the public models it learned from, and who to credit.
      </Text>

      <Title order={2}>Built with AI assistance</Title>
      <Text>
        This project started from the author's original team ELO model. The xG model, the player ratings, the v2 team
        model and this website were built on top of it with the assistance of AI (Claude, by Anthropic): the AI wrote
        most of the new code and analysis under the author's direction, and the author decided what to build and
        approved each change before it went live. Every number is still computed by ordinary, testable code from the
        NHL's public data; no AI is involved in producing the nightly ratings.
      </Text>

      <Title order={2}>The parts</Title>
      <List spacing="xs" size="sm">
        <List.Item><b>Team ELO (v1).</b> Classic ELO: every team has a rating, the favourite's expected score comes from
          the gap plus home ice (30 points), and K = 6. Wins are scaled by goal difference; overtime and shootout wins
          count as 0.75. Ratings are pulled a third of the way back to average each summer.</List.Item>
        <List.Item><b>Expected goals.</b> A gradient-boosted model (LightGBM) per strength state gives each unblocked
          shot the chance an average shooter scores on an average goalie: distance, angle, shot type, off wing,
          rebounds, rushes, the previous event, score and skaters. Each season is scored by a model trained only on
          the five seasons before it, so every value is out of sample. Recorded shot distances are corrected rink by
          rink, and rapid sequences are capped at one goal (flurry adjustment).</List.Item>
        <List.Item><b>Team model (v2), the site's default.</b> The ELO update blends the result (40%) with how the shots
          went (60%, from flurry-adjusted xG). From 2025-26 the win expectation also accounts for who is dressed: each
          lineup is rated from its players' ratings below. On this season's games so far it predicts better than v1
          (log-loss 0.660 vs 0.674; picks 59.9% vs 56.8%).</List.Item>
        <List.Item><b>Player ratings.</b> 5v5, power-play and penalty-kill ratings come from regularized adjusted
          plus-minus (RAPM) on expected goals: a weighted ridge regression over every stretch of play with the same
          skaters, adjusting for teammates, opponents, home ice, score and zone starts. Each season starts from the
          previous season's estimate. Finishing and goaltending are goals per expected goal, shrunk toward average
          until a player has enough shots for his record to count.</List.Item>
      </List>
      <Text size="sm">
        <Anchor component={Link} to="/about">About the numbers</Anchor> explains how to read each rating and its margin
        of uncertainty.
      </Text>

      <Title order={2}>Compared with other public models</Title>
      <Table.ScrollContainer minWidth={640}>
        <Table withTableBorder verticalSpacing={6} fz="sm" style={{ maxWidth: "none" }}>
          <Table.Thead>
            <Table.Tr><Table.Th>Model</Table.Th><Table.Th>Similar</Table.Th><Table.Th>Different here</Table.Th></Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            <Table.Tr>
              <Table.Td><A href="https://neilpaine.substack.com/p/how-my-nhl-elo-ratings-and-forecast">FiveThirtyEight NHL Elo</A> (Neil Paine)</Table.Td>
              <Table.Td>Team Elo with a goal-margin multiplier, K = 6, partial reversion to the mean each summer, season simulations.</Table.Td>
              <Table.Td>Their ratings run from 1917-18 and use game results only. Ours start in 2005-06, use 30 points of home ice (theirs 50), revert a third (theirs 30%), and v2 adds shot quality and lineups.</Table.Td>
            </Table.Tr>
            <Table.Tr>
              <Table.Td><A href="https://moneypuck.com/about.htm">MoneyPuck</A> (Peter Tanner)</Table.Td>
              <Table.Td>Gradient-boosted xG; flurry-adjusted xG; team and player xG tables; playoff odds.</Table.Td>
              <Table.Td>MoneyPuck's xG doesn't use explicit rebound or rush variables; ours does, and corrects for rink scorekeeping. We rate players with RAPM rather than on-ice totals, and our team odds come from ELO.</Table.Td>
            </Table.Tr>
            <Table.Tr>
              <Table.Td><A href="https://evolving-hockey.com/glossary/regularized-adjusted-plus-minus/">Evolving-Hockey</A> (Josh and Luke Younggren)</Table.Td>
              <Table.Td>Boosted-tree xG; stint-level weighted ridge RAPM on xG for even strength and special teams.</Table.Td>
              <Table.Td>They combine components into Goals/Wins Above Replacement (including penalties) and publish RAPM for goals and Corsi too; we stop at xG-based ratings with their uncertainty, and have no WAR yet.</Table.Td>
            </Table.Tr>
            <Table.Tr>
              <Table.Td><A href="https://hockeystats.com/methodology/war">HockeyStats.com</A> (Patrick Bacon / TopDownHockey, JFresh)</Table.Td>
              <Table.Td>RAPM informed by prior estimates; finishing as goals above expected; player cards with percentiles.</Table.Td>
              <Table.Td>Their WAR and cards use weighted multi-season averages; our 5v5 and special-teams ratings are this season's fit starting from last season's, and goaltending/finishing pool every season since 2021-22.</Table.Td>
            </Table.Tr>
            <Table.Tr>
              <Table.Td><A href="https://hockeystats.com/methodology/box-war">Box WAR</A> (HockeyStats.com, 2026)</Table.Td>
              <Table.Td>Credits players for on-ice expected goals for and against, adjusted for teammates, competition and usage.</Table.Td>
              <Table.Td>Box WAR also uses NHL EDGE tracking and hand-tracked passing data, includes penalties, and is built to rate small samples down to a single game. We use play-by-play and shift charts only, and rate over a season.</Table.Td>
            </Table.Tr>
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      <Text size="xs" c="dimmed">
        Descriptions of other models come from their published methodology pages, linked above, as of November 2026;
        they may have changed since.
      </Text>

      <Title order={2}>Credits and sources</Title>
      <Text size="sm">Work this site reviewed and built on:</Text>
      <List spacing={6} size="sm">
        <List.Item>Arpad Elo's rating system, and FiveThirtyEight's sports adaptations of it: the NHL Elo methodology
          (<A href="https://neilpaine.substack.com/p/how-my-nhl-elo-ratings-and-forecast">Neil Paine</A>) and the
          margin-of-victory multiplier with its autocorrelation correction, 2.2 / (0.001 × Elo gap + 2.2), used in v2
          (<A href="https://fivethirtyeight.com/features/how-our-nfl-predictions-work">FiveThirtyEight NFL Elo</A>).</List.Item>
        <List.Item>Expected goals in hockey: Alan Ryder's shot-quality work (2004); Brian Macdonald's xG model; Dawson
          Sprigings and Asmae Toumi's model with a shooting-talent term; Evolving-Hockey's{" "}
          <A href="https://evolving-hockey.com/?p=394">history and comparison of xG models</A>.</List.Item>
        <List.Item>The flurry adjustment, from <A href="https://moneypuck.com/about.htm">MoneyPuck</A>.</List.Item>
        <List.Item>Rink scorekeeper bias correction: Michael Schuckers and James Curro (2013).</List.Item>
        <List.Item>Adjusted plus-minus in hockey: Brian Macdonald,{" "}
          <A href="https://arxiv.org/abs/1006.4310">regression-based APM</A> (2011) and{" "}
          <A href="https://arxiv.org/abs/1201.0317">ridge-regression APM</A> (2012); Evolving-Hockey's{" "}
          <A href="https://evolving-hockey.com/glossary/regularized-adjusted-plus-minus/">RAPM</A> and{" "}
          <A href="https://evolving-hockey.com/glossary/goals-above-replacement/">GAR</A> write-ups, including chaining
          each season's estimate into the next as a prior; Patrick Bacon's{" "}
          <A href="https://hockeystats.com/methodology/war">WAR methodology</A>.</List.Item>
        <List.Item>Site features reviewed: <A href="https://moneypuck.com/">MoneyPuck</A> (stats tables, player pages,
          shot maps), <A href="https://jfresh.substack.com/p/player-card-explainer">JFresh's player cards</A>{" "}
          (percentiles), JFresh and Patrick Bacon's <A href="https://hockeystats.com/box-war">Box WAR</A> (single-number
          player value from small samples), <A href="https://www.hockeystatcards.com/">HockeyStatCards</A> (game pages and
          Game Score cards).
          No data or code from these sites is used.</List.Item>
        <List.Item>Data: the NHL's public web API (play-by-play, shift charts, box scores, schedules). This site isn't
          affiliated with or endorsed by the NHL or any of its teams. Team and player names are used only to identify
          them, and the site uses no league or team logos.</List.Item>
        <List.Item>Software: pandas, LightGBM, scikit-learn and SciPy for the models; React, Mantine and
          mantine-datatable for the site; hosted on Cloudflare Pages.</List.Item>
      </List>

      <Title order={2}>Limits</Title>
      <List spacing={6} size="sm">
        <List.Item>Player ratings measure on-ice expected goals, not everything a player does (penalties, faceoffs and
          passing aren't separate components), and there's no single WAR-style total yet.</List.Item>
        <List.Item>The NHL hasn't published shift charts for some games, so on-ice numbers and ratings use only the
          games that have one.</List.Item>
        <List.Item>Game predictions use each team's typical recent lineup, not confirmed lineups or starting goalies.</List.Item>
      </List>
    </Stack>
  );
}
