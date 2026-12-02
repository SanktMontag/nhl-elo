import { Anchor, List, Stack, Table, Text, Timeline, Title } from "@mantine/core";
import { Link } from "react-router";
import type { ReactNode } from "react";

const A = ({ href, children }: { href: string; children: ReactNode }) => (
  <Anchor href={href} target="_blank" rel="noopener noreferrer" fz="inherit">{children}</Anchor>
);

/** A formula on its own line. */
const F = ({ children }: { children: ReactNode }) => <div className="formula">{children}</div>;

const TOC = [
  ["nightly", "What happens every night, step by step"],
  ["xg", "Expected goals"],
  ["players", "Player ratings"],
  ["elo", "How the team ratings (ELO) work"],
  ["sim", "How the season simulation works"],
  ["preview", "Game previews: injuries, call-ups and projected lineups"],
  ["awards", "Award watch"],
  ["compare", "Compared with other public models"],
  ["limits", "Limits"],
];

export default function Model() {
  return (
    <Stack gap="md" className="model-page" maw={1000}>
      <Title order={1}>How the model works</Title>
      <Text>
        Everything on this site comes from one chain of steps that reruns every night: from the NHL's public play-by-play
        to shot values, player ratings, team ratings and 10,000 simulated seasons. This page walks through each step in
        the order it runs, with the actual formulas and settings, and a worked example from a real game. The research
        and tools it builds on, and how AI was used to build it, are on{" "}
        <Anchor component={Link} to="/credits">Credits &amp; sources</Anchor>.
      </Text>
      <nav aria-label="On this page" className="toc">
        <Text size="sm" fw={600} mb={4}>On this page</Text>
        <List size="sm" spacing={2}>
          {TOC.map(([id, label]) => <List.Item key={id}><Anchor href={`#${id}`} size="sm">{label}</Anchor></List.Item>)}
        </List>
      </nav>

      {/* ------------------------------------------------------------------ nightly */}
      <Title order={2} id="nightly">What happens every night, step by step</Title>
      <Text>
        A scheduled job runs early each morning (Pacific time). Each step uses only what the steps before it produced,
        and finished seasons are cached, so a normal night takes a few minutes.
      </Text>
      <Timeline active={11} bulletSize={22} lineWidth={2} className="steps">
        <Timeline.Item bullet={1} title="Fetch the schedule and results">
          <Text size="sm">Every regular-season and playoff game since 2005-06 from the NHL's public API: date, teams, final
            score and whether it ended in regulation, overtime or a shootout. Utah's rating continues Arizona's; the 2020
            bubble playoffs count as neutral ice.</Text>
        </Timeline.Item>
        <Timeline.Item bullet={2} title="Turn play-by-play into shots">
          <Text size="sm">Every shot attempt since 2009-10 (the first season with shot coordinates): where it was taken,
            the shot type, the strength state (even, power play, shorthanded, empty net) and what happened just before it.
            Coordinates are rotated so every shot attacks the same net.</Text>
        </Timeline.Item>
        <Timeline.Item bullet={3} title="Correct each rink's scorekeeper">
          <Text size="sm">Some arenas record shots closer to the net than others. Road teams are a fair sample of the
            league, so at each rink their shot distances are mapped onto the distances road teams record everywhere else
            that season, and both teams' shots are adjusted.</Text>
        </Timeline.Item>
        <Timeline.Item bullet={4} title="Score every shot (expected goals)">
          <Text size="sm">A model trained only on earlier seasons gives each unblocked shot its chance of becoming a
            goal. <Anchor href="#xg" size="sm">Details below.</Anchor></Text>
        </Timeline.Item>
        <Timeline.Item bullet={5} title="Read the shift charts">
          <Text size="sm">Who was on the ice every second. This gives each player's ice time at 5-on-5, on the power play
            and on the penalty kill, his on-ice numbers, and the "stints" the player ratings are fitted on.</Text>
        </Timeline.Item>
        <Timeline.Item bullet={6} title="Rate the players">
          <Text size="sm">5v5, power-play and penalty-kill ratings (RAPM), finishing and goaltending.{" "}
            <Anchor href="#players" size="sm">Details below.</Anchor></Text>
        </Timeline.Item>
        <Timeline.Item bullet={7} title="Rate each game's lineups">
          <Text size="sm">For every game, the strength of each team's dressed lineup and starting goalie, from player
            ratings fitted only on games before that one.</Text>
        </Timeline.Item>
        <Timeline.Item bullet={8} title="Replay every game for the team ratings">
          <Text size="sm">The ELO ratings are rebuilt from 2005-06 to last night, one game at a time.{" "}
            <Anchor href="#elo" size="sm">Details below.</Anchor></Text>
        </Timeline.Item>
        <Timeline.Item bullet={9} title="Simulate the rest of the season 10,000 times">
          <Text size="sm">Playoff, division and Cup odds, projected points, and the weekly odds history.{" "}
            <Anchor href="#sim" size="sm">Details below.</Anchor></Text>
        </Timeline.Item>
        <Timeline.Item bullet={10} title="Check injuries and call-ups">
          <Text size="sm">Each team's current NHL roster is compared with the last one saved, the game sheets' healthy
            scratches are read, and an unofficial public injury list (ESPN's) adds who is hurt. This feeds only the game
            previews, not the ratings, and a failure here never stops the night.{" "}
            <Anchor href="#preview" size="sm">Details below.</Anchor></Text>
        </Timeline.Item>
        <Timeline.Item bullet={11} title="Export the tables">
          <Text size="sm">Season and per-game player rows, ratings with their standard errors, deployment context and
            per-game shot files.</Text>
        </Timeline.Item>
        <Timeline.Item bullet={12} title="Publish">
          <Text size="sm">The results are saved and the site is rebuilt with them. Your browser only reads those files:
            it does the sorting, filtering, front-page summaries and the confidence-level colours.</Text>
        </Timeline.Item>
      </Timeline>

      {/* ------------------------------------------------------------------ xG */}
      <Title order={2} id="xg">Expected goals</Title>
      <Text>
        A shot's expected goals (xG) is the chance an average shooter scores on an average goalie from that situation.
        It knows nothing about who shot or who was in net; that's what lets it measure players afterwards.
      </Text>
      <List spacing={6} size="sm">
        <List.Item><b>What it looks at.</b> Distance (rink-corrected) and angle, shot type, whether the shooter is on his
          off wing, the score, period and time, skaters on each side, and the event before the shot: its type, team,
          distance and how long before. From those: rebounds (an unblocked shot by the same team within 3 seconds, and how
          far the angle changed), rushes (the previous event in the neutral or defensive zone within 4 seconds) and shots
          off a turnover (within 5 seconds).</List.Item>
        <List.Item><b>The model.</b> A gradient-boosted tree model (LightGBM), one per strength state: even strength,
          power play, shorthanded and empty net.</List.Item>
        <List.Item><b>Always out of sample.</b> Each season is scored by models trained on the five seasons before it,
          with recent seasons weighted more (each step back counts 0.7 as much) because the NHL's recording keeps
          changing. The model never sees the season it's scoring.</List.Item>
        <List.Item><b>How good it is.</b> At 5-on-5 this season it ranks a goal above a non-goal 79% of the time (AUC
          0.785), against 75% for a simple logistic regression on a handful of features.</List.Item>
        <List.Item><b>Flurries.</b> When one team takes several shots in quick succession (each within 3 seconds, no
          stoppage), they can't all score. Shot n is worth its xG times the chance the earlier ones all missed, so the
          flurry adds up to at most one goal:
          <F>flurry xG of shot n = xGₙ × (1 − xG₁) × (1 − xG₂) × … × (1 − xGₙ₋₁)</F>
          Team and on-ice xG use the flurry-adjusted values; a shooter's own ixG uses the raw ones.</List.Item>
      </List>

      {/* ------------------------------------------------------------------ players */}
      <Title order={2} id="players">Player ratings</Title>
      <Text>
        Raw on-ice numbers credit a player with everything that happens while he's out there, including his linemates,
        his opponents and where his shifts start. The ratings separate those.
      </Text>
      <List spacing={6} size="sm">
        <List.Item><b>Stints.</b> A stint is a stretch of 5-on-5 with no change of players, score or faceoff. Each stint
          gives two rows, one with each team on offence: the offence's flurry-adjusted xG per 60 minutes, weighted by the
          stint's length.</List.Item>
        <List.Item><b>The regression (RAPM).</b> Each row is explained as
          <F>xG per 60 = average + Σ offence ratings of the 5 attackers + Σ defence ratings of the 5 defenders + home ice + score state + zone start</F>
          and fitted by weighted ridge regression. Ridge pulls every rating toward a starting point, so a player with few
          minutes stays near it. That starting point is his estimate from the season before (×0.75), or zero for a
          newcomer, so each season starts from what was already known and this season's games move it.</List.Item>
        <List.Item><b>Special teams.</b> The same on 5-on-4 stints: power-play skaters on offence against penalty
          killers on defence.</List.Item>
        <List.Item><b>Finishing.</b> Goals per expected goal on a player's own shots since 2021-22, with older seasons
          counting 0.8 as much per year, pulled toward 1.00× until the evidence is strong:
          <F>finishing = (50 + goals) ÷ (50 + ixG)</F>
          The 50 means it takes about 50 expected goals of shots before his own record counts as much as the league
          average.</List.Item>
        <List.Item><b>Goaltending.</b> The same idea for goals allowed per expected goal faced, with a much heavier pull
          (500 expected goals faced), because save results are noisier, with every season since 2021-22 counting
          equally. Weighting recent seasons more was tested (Nov 2026) and predicted the next season's goals allowed
          worse at every setting, so the seasons stay equal.</List.Item>
        <List.Item><b>Hot goalies.</b> We also tested, game by game since 2022-23, whether a goalie's last 5, 10 or 20
          games, back-to-backs, rest, recent workload or age predict his next game once his talent is known. None did: a
          goalie coming off a hot 10-game run is expected to allow about 0.06% fewer goals, which is nothing, and letting
          talent follow recent games made predictions worse. Hot and cold runs are real results but mostly luck, so they
          don't move his rating. Goalie pages show each 10-game run against what luck alone produces for an average
          goalie facing the same shots.</List.Item>
        <List.Item><b>pELO, one number per player.</b> The parts add up to goals above an average player this season:
          <F>goals = 5v5 rating × 5v5 min ÷ 60 + PP rating × PP min ÷ 60 + PK rating × PK min ÷ 60 + (finishing − 1) × ixG</F>
          (for goalies, goals saved per 100 expected goals × the expected goals he faced). Per game, that is his share of
          the lineup strength the team model uses below, and the model moves a game's log-odds by 0.8 per goal of lineup
          edge, which is 139 ELO points. So
          <F>pELO = goals above average per game × 139</F>
          is his share of his team's ELO rating, which is centred at 1500: an otherwise average team with him in place of
          an average player would rate about 1500 + his pELO. Its range combines the parts' standard errors, and like
          everything else it's coloured only when the range excludes 0; this early in a season most players are grey.</List.Item>
        <List.Item><b>Standard errors.</b> Every rating comes with one, which is where the ± and the colours come from.{" "}
          <Anchor component={Link} to="/about" size="sm">About the numbers</Anchor> explains how to read them.</List.Item>
      </List>

      {/* ------------------------------------------------------------------ ELO */}
      <Title order={2} id="elo">How the team ratings (ELO) work</Title>
      <Text>
        Every team has one number. 1500 is average. Before each game the ratings give each side a win chance; after it,
        the winner takes points from the loser, more when the result was a surprise.
      </Text>

      <Title order={3}>1. The win chance before the game</Title>
      <F>E = 1 ÷ (1 + 10^(−(home rating + 30 − away rating) ÷ 400))</F>
      <Text size="sm">
        The 30 points are home ice (none at a neutral site). How a rating gap turns into a win chance:
      </Text>
      <Table.ScrollContainer minWidth={360}>
        <Table withTableBorder verticalSpacing={4} fz="sm" maw={460}>
          <Table.Thead><Table.Tr><Table.Th>Rating edge</Table.Th><Table.Th ta="right">Neutral ice</Table.Th><Table.Th ta="right">At home</Table.Th></Table.Tr></Table.Thead>
          <Table.Tbody>
            {[[0, 50.0, 54.3], [50, 57.1, 61.3], [100, 64.0, 67.9], [200, 76.0, 79.0], [300, 84.9, 87.0]].map(([g, n, h]) => (
              <Table.Tr key={g}><Table.Td className="num">{g === 0 ? "Even" : `+${g}`}</Table.Td>
                <Table.Td ta="right" className="num">{n.toFixed(1)}%</Table.Td><Table.Td ta="right" className="num">{h.toFixed(1)}%</Table.Td></Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      <Text size="sm">
        <b>Lineups.</b> Since 2025-26 the chance also accounts for who is actually dressed. Each lineup's strength, L, is
        in goals per game against an average lineup: the skaters' 5v5, power-play and penalty-kill ratings times their
        expected ice time, plus their finishing times their expected shots, plus the starting goalie. The gap shifts the
        win chance on the log-odds scale:
      </Text>
      <F>E′ = 1 ÷ (1 + e^−(ln(E ÷ (1 − E)) + 0.8 × (L home − L away)))</F>
      <Text size="sm">
        A quarter of a goal per game better on paper turns an even game into about 55–45. In 2025-26 every team's rating
        was reset to 1500, so from then on the team rating holds only what the lineup doesn't explain: coaching, system,
        depth, and everything the player ratings miss.
      </Text>

      <Title order={3}>2. The update after the game</Title>
      <F>change for the home team = K × [ 0.4 × G × (S − E) + 0.6 × (X − E) ]</F>
      <List spacing={6} size="sm">
        <List.Item><b>S, the result:</b> 1 for a regulation win, 0.75 for an overtime or shootout win, 0.25 for an
          overtime or shootout loss, 0 for a regulation loss. Extra-time results count for less because they're closer to
          a coin flip.</List.Item>
        <List.Item><b>X, how the shots went:</b> the home side's share of the game's flurry-adjusted xG, sharpened so it
          sits on the same scale as a win chance:
          <F>X = xG home^4.5 ÷ (xG home^4.5 + xG away^4.5)</F>
          60% of the update comes from X and 40% from the result: shots predict future games better than final
          scores do.</List.Item>
        <List.Item><b>G, the margin:</b> bigger wins move ratings more, but a heavy favourite winning big is expected, so
          it's damped:
          <F>G = ln(goal margin + 1) × 2.2 ÷ (0.001 × the winner's rating edge + 2.2)</F></List.Item>
        <List.Item><b>K, the speed:</b> 6 rating points per unit of surprise since lineups came in (12 before, when the
          team rating had to carry the players too).</List.Item>
        <List.Item><b>Every summer</b> each rating is pulled a third of the way back toward 1500: rosters turn over and
          last season only partly carries on.</List.Item>
      </List>

      <Title order={3}>A real game: Edmonton 3, Seattle 2 (OT), Nov 28</Title>
      <Table withTableBorder verticalSpacing={4} fz="sm" maw={720}>
        <Table.Tbody>
          <Table.Tr><Table.Td w={220}>Ratings before</Table.Td><Table.Td>SEA 1488 (home), EDM 1500</Table.Td></Table.Tr>
          <Table.Tr><Table.Td>Ratings alone</Table.Td><Table.Td>1488 + 30 − 1500 = +18 for Seattle → E = 52.6%</Table.Td></Table.Tr>
          <Table.Tr><Table.Td>Lineups</Table.Td><Table.Td>Edmonton's dressed lineup was 0.53 goals per game stronger → E′ = 42.0% for Seattle</Table.Td></Table.Tr>
          <Table.Tr><Table.Td>Result</Table.Td><Table.Td>Overtime loss → S = 0.25; one-goal margin → G = 0.70</Table.Td></Table.Tr>
          <Table.Tr><Table.Td>Shots</Table.Td><Table.Td>xG 3.14 to 3.85 → X = 3.14^4.5 ÷ (3.14^4.5 + 3.85^4.5) = 28.6%</Table.Td></Table.Tr>
          <Table.Tr><Table.Td>Change</Table.Td><Table.Td>6 × [0.4 × 0.70 × (0.25 − 0.42) + 0.6 × (0.286 − 0.42)] = −0.8 for Seattle, +0.8 for Edmonton</Table.Td></Table.Tr>
        </Table.Tbody>
      </Table>
      <Text size="sm">
        Seattle was expected to lose, lost in overtime and was outchanced, so its rating barely moved. Even a regulation
        win on the same shots would have gained it only about half a point, because 60% of the update follows the shots.
      </Text>

      <Title order={3}>Why these numbers</Title>
      <Text size="sm">
        Each setting was chosen by replaying every game since 2010-11 and keeping what predicted the next game best
        (log-loss, lower is better). Results only: 0.6729. Adding shots: 0.6709. This season with lineups: 0.660, picking
        the winner 60% of the time. The best settings sit on a flat plateau (nearby values do almost as well), which is a
        sign they aren't overfitted. The <Anchor component={Link} to="/accuracy" size="sm">model accuracy</Anchor> page
        tracks how the predictions hold up.
      </Text>

      {/* ------------------------------------------------------------------ simulation */}
      <Title order={2} id="sim">How the season simulation works</Title>
      <Text>
        The odds on the <Anchor component={Link} to="/outlook">Season outlook</Anchor> page come from playing the rest of
        the season 10,000 times and counting what happens.
      </Text>
      <Timeline active={6} bulletSize={22} lineWidth={2} className="steps">
        <Timeline.Item bullet={1} title="Start from today">
          <Text size="sm">Current standings (points, wins, regulation wins, goal differential), current ratings, and every
            game still on the schedule.</Text>
        </Timeline.Item>
        <Timeline.Item bullet={2} title="Play each remaining game">
          <Text size="sm">The home side's win chance comes from the ratings, home ice, and each team's typical lineup (its
            average lineup strength over its last 10 games, since the real lineups aren't known yet). A random draw decides
            the winner. 22% of games go past regulation (the loser gets a point), and a third of those reach a shootout.
            A regulation margin is drawn from real games since 2015-16, so goal differential builds up realistically.</Text>
        </Timeline.Item>
        <Timeline.Item bullet={3} title="Let the ratings move">
          <Text size="sm">After every simulated game both ratings update by the result part of the formula above (simulated
            games have no shots). A team that goes on a simulated streak gets stronger in that run, as real teams'
            ratings would, which widens the range of outcomes honestly.</Text>
        </Timeline.Item>
        <Timeline.Item bullet={4} title="Build the standings">
          <Text size="sm">NHL tiebreakers: points, then regulation wins, regulation plus overtime wins, wins and goal
            differential; head-to-head is left out and any remaining tie is random.</Text>
        </Timeline.Item>
        <Timeline.Item bullet={5} title="Play the playoffs">
          <Text size="sm">The top three in each division plus two wild cards per conference, bracketed the NHL's way.
            Best-of-seven series with home ice to the team with more points (games 1, 2, 5 and 7); playoff overtime has no
            shootouts.</Text>
        </Timeline.Item>
        <Timeline.Item bullet={6} title="Repeat and count">
          <Text size="sm">Ten thousand runs, with a fixed random seed so a rerun on the same data gives the same answer.
            A team that makes the playoffs in 6,800 of them shows 68%. Projected points are the average final total, and
            the 80% range is where 8 in 10 runs finished.</Text>
        </Timeline.Item>
      </Timeline>
      <List spacing={6} size="sm">
        <List.Item><b>How exact.</b> With 10,000 runs the random wobble in any percentage is under one point. The bigger
          uncertainty is the ratings themselves: the odds assume they're right on average.</List.Item>
        <List.Item><b>What it doesn't know.</b> The simulation uses typical lineups, so injuries and trades only show up
          as lineups change; it doesn't know about future roster moves, and it treats every remaining game as
          independent apart from the rating drift. The game previews below do take announced injuries and call-ups into
          account, for the next game only.</List.Item>
        <List.Item><b>Checked against history.</b> The same simulation, run as of opening night, US Thanksgiving,
          Christmas, the All-Star break and the trade deadline in every season since 2013-14 (each using only games
          before that date), is compared with what happened on the{" "}
          <Anchor component={Link} to="/accuracy" size="sm">model accuracy</Anchor> page.</List.Item>
      </List>

      <Title order={2} id="preview">Game previews: injuries, call-ups and projected lineups</Title>
      <Text>
        The win chances shown for upcoming games on the <Anchor component={Link} to="/games">Games</Anchor> page, and on
        the game preview cards, use projected lineups. They are a rough estimate: lineups aren't confirmed until close
        to puck drop, and the season simulation above does not use any of this.
      </Text>
      <List spacing={6} size="sm">
        <List.Item><b>Who is out.</b> A regular who dressed in the team's last game and isn't on its current roster is
          off the roster. One who is on the roster but not playing is either a healthy scratch (the NHL's game sheet lists
          these) or, if he isn't listed, injured, on IR or away, shown as "likely injured". An unofficial public injury
          list (ESPN's) names who is hurt and adds day-to-day and long-term notes; where it disagrees with the inference,
          it wins. If that list can't be read, last night's injury notes are kept.</List.Item>
        <List.Item><b>Who came in.</b> A player on tonight's roster who wasn't there last night is a call-up. We also keep
          a recall for a week so he still shows on a preview after he has played.</List.Item>
        <List.Item><b>Projected lineup.</b> Last game's lineup, minus the players out, plus the call-ups.</List.Item>
        <List.Item><b>Lineup effect.</b> The model's own pre-game chance assumes the team's average lineup over its last 10
          games. The effect is the difference, in ELO points:
          <F>effect = Σ pELO × (1 if in tonight's lineup − share of the last 10 games he dressed in)</F>
          Its range combines the pELO ranges of the players who changed (plus the spread among replacement players,
          below), and it is coloured only when the range excludes 0.</List.Item>
        <List.Item><b>Projected win chance.</b> The home side's log-odds move by the difference of the two effects, on
          the same scale as the team model (139 ELO points per goal, with the 0.8 lineup weight):
          <F>projected chance = logistic( logit(model chance) + (home effect − away effect) × ln 10 ÷ 400 )</F></List.Item>
        <List.Item><b>Call-ups are valued at replacement level, blended by games played.</b> A new player has little
          to rate him by, and the average depth player is worse than an average player, so a call-up doesn't count as
          average. His value is
          <F>value = w × his own pELO + (1 − w) × replacement level,   w = games ÷ (games + 20)</F>
          where games are his NHL games this season. With none the weight is 0, at 1 game 5%, at 4 games 17%, at 20 games
          half, at 60 games three quarters. Replacement level is the average pELO of the bottom 10% of the league's
          forwards (with 10+ games), defencemen (10+) and goalies (4+ games), each position group on its own, recalculated
          every night. The goalie figure rests on only a handful of players, so it is the noisiest. Minutes aren't
          modelled: a call-up gets the typical depth player's share of ice time.</List.Item>
        <List.Item><b>Rookies.</b> The R tag and Rookies filter on the Skaters and Goalies pages follow the NHL's Calder
          Trophy rule: the player isn't 26 by September 15 of the season's start year, has fewer than 25 NHL games in any
          earlier season, and fewer than 6 games in each of any two earlier seasons. Only NHL regular-season games count,
          taken from each player's NHL career record.</List.Item>
      </List>

      <Title order={2} id="awards">Award watch</Title>
      <Text>
        The <Anchor component={Link} to="/awards">Award watch</Anchor> page ranks players for five trophies using the same
        ratings as pELO, in total goals this season rather than per game, each with its standard error. Hart: every skater
        and goalie. Norris: defencemen. Selke: forwards, on defence only (5v5 defence rating × 5v5 minutes, plus the
        penalty kill). Vezina: goalies' goals saved above an average goalie. Calder: rookies by the NHL's rule (see above),
        skaters and goalies together. A player's chance is the share of 20,000 simulated seasons in which he comes out on
        top when every candidate's value is drawn from his own range (normal, mean ± standard error), with a fixed seed so
        a reload gives the same numbers. It is the model's on-ice view, not a forecast of the vote; early in the season the
        ratings are noisy and most races are wide open. Skaters need about 8 minutes a game and goalies 5 games' worth of
        ice time, and players whose rating has no margin yet are left out.
      </Text>

      <Title order={2} id="compare">Compared with other public models</Title>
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

      <Title order={2} id="limits">Limits</Title>
      <List spacing={6} size="sm">
        <List.Item>Player ratings measure on-ice expected goals, not everything a player does (penalties, faceoffs and
          passing aren't separate components). pELO adds the parts into one number, but against an average player, not a
          replacement-level one (the previews use replacement level only for call-ups).</List.Item>
        <List.Item>The NHL hasn't published shift charts for some games, so on-ice numbers and ratings use only the
          games that have one.</List.Item>
        <List.Item>The season simulation and the model's own game predictions use each team's typical recent lineup, not
          confirmed lineups or starting goalies. Game previews adjust for announced injuries and call-ups, but they start
          from last game's lineup and goalie, rest on an unofficial injury list, and give call-ups an average
          replacement-level value, not a prediction of how much they play.</List.Item>
      </List>
    </Stack>
  );
}
