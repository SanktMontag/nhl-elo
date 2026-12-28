import { Anchor, List, Stack, Table, Text, Timeline, Title } from "@mantine/core";
import { Link, useLocation, useParams } from "react-router";
import { useEffect, type ReactNode } from "react";
import { loadCsv, useLoad } from "../data";
import { Answer } from "../components/Answer";
import { FoldSections, type Fold } from "../components/FoldSections";
import { Explainers } from "../components/Explainers";
import { SectionLink } from "../components/SectionLink";
import { MODEL_SECTIONS } from "../lib/modelSections";
import { pregame, type SeasonAccuracy } from "../lib/overview";

/** A formula on its own line. */
const F = ({ children }: { children: ReactNode }) => <div className="formula">{children}</div>;

/** A heading inside a section, with its own link. List it in lib/modelSections.ts too. */
const Sub = ({ id, children }: { id: string; children: string }) => (
  <Title order={3} id={id}><span>{children}</span><SectionLink to={`/model/${id}`} title={children} /></Title>
);

export default function Model() {
  // /model/finishing, or the older /model#finishing (also links within the page), opens that fold, then scrolls to the
  // heading once it's drawn
  const { hash } = useLocation(), { section } = useParams();
  const at = MODEL_SECTIONS.find((s) => s.id === (hash.slice(1) || section?.toLowerCase()));
  const want = at?.id, fold = at?.in ?? want;
  const initial = fold ? [fold] : [];
  useEffect(() => { if (want) setTimeout(() => (document.getElementById(want) ?? document.getElementById(`fold-${fold}`))?.scrollIntoView(), 80); }, [want]);
  // the latest season's scores, kept current by the nightly run; the sentence is left out until (or unless) they load
  const acc = useLoad("model-accuracy", () => loadCsv<SeasonAccuracy>("elo_accuracy.csv"));
  const cur = acc.data?.[acc.data.length - 1];
  const folds: Fold[] = [
    { id: "nightly", title: "What happens every night, step by step", hint: "Twelve steps, three runs overnight", body: (
      <>
      <Text>
        A scheduled job runs three times overnight (about 1:53, 3:23 and 6:53 am Pacific): the first catches most of the
        night's games, the later two pick up anything the NHL published late. A run with nothing new changes nothing. Each
        step uses only what the steps before it produced, and finished seasons are cached, so a normal run takes a few
        minutes.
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
            Coordinates are rotated so every shot attacks the same net. That is 18 seasons of shots, 2009-10 to now.</Text>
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
            and on the penalty kill, his on-ice numbers, and the "stints" the player ratings are fitted on. Shift charts are used from 2024-25 on, and
            the player ratings are published from 2025-26; finishing and goaltending use shot results from 2021-22.</Text>
        </Timeline.Item>
        <Timeline.Item bullet={6} title="Rate the players">
          <Text size="sm">5v5, power-play and penalty-kill Impact (RAPM ratings), finishing and goaltending.{" "}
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
            scratches are read, and an unofficial public injury list (ESPN's) adds who is hurt. Injured players come out of
            the expected lineup behind the projections for upcoming games, and all of it feeds the game previews. It never
            touches the ratings or the scoring of games already played. Each night's projections, injury notes and scratches
            are also saved with their date, so we can check them against what happened. A failure here never stops the run.{" "}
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

      </>
    ) },
    { id: "xg", title: "Expected goals", hint: "Each shot's chance to score, from where and how it was taken", body: (
      <>
      <Text>
        A shot's expected goals (xG) is the chance an average shooter scores on an average goalie from that situation.
        It knows nothing about who shot or who was in net; that's what lets it measure players afterwards.
      </Text>
      <Explainers of={["xg", "call"]} />
      <List spacing={6} size="sm">
        <List.Item><b>What it looks at.</b> Distance (rink-corrected) and angle, shot type, whether the shooter is on his
          off wing, the score, period and time, skaters on each side, and the event before the shot: its type, team,
          distance, how far the puck moved side to side and how long before. From those: rebounds (an unblocked shot by the same team within 3 seconds, and how
          far the angle changed), rushes (the previous event in the neutral or defensive zone within 4 seconds) and shots
          off a turnover (within 5 seconds). A snap or wrist label is read against how often that rink's scorer says "snap",
          because rinks differ a lot. Scorers call more shots tips every year, so tips are adjusted to how often they have
          scored lately.</List.Item>
        <List.Item><b>The model.</b> A gradient-boosted tree model (LightGBM), one per strength state: even strength,
          power play, shorthanded and empty net.</List.Item>
        <List.Item><b>Always out of sample.</b> Each season is scored by models trained on the five seasons before it,
          with recent seasons weighted more (each step back counts 0.7 as much) because the NHL's recording keeps
          changing. The model never sees the season it's scoring. The first season, 2009-10, has no earlier data, so
          it is scored by a model trained on the five seasons after it.</List.Item>
        <List.Item><b>How good it is.</b> At 5-on-5 this season it ranks a goal above a non-goal 79% of the time (AUC
          0.785), against 75% for a simple logistic regression on a handful of features.</List.Item>
        <List.Item><b>Flurries.</b> When one team takes several shots in quick succession (each within 3 seconds, no
          stoppage), they can't all score. Shot n is worth its xG times the chance the earlier ones all missed, so the
          flurry adds up to at most one goal:
          <F>flurry xG of shot n = xGₙ × (1 − xG₁) × (1 − xG₂) × … × (1 − xGₙ₋₁)</F>
          Team and on-ice xG use the flurry-adjusted values; a shooter's own ixG uses the raw ones.</List.Item>
      </List>

      </>
    ) },
    { id: "players", title: "Player ratings", hint: "Impact, finishing, goaltending and pELO; a skater's usual range", body: (
      <>
      <Text>
        Raw on-ice numbers credit a player with everything that happens while he's out there, including his linemates,
        his opponents and where his shifts start. The ratings separate those.
      </Text>
      <Explainers of={["impact", "xgf", "rel"]} />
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
          average.{" "}
          <Anchor href="#finishing" size="sm">Worked example and limits below.</Anchor></List.Item>
        <List.Item><b>Goaltending.</b> The same idea for goals allowed per expected goal faced, with a much heavier pull
          (500 expected goals faced), because goalies differ less from each other than shooters do, so it takes many more
          shots to tell them apart. Every season since 2021-22 counts equally. Weighting recent seasons more was tested (Nov 2026) and predicted the next season's goals allowed
          worse at every setting, so the seasons stay equal.{" "}
          <Anchor href="#goalie-talent" size="sm">Worked example and limits below.</Anchor></List.Item>
        <List.Item><b>Goals saved above expected (GSAx).</b> Expected goals minus goals allowed, this season only, luck
          included. The xG model learns from earlier seasons, so a season can run a few percent high or low. Goalies' expected goals are
          scaled each season to match the goals allowed, which puts the average goalie at 0. Talent and pELO use the unscaled values.</List.Item>
        <List.Item><b>Hot goalies.</b> We also tested, game by game since 2022-23, whether a goalie's last 5, 10 or 20
          games, back-to-backs, rest, recent workload or age predict his next game once his talent is known. None did: a
          goalie coming off a hot 10-game run is expected to allow about 0.06% fewer goals, which is nothing, and letting
          talent follow recent games made predictions worse. Hot and cold runs are real results but mostly luck, so they
          don't move his rating. Goalie pages show each 10-game run against what luck alone produces for an average
          goalie facing the same shots.</List.Item>
        <List.Item><b>pELO, one number per player.</b> The parts add up to one number in the same points as team ELO.{" "}
          <Anchor component={Link} to="/model/pelo" size="sm">How player ELO works</Anchor></List.Item>
        <List.Item><b>Standard errors.</b> Every rating comes with one, which is where the ± and the colours come from.{" "}
          <Anchor component={Link} to="/about" size="sm">About the numbers</Anchor> explains how to read them.</List.Item>
      </List>

      <Sub id="pelo">How player ELO works</Sub>
      <Text>
        Player ELO (pELO) is what one player adds to his team, in the same points as the team's ELO rating. 0 is an average
        player. An otherwise average team, 1500, would rate about 1500 + his pELO with him in place of an average player.
      </Text>
      <Explainers of={["pelo"]} />
      <List spacing={6} size="sm">
        <List.Item><b>Add up his parts.</b> Goals above an average player this season:
          <F>goals = 5v5 Impact × 5v5 min ÷ 60 + PP Impact × PP min ÷ 60 + PK Impact × PK min ÷ 60 + (finishing − 1) × ixG</F>
          For goalies it's goals saved per 100 expected goals (talent) × the expected goals he faced ÷ 100.</List.Item>
        <List.Item><b>Put it on the ELO scale.</b> The team model moves a game's log-odds by 0.8 per goal of lineup edge, which is
          139 ELO points:
          <F>pELO = goals above average per game × 139</F></List.Item>
        <List.Item><b>Its range</b> combines the parts' standard errors. Like everything else it's coloured only when the range
          excludes 0; early in a season most players are grey.</List.Item>
        <List.Item><b>From players to a lineup.</b> Before each game the same parts are added up for everyone dressed, using the ice
          time each is expected to play, plus the starting goalie. That lineup sits on top of the team's base rating, so a different
          goalie or a missing star changes that night's win chance. A player's share on one night can differ a little from his
          season pELO.</List.Item>
        <List.Item><b>What stays with the team.</b> The team's base rating holds what the lineup doesn't explain, such as coaching and
          system. The result is judged against that night's lineup, so missing players don't drag the base down.{" "}
          <Anchor component={Link} to="/model/elo" size="sm">The full formula</Anchor></List.Item>
        <List.Item><b>What it can't tell you.</b> It measures against an average player, not a replacement, and it leaves out
          penalties and passing. It's this season's value, not a career rating.</List.Item>
      </List>

      <Sub id="finishing">How finishing works</Sub>
      <Text>
        Finishing is our estimate of how many goals a skater scores for every expected goal on his own shots. 1.10× means
        about 10% more goals than an average finisher would score on the same chances; 1.00× is average.
      </Text>
      <Explainers of={["finishing"]} />
      <List spacing={6} size="sm">
        <List.Item><b>What counts.</b> Every unblocked shot he has taken since 2021-22, at every strength, playoffs
          included. Empty-net shots, penalty shots and shootouts don't. Expected goals (xG) already covers where the shot
          came from and what kind it was, so finishing is what's left: his release, his accuracy, and luck.</List.Item>
        <List.Item><b>Older seasons count less.</b> This season counts in full, last season 0.8 as much, the one before
          0.64, and so on. Goals and xG are both discounted this way before they are added up.</List.Item>
        <List.Item><b>The formula.</b> Add 50 to each total and divide:
          <F>finishing = (50 + goals) ÷ (50 + xG)</F>
          Adding 50 to both is like starting him with 50 expected goals of exactly average shooting.</List.Item>
        <List.Item><b>How strong the pull is.</b> A regular forward's shots are worth about 20 xG in a season, so after one
          season his own record is a bit under a third of the rating. It is half at 50 xG. A regular defenceman gets
          about 6 or 7 xG a season, so his rating stays close to 1.00× for years. A new player starts at 1.00×.</List.Item>
        <List.Item><b>Example.</b> Through December 22, 2026, Leon Draisaitl had about 170 goals on 114 xG once older
          seasons are discounted, or 1.48 goals per expected goal. With the pull, (50 + 170) ÷ (50 + 114) = 1.34×.</List.Item>
        <List.Item><b>Its range.</b> The more he has shot, the narrower it gets. Its standard error is
          <F>√(50 + goals) ÷ (50 + xG)</F>
          For Draisaitl that is 0.09, so his 90% range is 1.19× to 1.49×. All of it is above 1.00×, so he shows blue. A
          player whose range includes 1.00× shows grey.</List.Item>
        <List.Item><b>Why a hot season moves it only a little.</b> A forward with no earlier record who scores 30 goals on
          20 xG gets 1.14×, not 1.50×. That is about right: the fifth of skaters with the hottest seasons scored 1.47
          goals per expected goal, then 1.12 the next season. The fifth rated highest by this formula averaged 1.13×, and
          scored 1.13 the next season (tested on 2015-16 to 2025-26, empty-net shots included).</List.Item>
        <List.Item><b>Finishing and G − ixG can disagree.</b> G − ixG is what happened this season, luck included.
          Finishing uses every season since 2021-22, so a good finisher can be having a cold year and still rate
          well.</List.Item>
        <List.Item><b>Compared with goalies.</b> It is the same method as goalie talent, below, with a tenth of the pull.
          Forwards differ in finishing much more than goalies differ in stopping shots, so a shooter's record tells us
          more, sooner.</List.Item>
        <List.Item><b>Where it's used.</b> His pELO adds (finishing − 1) times his ixG this season, per game. In the team
          model, each skater in the lineup adds (finishing − 1) times the ixG he is expected to have in a game.</List.Item>
        <List.Item><b>What it can't tell you.</b> The rating correlates only about 0.3 with a forward's results the next
          season, and under 0.1 for a defenceman, so small gaps mean little and a defenceman's number means least. The xG
          model can't see screens, shot speed or the pass before the shot, so some of what looks like finishing may be the
          chances his linemates create.</List.Item>
      </List>

      <Sub id="goalie-talent">How goalie talent works</Sub>
      <Text>
        Talent is our estimate of how many goals a goalie saves on every 100 expected goals he faces, compared with an
        average goalie. +5 means about 5 fewer goals allowed; 0 is average.
      </Text>
      <Explainers of={["talent", "gsax"]} />
      <List spacing={6} size="sm">
        <List.Item><b>What counts.</b> Every unblocked shot he has faced since 2021-22, at every strength, playoffs
          included. Shots that miss the net count, because expected goals (xG) includes the chance of missing. Empty-net
          shots, penalty shots and shootouts don't.</List.Item>
        <List.Item><b>The formula.</b> Add up his goals allowed and the xG he faced, then add 500 to each. Their ratio, q, is
          his goals allowed per expected goal:
          <F>q = (500 + goals) ÷ (500 + xG)</F>
          <F>talent = (1 − q) × 100</F>
          Adding 500 to both is like starting him with 500 expected goals of exactly average goaltending.</List.Item>
        <List.Item><b>How strong the pull is.</b> A starter faces about 140 to 165 xG in a season, so after one season his
          own record is roughly a quarter of the rating. It is half at 500 xG, after about three seasons, and two thirds
          at 1,000. A new goalie starts at 0.</List.Item>
        <List.Item><b>Example.</b> Through December 22, 2026, Igor Shesterkin had allowed 795 goals on 953.7 xG, or 16.6
          fewer per 100 than expected. With the pull, q = (500 + 795) ÷ (500 + 953.7) = 0.891, a talent of +10.9.</List.Item>
        <List.Item><b>Its range.</b> The more he has faced, the narrower it gets. Its standard error is
          <F>100 × √(500 + goals) ÷ (500 + xG)</F>
          For Shesterkin that is 2.5, so his 90% range is +6.8 to +15.0. All of it is above 0, so he shows blue. A goalie
          whose range includes 0 shows grey.</List.Item>
        <List.Item><b>Why it moves slowly.</b> A goalie with no earlier record who saves 20 goals above expected on 165 xG,
          an excellent season, gets a talent of +3.0. One season's results vary by about ±17 goals per 100 xG between
          goalies, while true talent varies by only about ±3, so most of a single season is luck.</List.Item>
        <List.Item><b>Talent and GSAx can disagree.</b> GSAx is what happened this season, luck included. Talent uses every
          season since 2021-22, so a goalie can be having a poor year and still rate well.</List.Item>
        <List.Item><b>Where it's used.</b> His pELO is talent times the xG he has faced this season, per game. In the team
          model, the starting goalie adds talent ÷ 100 times the xG an average team allows in a game, about 3. A +5 goalie
          is therefore worth about 0.15 goals a game, or 20 ELO points.</List.Item>
        <List.Item><b>Older seasons.</b> The open dots on a goalie's rating chart use the same formula on the five seasons up
          to that point, regular season only, so they can differ a little from the current rating.</List.Item>
        <List.Item><b>What it can't tell you.</b> Even pooled over three seasons and pulled toward average, past results
          correlate only about 0.2 with the next season's, so small gaps between goalies mean little. The xG model can't
          see screens or shot speed, so some of what looks like talent may be the shots his team allows. Our tests
          disagree on how well a goalie's record follows him to a new team. The rating has no adjustment for team or
          age.</List.Item>
      </List>

      <Sub id="roles">Roles: how they were found and how they are assigned</Sub>
      <Text>
        A role is a label for how a skater is used, not a rating of how good he is. The roles come from grouping skaters
        by similarity, and a player's label is the group he sits closest to.
      </Text>
      <Explainers of={["roles", "shape"]} />
      <List spacing={6} size="sm">
        <List.Item><b>Who is grouped.</b> Skaters with at least 400 minutes of 5-on-5 in a season (150 in the season in
          progress), from 2016-17 on, leaving out 2020-21. Forwards and defencemen are grouped separately.</List.Item>
        <List.Item><b>What is compared.</b> How he is used and what he produces: line slot, power-play
          and penalty-kill games, offensive-zone starts, shot attempts, expected goals and points per 60, how far out his
          shots come from and, for forwards, how many are close, hits, blocks, giveaways, takeaways and penalties drawn
          and taken per 60, plus faceoffs per 60 for forwards. That is 16 measures for forwards and 14 for defencemen.
          Rates from few minutes are pulled toward the league average, extremes are clipped, and every measure is
          compared within its own season so league-wide drift (for example, how giveaways were counted) doesn't move
          anyone.</List.Item>
        <List.Item><b>Finding the groups.</b> The skaters are grouped by k-means clustering into six forward groups and five
          defence groups. The groups blend into each other (they are a continuum, not separate boxes), but they hold
          up: refitting without giveaways and takeaways kept 93% of forward labels and 94% of defence labels.</List.Item>
        <List.Item><b>Naming them.</b> Each group is named by rule from its average profile, so the name follows what its
          members do: High-volume scorer, Slot scorer, Two-way forward, Perimeter depth forward, Defensive checker and 4th-line
          grinder for forwards; Offensive star D, Two-way workhorse, Puck-moving 2nd pair, Shutdown D and Physical
          stay-at-home for defence.</List.Item>
        <List.Item><b>Assigning a player.</b> The group centres were fitted once, on seasons before 2026-27. Each skater
          season is measured the same way and gets the role of the nearest centre. So a role belongs to a player's season,
          not to the player: it reads "best-fit" because a player near a border could fit a neighbouring role, and this
          season's label can change as games are played.</List.Item>
        <List.Item><b>How steady they are.</b> About two thirds of skaters, 68% of forwards and 67% of defencemen, get the same role
          next season (chance would be 17% and 21%). Usage measures repeat well; results such as points per 60 repeat much less.</List.Item>
        <List.Item><b>What roles don't show.</b> They don't rank players and they aren't a prediction of any one game; they
          describe how a player is used and how a roster is put together.</List.Item>
      </List>

      <Sub id="usual">A skater's usual range</Sub>
      <Text>
        Game pages and cards also ask a smaller question: was this night, or this stretch, unusual for him? The measure is
        his team's 5-on-5 expected goals for minus against while he was on the ice. It is raw, so linemates and opponents
        are in it.
      </Text>
      <Explainers of={["breakdown"]} />
      <List spacing={6} size="sm">
        <List.Item><b>Typical night.</b> His rate per minute in his other games this season with the same team (3 or more
          5v5 minutes; at least 5 such games), times the minutes he played that night.</List.Item>
        <List.Item><b>Width.</b> Chances pile up at random, so the range grows with the square root of ice time. How much
          he swings around typical is hard to measure from a few weeks, so the league's swing is blended in as if it were
          40 more games of his:
          <F>v = (his squared swings + 40 × league) ÷ (n − 1 + 40)</F>
          <F>range = typical ± z × √(v × min ÷ 60)</F>
          Here n is his games and min the minutes that night. Early in a season the range is mostly the league's; by a full season his own games count for about two thirds.
          z is 1.64 at 90% confidence.</List.Item>
        <List.Item><b>Why blend.</b> With his own games alone, a range could double after a trade on luck.</List.Item>
        <List.Item><b>Accuracy test (Dec 2026).</b> A 90% range should leave about 10% of nights outside it. Predicting
          each of 97,000 player games (2024-25 to Dec 3, 2026) only from his earlier games with that team, 12.7% fell
          outside using his own swing alone, 10.6% using only the league's, and 10.7% with the blend, which keeps some
          of what is particular to him. By season, the blend left 10.3% outside in 2024-25, 10.9% in 2025-26 and 11.4%
          so far in 2026-27. These are checks on past games, and the 40 was picked using them.</List.Item>
        <List.Item><b>Stretches.</b> The 10-game form card judges a run of games against his earlier ones (at least 10),
          with the same blend, and also allows for the uncertainty in his earlier rate. In the same seasons, 10 to 13% of 10-game stretches fell
          outside the 90% range.</List.Item>
        <List.Item><b>How it's drawn.</b> The same way everywhere: a grey band for his usual range and a bar for what happened,
          blue or red only when it falls outside the band. Where there is room (the game page and the breakdown and form cards'
          rows), a tick marks his typical night; the game-by-game strips leave it out. Scales are fixed, so bars can be compared
          between games, teams and cards: ±1.5 xG for one game, ±5 for a 10-game stretch. A bar past the edge ends in an arrow.
          Goalies sit in a box of their own on ±3 goals saved above expected: there the band is what an average goalie's luck
          gives on the same shots, and the tick is what his talent rating expects. Post cards always use 90% ranges ("9 in 10 of
          his ordinary nights"); the site follows the confidence you pick.</List.Item>
      </List>

      </>
    ) },
    { id: "elo", title: "How the team ratings (ELO) work", hint: "Goals, expected goals and lineups, game by game", body: (
      <>
      <Text>
        Every team has one number. 1500 is average. Before each game the ratings give each side a win chance; after it,
        the winner takes points from the loser, more when the result was a surprise.
      </Text>
      <Explainers of={["elo"]} />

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
        in goals per game against an average lineup: the skaters' 5v5, power-play and penalty-kill Impact times their
        expected ice time, plus their finishing times their expected shots, plus the starting goalie. The gap shifts the
        win chance on the log-odds scale:
      </Text>
      <F>E′ = 1 ÷ (1 + e^−(ln(E ÷ (1 − E)) + 0.8 × (L home − L away)))</F>
      <Text size="sm">
        A quarter of a goal per game better on paper turns a 50–50 game into about 55–45. In 2025-26 every team's rating
        was reset to 1500, so from then on the team rating, the base, holds only what the lineup doesn't explain: coaching, system,
        depth, and everything the player ratings miss.
      </Text>
      <Text size="sm">
        <b>The ELO we show</b> is the base plus the team's usual lineup, so it says how strong the team normally is. The usual
        lineup is who dressed in its last 30 games this season (fewer early on), all valued at today's player ratings and
        compared with the league's average, so 1500 stays average:
        <F>ELO = base + 139 × (usual L − league average usual L)</F>
        Win chances use the base and the lineup expected that night, not the usual one. Rating history charts show the base.
      </Text>
      <Text size="sm">
        <b>Injuries don't lower the base.</b> A missing player lowers that game's win chance through L, not the team's
        base. The update after the game (below) compares the result with this lineup-adjusted chance, so a team without its
        best players isn't marked down for losing as the underdog, and gets more credit for winning. If a
        player stays out, the usual lineup slowly weakens, and the ELO we show slips with it.
      </Text>
      <Text size="sm">
        <b>Goals, and what's behind the rating.</b> The Teams page can show the same rating as goals: 139 ELO points are one goal per
        game, so +10 goals over an 84-game season is about 17 points. It also splits the rating into offence (5v5 expected goals,
        plus a small share of finishing), defence (5v5 expected goals allowed), special teams (expected goals for and against
        outside 5v5) and goaltending (goals saved above expected, plus the goalies' record from before this season). Each blends this season with last
        season and is pulled toward average as far as past seasons say it should be. Everything else is the rest of the ELO: mostly the
        current lineup and opponents, partly luck. The parts are for reading only; win chances and simulations don't use them.
        Goaltending is the least certain part.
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
          <Table.Tr><Table.Td w={220}>Base ratings before</Table.Td><Table.Td>SEA 1488 (home), EDM 1500</Table.Td></Table.Tr>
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
        (log-loss, lower is better). Results only: 0.6729. Adding shots: 0.6709.{" "}
        {cur && <>In {cur.Season}, with each team's previous lineup, over {cur.games.toLocaleString()} games:{" "}
          {pregame(cur).logloss.toFixed(3)}, picking the winner {(pregame(cur).pick * 100).toFixed(0)}% of the time.{" "}</>}
        The best settings sit on a flat plateau (nearby values do almost as well), which is a
        sign they aren't overfitted. The <Anchor component={Link} to="/accuracy" size="sm">model accuracy</Anchor> page
        tracks how the predictions hold up.
      </Text>

      </>
    ) },
    { id: "sim", title: "How the season simulation works", hint: "10,000 seasons from today's ratings", body: (
      <>
      <Text>
        The odds on the <Anchor component={Link} to="/outlook">Season outlook</Anchor> page come from playing the rest of
        the season 10,000 times and counting what happens.
      </Text>
      <Explainers of={["odds"]} />
      <Timeline active={6} bulletSize={22} lineWidth={2} className="steps">
        <Timeline.Item bullet={1} title="Start from today">
          <Text size="sm">Current standings (points, wins, regulation wins, goal differential), current ratings, and every
            game still on the schedule.</Text>
        </Timeline.Item>
        <Timeline.Item bullet={2} title="Play each remaining game">
          <Text size="sm">The home side's win chance comes from the ratings, home ice, and each team's expected lineup (its
            last known lineup, mixed with its 30-game average beyond two weeks, since the real lineups aren't known yet). A random draw decides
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
        <List.Item><b>What it doesn't know.</b> The simulation uses expected lineups, so injuries and trades only show up
          as lineups change; it doesn't know about future roster moves, and it treats every remaining game as
          independent apart from the rating drift. The game previews below do take announced injuries and call-ups into
          account, for the next game only.</List.Item>
        <List.Item><b>Checked against history.</b> The same simulation, run as of opening night, US Thanksgiving,
          Christmas, the All-Star break and the trade deadline in every season since 2013-14 (each using only games
          before that date), is compared with what happened on the{" "}
          <Anchor component={Link} to="/accuracy" size="sm">model accuracy</Anchor> page.</List.Item>
      </List>

      </>
    ) },
    { id: "preview", title: "Game previews", hint: "Injuries, call-ups and projected lineups", body: (
      <>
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
        <List.Item><b>Projected lineup.</b> Last game's lineup, minus the players out and anyone no longer on the NHL roster (sent
          down, waived or traded), plus call-ups added since who weren't a healthy scratch.</List.Item>
        <List.Item><b>Likely in net.</b> Who starts is predicted from each goalie's recent share of starts, his rest, and whether
          the team is playing the second night of a back-to-back (a goalie who started the night before rarely starts again). In
          our test it picked the starter 65% of the time, and 76% on back-to-backs, against 56% for season share. The page shows the
          top two goalies with their chances; the win chance weighs each goalie's rating by that chance. It is a projection, not
          an announced starter.</List.Item>
        <List.Item><b>Lineup effect.</b> The model's own pre-game chance already assumes the team's last lineup minus the
          players ESPN lists as injured or who have left the roster, with the goalie weighted by who is likely to start (back-to-backs included). The
          effect is what that leaves out, in ELO points (skaters only):
          <F>effect = Σ pELO × (1 if in tonight's lineup − 1 if in the model's lineup)</F>
          Its range combines the pELO ranges of the players who changed (plus the spread among replacement players,
          below), and it is coloured only when the range excludes 0.</List.Item>
        <List.Item><b>Projected win chance.</b> The home side's log-odds move by the difference of the two effects, on
          the same scale as the team model (139 ELO points per goal, with the 0.8 lineup weight):
          <F>projected chance = logistic( logit(model chance) + (home effect − away effect) × ln 10 ÷ 400 )</F></List.Item>
        <List.Item><b>Call-ups.</b> A call-up with a rating counts at his own pELO. We tested valuing call-ups below
          their rating, by blending toward replacement level more or less slowly as games pile up, and none of the versions
          predicted better than just using the rating. A call-up with no rating yet counts at replacement level, the
          average pELO of the bottom 10% of the league's forwards (10+ games) or defencemen (10+), each position on its own,
          recalculated every night; in the backtest that was slightly better than counting him as average (about 17 in 100
          team-games had one, so the gap is small). Goalies come from the model's start probabilities, not from the
          call-up list. Minutes aren't modelled: a call-up gets the typical depth player's share of ice time.</List.Item>
        <List.Item><b>Rookies.</b> The R tag and Rookies filter on the Skaters and Goalies pages follow the NHL's Calder
          Trophy rule: the player isn't 26 by September 15 of the season's start year, has no more than 25 NHL games in any
          earlier season, and fewer than 6 games in each of any two earlier seasons. Only NHL regular-season games count,
          taken from each player's NHL career record.</List.Item>
      </List>

      </>
    ) },
    { id: "limits", title: "Limits", hint: "What the numbers don't cover", body: (
      <>
      <List spacing={6} size="sm">
        <List.Item>Player ratings measure on-ice expected goals, not everything a player does (penalties, faceoffs and
          passing aren't separate components). pELO adds the parts into one number, but against an average player, not a
          replacement-level one (the previews use replacement level only for call-ups with no rating yet).</List.Item>
        <List.Item>The NHL hasn't published shift charts for some games, so on-ice numbers and ratings use only the
          games that have one.</List.Item>
        <List.Item>The season simulation and the model's own game predictions use each team's last known lineup, adjusted for the
          unofficial ESPN injury list and likely goalies, not confirmed lineups or starting goalies. Game previews add
          call-ups and players out that ESPN doesn't list, but they start from last game's lineup, rest on that list, and value call-ups by
          their rating, not a prediction of how much they play.</List.Item>
      </List>
      </>
    ) }
  ];
  return (
    <Stack gap="md" className="model-page">
      <Title order={1}>How the model works</Title>
      <Answer kicker="In short"
        title="One chain of steps reruns every night: shots → expected goals → player ratings → team ELO → 10,000 seasons."
        sub={<>Each step uses only what came before it, and every game is scored with ratings built from earlier games. Open a section for the formulas, settings and a worked example. Sources and how AI was used: <Anchor component={Link} to="/credits">Credits &amp; sources</Anchor>; other public models: <Anchor component={Link} to="/compare-models">How we compare</Anchor>.</>} />
      <FoldSections items={folds} initial={initial} links="/model" />

    </Stack>
  );
}
