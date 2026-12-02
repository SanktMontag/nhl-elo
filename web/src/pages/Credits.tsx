import { Anchor, List, Stack, Text, Title } from "@mantine/core";
import { Link } from "react-router";
import type { ReactNode } from "react";

const A = ({ href, children }: { href: string; children: ReactNode }) => (
  <Anchor href={href} target="_blank" rel="noopener noreferrer" fz="inherit">{children}</Anchor>
);

export default function Credits() {
  return (
    <Stack gap="md" className="model-page" maw={1000}>
      <Title order={1}>Credits &amp; sources</Title>
      <Text>
        Who and what this site builds on, where its data comes from, and how it was made. For how the numbers are
        computed, see <Anchor component={Link} to="/model">How the model works</Anchor>.
      </Text>
      <Text size="sm" c="dimmed">
        Questions, corrections or ideas: <Anchor href="mailto:hello@greyareahockey.com" size="sm">hello@greyareahockey.com</Anchor>.
        Follow along on <Anchor href="https://x.com/greyareahockey" size="sm" target="_blank" rel="noopener noreferrer">X</Anchor>,{" "}
        <Anchor href="https://bsky.app/profile/greyareahockey.com" size="sm" target="_blank" rel="noopener noreferrer">Bluesky</Anchor>,{" "}
        <Anchor href="https://www.instagram.com/greyareahockey" size="sm" target="_blank" rel="noopener noreferrer">Instagram</Anchor>,{" "}
        <Anchor href="https://www.threads.com/@greyareahockey" size="sm" target="_blank" rel="noopener noreferrer">Threads</Anchor> and{" "}
        <Anchor href="https://www.reddit.com/user/greyareahockey" size="sm" target="_blank" rel="noopener noreferrer">Reddit</Anchor>.
      </Text>

      <Title order={2}>Built with AI assistance</Title>
      <Text>
        This project started from the author's original team ELO model. The xG model, the player ratings, the v2 team
        model and this website were built on top of it with the assistance of AI (Claude, by Anthropic): the AI wrote
        most of the new code and analysis under the author's direction, and the author decided what to build and
        approved each change before it went live. Every number is still computed by ordinary, testable code from the
        NHL's public data; no AI is involved in producing the nightly ratings.
      </Text>

      <Title order={2}>Research and work this site builds on</Title>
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
        <List.Item>Data: the NHL's public web API (play-by-play, shift charts, box scores, schedules, current rosters,
          game-sheet scratches, and each player's NHL career games, used for the rookie tag). Injury notes in game previews
          come from ESPN's unofficial public injury list, which is not a licensed or guaranteed feed and can be wrong or
          late; we show them as notes, not facts. This site isn't
          affiliated with or endorsed by the NHL or any of its teams. Team and player names are used only to identify
          them, and the site uses no league or team logos.</List.Item>
        <List.Item>Software: pandas, LightGBM, scikit-learn and SciPy for the models; React, Mantine and
          mantine-datatable for the site; resvg for the share images, set in the Barlow fonts (SIL Open Font License);
          hosted on Cloudflare Pages.</List.Item>
      </List>

    </Stack>
  );
}
