import { Anchor, SimpleGrid, Stack, Text, Title } from "@mantine/core";
import { Link } from "react-router";
import type { ReactNode } from "react";

const A = ({ href, children }: { href: string; children: ReactNode }) => (
  <Anchor href={href} target="_blank" rel="noopener noreferrer" fz="inherit">{children}</Anchor>
);

export default function CompareModels() {
  return (
    <Stack gap="md" className="model-page">
      <Title order={1}>How we compare</Title>
      <Text>
        There is a lot of good public hockey work, and ours builds on it. Different sites serve different purposes (some
        are built for scouting, some for betting, some for quick fan answers, some for research), so this page isn't a
        ranking and nothing here says one model is better or worse. It sets out, model by model, what we share and where
        our choices differ, using each model's own published pages (linked). For how well ours does, see{" "}
        <Anchor component={Link} to="/accuracy">Model accuracy</Anchor>, and for the steps behind it,{" "}
        <Anchor component={Link} to="/model">How the model works</Anchor>. The people and tools we learn from are credited on{" "}
        <Anchor component={Link} to="/credits">Credits &amp; sources</Anchor>.
      </Text>
      <SimpleGrid cols={{ base: 1, lg: 2 }} spacing="sm">
        <div key={0} className="panel" style={{ padding: "10px 12px" }}>
          <Text fw={700} ff="heading" size="lg"><A href="https://neilpaine.substack.com/p/how-my-nhl-elo-ratings-and-forecast">FiveThirtyEight NHL Elo</A> (Neil Paine)</Text>
          <Text size="xs" c="dimmed" fw={600} tt="uppercase" mt={6}>Similar</Text>
          <Text size="sm">Team Elo with a goal-margin multiplier, K = 6, partial reversion to the mean each summer, season simulations.</Text>
          <Text size="xs" c="dimmed" fw={600} tt="uppercase" mt={6}>Different here</Text>
          <Text size="sm">Their ratings run from 1917-18 and use game results only. Ours start in 2005-06, use 30 points of home ice (theirs 50), revert a third (theirs 30%), and v2 adds shot quality and lineups.</Text>
        </div>
        <div key={1} className="panel" style={{ padding: "10px 12px" }}>
          <Text fw={700} ff="heading" size="lg"><A href="https://moneypuck.com/about.htm">MoneyPuck</A> (Peter Tanner)</Text>
          <Text size="xs" c="dimmed" fw={600} tt="uppercase" mt={6}>Similar</Text>
          <Text size="sm">Gradient-boosted xG; flurry-adjusted xG; team and player xG tables; playoff odds.</Text>
          <Text size="xs" c="dimmed" fw={600} tt="uppercase" mt={6}>Different here</Text>
          <Text size="sm">MoneyPuck's xG doesn't use explicit rebound or rush variables; ours does, and corrects for rink scorekeeping. We rate players with RAPM rather than on-ice totals, and our team odds come from ELO.</Text>
        </div>
        <div key={2} className="panel" style={{ padding: "10px 12px" }}>
          <Text fw={700} ff="heading" size="lg"><A href="https://evolving-hockey.com/glossary/regularized-adjusted-plus-minus/">Evolving-Hockey</A> (Josh and Luke Younggren)</Text>
          <Text size="xs" c="dimmed" fw={600} tt="uppercase" mt={6}>Similar</Text>
          <Text size="sm">Boosted-tree xG; stint-level weighted ridge RAPM on xG for even strength and special teams.</Text>
          <Text size="xs" c="dimmed" fw={600} tt="uppercase" mt={6}>Different here</Text>
          <Text size="sm">They combine components into Goals/Wins Above Replacement (including penalties) and publish RAPM for goals and Corsi too; we stop at xG-based ratings with their uncertainty, and have no WAR yet.</Text>
        </div>
        <div key={3} className="panel" style={{ padding: "10px 12px" }}>
          <Text fw={700} ff="heading" size="lg"><A href="https://hockeystats.com/methodology/war">HockeyStats.com</A> (Patrick Bacon / TopDownHockey, JFresh)</Text>
          <Text size="xs" c="dimmed" fw={600} tt="uppercase" mt={6}>Similar</Text>
          <Text size="sm">RAPM informed by prior estimates; finishing as goals above expected; player cards with percentiles.</Text>
          <Text size="xs" c="dimmed" fw={600} tt="uppercase" mt={6}>Different here</Text>
          <Text size="sm">Their WAR and cards use weighted multi-season averages; our 5v5 and special-teams Impact numbers are this season's fit starting from last season's, and goaltending/finishing pool every season since 2021-22.</Text>
        </div>
        <div key={4} className="panel" style={{ padding: "10px 12px" }}>
          <Text fw={700} ff="heading" size="lg"><A href="https://hockeystats.com/methodology/box-war">Box WAR</A> (HockeyStats.com, 2026)</Text>
          <Text size="xs" c="dimmed" fw={600} tt="uppercase" mt={6}>Similar</Text>
          <Text size="sm">Credits players for on-ice expected goals for and against, adjusted for teammates, competition and usage.</Text>
          <Text size="xs" c="dimmed" fw={600} tt="uppercase" mt={6}>Different here</Text>
          <Text size="sm">Box WAR also uses NHL EDGE tracking and hand-tracked passing data, includes penalties, and is built to rate small samples down to a single game. We use play-by-play and shift charts only, and rate over a season.</Text>
        </div>
        <div key={5} className="panel" style={{ padding: "10px 12px" }}>
          <Text fw={700} ff="heading" size="lg"><A href="https://hockeygamebot.com/methodology">Hockey Game Bot</A> (HockeyGameBot)</Text>
          <Text size="xs" c="dimmed" fw={600} tt="uppercase" mt={6}>Similar</Text>
          <Text size="sm">Gradient-boosted xG with separate models for even strength, power play, penalty kill and empty net; ridge-regression RAPM for even-strength impact; a WAR-style value above replacement; flags for small samples; per-season CSVs; credit to the public work it builds on.</Text>
          <Text size="xs" c="dimmed" fw={600} tt="uppercase" mt={6}>Different here</Text>
          <Text size="sm">Their Talent score blends the current season with up to three earlier ones, weighted toward recent; our player ratings are this season's fit starting from last season's, with goaltending and finishing pooled since 2021-22. They flag small samples and shrink toward average; we show a range on each rating. They add live goal win-probability swings, line and pair tables and video; we add team ELO, season odds and lineup-adjusted game previews. Their win-probability model isn't described on the pages we read, so we don't compare it.</Text>
        </div>
        <div key={6} className="panel" style={{ padding: "10px 12px" }}>
          <Text fw={700} ff="heading" size="lg"><A href="https://www.hockeyalchemy.com/methodology">Hockey Alchemy</A></Text>
          <Text size="xs" c="dimmed" fw={600} tt="uppercase" mt={6}>Similar</Text>
          <Text size="sm">Boosted-tree xG split by game situation, trained on public NHL play-by-play and shift data; ridge-regression RAPM on 5-on-5 stretches, each season starting from a shrunken version of the last; goalies rated on goals saved above expected.</Text>
          <Text size="xs" c="dimmed" fw={600} tt="uppercase" mt={6}>Different here</Text>
          <Text size="sm">They sum components into GAR and WAR against a replacement level set near the bottom 15 to 20 percent of the league, and add NHL EDGE tracking and hand-tracked data. Our player rating (pELO) adds the parts too but against an average player, and shows a range for each; their page reports year-over-year repeatability instead. They publish power rankings and ranked graphics; we publish team ELO, season odds and game previews.</Text>
        </div>
      </SimpleGrid>
      <Text size="xs" c="dimmed">
        Descriptions of other models come from their published methodology pages, linked above, as of November and December 2026;
        they may have changed since. Corrections are welcome: hello@greyareahockey.com.
      </Text>
    </Stack>
  );
}
