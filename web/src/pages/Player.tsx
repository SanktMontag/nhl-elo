import { posLabel } from "../lib/position";
import { ageDate, ageOn } from "../lib/age";
import { Anchor, Group, SimpleGrid, Stack, Table, Text, Title } from "@mantine/core";
import { IconArrowLeft } from "@tabler/icons-react";
import { Link, useParams } from "react-router";
import { TeamBand, TeamChip, TeamCodes } from "../components/TeamStripe";
import { loadCsv, seasonLabel, useLoad, useMeta, type GoalieRow, type PlayerInfo, type RatingRow, type SkaterRow } from "../data";
import { fmt, mmss, niceDate, pct, Signed, z } from "../format";
import { getLevel } from "../lib/confidence";
import { PageTitle } from "../lib/usePageTitle";
import { LoadError, Loading } from "../components/States";
import { RatingTile } from "../components/Rating";
import { RatingHistory } from "../components/RatingHistory";
import { GameLog, TeamSplits } from "../components/GameStats";
import { GameByGame } from "../components/GameStrip";
import { ContextPanel } from "../components/ContextPanel";
import { ShotHeat } from "../components/ShotHeat";
import { GoalieLast10, GoalieSeason, GoalieShotMaps, GoalieTrend } from "../components/GoalieSeason";
import { FormChart, UsagePanel } from "../components/FormUsage";
import { useGames, useTeamGames } from "../components/GameStats";
import { ColourKey, ColumnGuide, ConfidencePicker, HowToRead } from "../components/Guide";
import { FoldSections, type Fold } from "../components/FoldSections";
import { defaultMinToi, formatValue, gamesWord, mergeRatings, metric, percentiles, posGroup, qualifies, regularWord, typicalEvPerGame, typicalToiPerGame } from "../lib/skaters";
import { BAR_GROUPS, PercentileBars } from "../components/PercentileBars";
import { PeloPanel } from "../components/PeloPanel";
import { goaliePelo, skaterPelo, TALENT_HELP } from "../lib/pelo";
import { Th } from "../components/HeadTip";
import { StatTile } from "../components/StatTile";

function age(birth: string | null, on: string): string {
  if (!birth) return "–";
  const b = new Date(birth), d = new Date(on);
  let a = d.getFullYear() - b.getFullYear();
  if (d < new Date(d.getFullYear(), b.getMonth(), b.getDate())) a -= 1;
  return String(a);
}

/** "31 PP min", or a warning when there are too few minutes for the rating to mean much (it's then mostly last season's). */
function minutes(m: number | null, kind: string): string | undefined {
  if (m == null) return `no ${kind} time`;
  return m < 10 ? `under 10 ${kind} min` : `${Math.round(m)} ${kind} min`;
}

export default function Player() {
  const id = Number(useParams().id);
  const meta = useMeta();
  const seasons = meta.data ? Object.keys(meta.data.seasons) : [];
  const data = useLoad(`player-${id}-${seasons.join()}`, async () => {
    if (!seasons.length) return null;
    const [info, ratings, ...tables] = await Promise.all([
      loadCsv<PlayerInfo>("player_info.csv"), loadCsv<RatingRow>("ratings.csv"),
      ...seasons.flatMap((s) => [loadCsv<SkaterRow>(`skaters_${s}.csv`), loadCsv<GoalieRow>(`goalies_${s}.csv`)]),
    ]);
    const rows = seasons.map((s, i) => {
      const sk = (tables[2 * i] as SkaterRow[]).find((r) => r.player_id === id);
      const gk = (tables[2 * i + 1] as GoalieRow[]).find((r) => r.player_id === id);
      return { season: s, sk, gk };
    }).filter((x) => x.sk || x.gk);
    const cur = seasons.indexOf(String(meta.data!.current_season));
    const league = cur >= 0 ? mergeRatings(tables[2 * cur] as SkaterRow[], ratings as RatingRow[],
      meta.data!.seasons[String(meta.data!.current_season)]?.league_avg?.xgf60_5v5) : [];
    return {
      league,
      info: (info as PlayerInfo[]).find((p) => p.player_id === id) ?? null,
      rating: (ratings as RatingRow[]).find((r) => r.player_id === id) ?? null,
      rows,
    };
  });

  if (meta.error || data.error) return <LoadError message={(meta.error ?? data.error)!} />;
  if (!meta.data || !data.data) return <Loading />;
  const { info, rating, rows, league } = data.data;
  const latest = rows[rows.length - 1];
  const name = info?.name ?? latest?.sk?.name ?? latest?.gk?.name;
  if (!name) return <Stack><PageTitle name="Player not found" /><Title order={1}>Player not found</Title><Text>There's no player {id} in the data. <Anchor component={Link} to="/skaters">Browse skaters</Anchor>.</Text></Stack>;
  const goalie = (info?.position ?? latest?.sk?.pos ?? latest?.gk?.pos) === "G";
  const team = latest?.sk?.team ?? latest?.gk?.team;
  const seasonAge = (s: string) => ageOn(info?.birth_date, ageDate(s, meta.data!.current_season, meta.data!.as_of)) ?? "–";

  // Percentiles: this season, against his position group over the leaderboard's default ice-time minimum.
  const me = goalie ? undefined : league.find((r) => r.player_id === id);
  const minToi = defaultMinToi(meta.data.seasons[String(meta.data.current_season)]?.games ?? 0);
  const group = me ? posGroup(me.pos) : null;
  const groupWord = group === "D" ? "defencemen" : "forwards";
  const perGame = typicalToiPerGame(league, group ?? undefined);
  const gamesAtMin = `${gamesWord(minToi, perGame)} for a regular ${regularWord(group ?? undefined)}`;
  const evPerGame = typicalEvPerGame(league, group ?? undefined);
  const poolN = me ? league.filter((r) => posGroup(r.pos) === group && qualifies(r, minToi)).length : 0;
  const ranks = me ? percentiles(league, minToi, undefined, new Set([id])) : new Map();
  const under = me ? !qualifies(me, minToi) : false;

  const cur = String(meta.data.current_season);
  const who = me ? { id, name: me.name, teams: me.teams } : null;
  const bySeason = (
    <>
        <Table.ScrollContainer minWidth={560}>
          <Table striped fz="sm" verticalSpacing={4} withTableBorder>
            <Table.Thead>
              {goalie ? (
                <Table.Tr><Table.Th>Season</Table.Th><Table.Th ta="right">Age</Table.Th><Table.Th>Team</Table.Th><Th ta="right">GP</Th><Th ta="right">GA</Th><Th ta="right">Sv%</Th><Th ta="right">GSAx</Th><Th ta="right">xGA</Th></Table.Tr>
              ) : (
                <Table.Tr><Table.Th>Season</Table.Th><Table.Th ta="right">Age</Table.Th><Table.Th>Team</Table.Th><Th ta="right">GP</Th><Th ta="right">G</Th><Th ta="right">A</Th><Th ta="right">PTS</Th><Th ta="right">TOI/GP</Th><Th ta="right">ixG</Th><Th ta="right">5v5 xGF%</Th><Th ta="right">Rel xGF%</Th></Table.Tr>
              )}
            </Table.Thead>
            <Table.Tbody>
              {[...rows].reverse().map(({ season, sk, gk }) => goalie && gk ? (
                <Table.Tr key={season}><Table.Td>{seasonLabel(season)}</Table.Td><Table.Td ta="right">{seasonAge(season)}</Table.Td><Table.Td><TeamCodes teams={gk.teams} /></Table.Td><Table.Td ta="right">{gk.gp}</Table.Td><Table.Td ta="right">{gk.ga}</Table.Td><Table.Td ta="right" className="num">{pct(gk.sv_pct_unblocked)}</Table.Td><Table.Td ta="right"><Signed v={gk.gsax} digits={1} margin={z() * Math.sqrt(gk.xga_faced)} /></Table.Td><Table.Td ta="right" className="num">{fmt(gk.xga_faced, 1)}</Table.Td></Table.Tr>
              ) : sk ? (
                <Table.Tr key={season}><Table.Td>{seasonLabel(season)}</Table.Td><Table.Td ta="right">{seasonAge(season)}</Table.Td><Table.Td><TeamCodes teams={sk.teams} /></Table.Td><Table.Td ta="right">{sk.gp}</Table.Td><Table.Td ta="right">{sk.g}</Table.Td><Table.Td ta="right">{sk.a ?? "–"}</Table.Td><Table.Td ta="right">{sk.a == null ? "–" : sk.g + sk.a}</Table.Td><Table.Td ta="right" className="num">{mmss(sk.toi / sk.gp)}</Table.Td><Table.Td ta="right" className="num">{fmt(sk.ixg, 1)}</Table.Td><Table.Td ta="right" className="num">{pct(sk.oi_xgf_pct_5v5)}</Table.Td><Table.Td ta="right"><Signed v={sk.rel_xgf_pct_5v5} scale={100} digits={1} /></Table.Td></Table.Tr>
              ) : null)}
              {goalie && rating?.gk_xga != null && rating.gk_ga != null && (() => {
                // Talent pools every season since 2021-22; the site has season files only from FIRST_FILE on, so the
                // earlier seasons are shown combined: talent's totals minus the seasons listed.
                const listed = rows.filter((x) => x.gk && Number(x.season) >= 20212022);
                const xga = rating.gk_xga! - listed.reduce((t, x) => t + (x.gk!.xga_faced ?? 0), 0);
                const ga = rating.gk_ga! - listed.reduce((t, x) => t + (x.gk!.ga ?? 0), 0);
                const first = Math.min(...rows.map((x) => Number(x.season)));
                if (!(xga > 1) || first <= 20212022) return null;
                const label = `${seasonLabel(20212022)} to ${seasonLabel(first - 10001)}`;
                return (
                  <Table.Tr key="earlier"><Table.Td>{label}</Table.Td><Table.Td /><Table.Td c="dimmed">combined</Table.Td><Table.Td /><Table.Td ta="right">{Math.round(ga)}</Table.Td><Table.Td />
                    <Table.Td ta="right"><Signed v={xga - ga} digits={1} margin={z() * Math.sqrt(xga)} /></Table.Td><Table.Td ta="right" className="num">{fmt(xga, 1)}</Table.Td></Table.Tr>
                );
              })()}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
        <Text size="xs" c="dimmed" className="prose">
          {goalie
            ? "Season lines are raw results, luck included. His talent rating pools every season since 2021-22 (the earlier ones combined in one row, as the site keeps season tables only from 2024-25), then pulls the total toward average."
            : "Season lines are raw results. 5v5 xGF% is his team's share of expected goals with him on the ice; Rel xGF% is that minus the team's share with him off, in percentage points."}
        </Text>
    </>
  );
  // Everything under the headline numbers folds open.
  const gkNow = goalie ? rows.find((x) => x.season === cur)?.gk : undefined;
  const gkWho = gkNow ? { id, name, teams: gkNow.teams, season: cur } : null;
  const seasonsFold: Fold = { id: "seasons", title: "By season", hint: "Season-by-season results", body: bySeason };
  // Shooting and on-ice 5v5 get their own rows, with a one-line summary on the closed row.
  const sk = rows.find((x) => x.season === cur)?.sk;
  const onIce = (k: string) => formatValue(metric(k)!, metric(k)!.get(me!));
  const bars = (group: string) => (
    <>
      <PercentileBars r={me!} pct={ranks} groupWord={`${poolN} ${groupWord}`} isCurrent only={group} />
      <Text size="xs" c="dimmed">Ranks among {groupWord} with {minToi}+ minutes this season. Blue or red only when clearly better or worse than average.</Text>
      <ColumnGuide title="What the bars measure" terms={BAR_GROUPS.find((g) => g.title === group)!.keys.map((k) => {
        const m = metric(k)!;
        return { term: m.label, def: m.def };
      })} />
    </>
  );
  const shootingFold: Fold | null = me && sk && who ? {
    id: "shooting", title: "Shooting and scoring",
    hint: `${sk.g} goals on ${me.ixg.toFixed(1)} expected${sk.a == null ? "" : ` · ${sk.g + sk.a} points`}`,
    body: (
      <>
        <SimpleGrid cols={4} spacing="xs">
          <StatTile label="Goals" help="Goals this season, all situations." value={sk.g} />
          {sk.a1 != null && sk.a2 != null ? (
            <>
              <StatTile label="A1" help="Primary assists: the last teammate to touch the puck before the scorer." value={sk.a1} />
              <StatTile label="A2" help="Secondary assists: the teammate before that." value={sk.a2} />
            </>
          ) : <StatTile label="Assists" help="Assists this season, all situations." value={sk.a ?? "–"} />}
          <StatTile label="Points" help="Goals plus assists." value={sk.a == null ? "–" : sk.g + sk.a} />
        </SimpleGrid>
        {bars("Shooting")}
        <Title order={3}>Where his shots came from</Title>
        <SkaterShots {...who} season={cur} />
      </>
    ),
  } : null;
  // penalties drawn and taken: a real, repeatable skill (claude/penalty-value-test.md), shown apart from pELO and the model
  const pen = sk && sk.pen_drawn != null && sk.pen_taken != null ? sk : null;
  const penaltiesFold: Fold | null = pen ? {
    id: "penalties", title: "Penalties drawn and taken",
    hint: `${pen.pen_drawn} drawn · ${pen.pen_taken} taken${pen.pen_fc_goals82 != null ? ` · about ${pen.pen_fc_goals82 >= 0 ? "+" : "−"}${Math.abs(pen.pen_fc_goals82).toFixed(1)} goals a season` : ""}`,
    body: (
      <>
        <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="xs">
          <StatTile label="Drawn" help="Minor and major penalties he drew this season (fighting majors left out: they come in offsetting pairs)." value={pen.pen_drawn ?? "–"} />
          <StatTile label="Taken" help="Minor and major penalties he took this season (fighting majors left out)." value={pen.pen_taken ?? "–"} />
          <RatingTile label="Net this season" value={pen.pen_net_rel ?? null} sd={pen.pen_net_rel_se ?? null} span={15} digits={1}
            help="Penalties drawn minus taken, compared with an average forward or defenceman with his ice time. The range is how far chance alone moves a count this size." />
          <RatingTile label="Goals a season" value={pen.pen_fc_goals82 ?? null} sd={pen.pen_fc_goals82_se ?? null} span={4} digits={1}
            help="What his penalty record is worth over 82 games at his ice time: net penalties per hour from this season and up to two before, pulled toward average until there's enough time to trust it, × 0.18 goals per net penalty (power-play goals minus short-handed goals, per power play)." />
        </SimpleGrid>
        <Text size="xs" c="dimmed" className="prose" mt={6}>
          Drawing more penalties than you take is a real skill: tested on 2015-16 to 2025-26, a player's net rate repeats from season to season and the best
          and worst are worth about two goals a season either way. It isn't adjusted for role, zone or referees, and it isn't part of pELO.
        </Text>
      </>
    ),
  } : null;
  const onIceFold: Fold | null = me ? {
    id: "onice", title: "On-ice 5v5", hint: `${onIce("xgf_pct")} of expected goals · ${onIce("gf_ga")} goal difference`, body: bars("On-ice 5v5"),
  } : null;
  const folds: Fold[] = goalie ? [
    ...(gkWho ? [
      { id: "trend", title: "Season trend and runs", hint: "Goals saved above expected, hot and cold stretches", body: <GoalieTrend {...gkWho} /> },
      { id: "shots", title: "Shot map", hint: "Where the shots he faced came from, and where he saves or allows more than expected", body: <GoalieShotMaps {...gkWho} /> },
      { id: "games", title: "Last 10 games", hint: "Game-by-game results", body: <GoalieLast10 {...gkWho} /> },
    ] : []),
    ...(rating ? [{ id: "history", title: "Rating over time", hint: "His talent estimate by date", body: <RatingHistory playerId={id} goalie /> }] : []),
    seasonsFold,
  ] : [
    ...(shootingFold ? [shootingFold] : []),
    ...(onIceFold ? [onIceFold] : []),
    ...(penaltiesFold ? [penaltiesFold] : []),
    ...(me ? [{ id: "percentiles", title: `Percentiles, ${seasonLabel(cur)}`, hint: `Where he ranks among ${groupWord}`, body: (
      <>
        <Text size="sm" c="dimmed" className="prose">
          Where he ranks among the {poolN} {groupWord} with {minToi}+ minutes this season ({gamesAtMin}): 90th = ahead of 90% of
          them, 50th = the middle (the thin line). The bar is blue or red only when the value itself is clearly
          better or worse than average; a high rank that's still within the margin of uncertainty stays grey,
          and shot counts, which have no margin, are always grey. "Range" is where his number would rank
          anywhere inside its own {getLevel()}% range; an outlined box marks a settled rank, a range under 30 points wide. Most
          players near the middle never get one: the league is bunched there, so a small doubt covers many ranks. For xGA/60, fewer chances against
          ranks higher.
          {under && ` He has ${Math.round(me.toi)} minutes in ${me.gp} games, under the ${minToi}-minute minimum, so treat his ranks with extra caution.`}
        </Text>
        <PercentileBars r={me} pct={ranks} groupWord={`${poolN} ${groupWord}`} isCurrent />
        <ColumnGuide title="What the bars measure" terms={BAR_GROUPS.flatMap((g) => g.keys).map((k) => {
          const m = metric(k)!;
          return { term: m.label, def: m.def };
        })} />
      </>
    ) }] : []),
    ...(rating || me ? [{ id: "history", title: "Rating over time", hint: "5v5, offence, defence, special teams, finishing",
      body: <RatingHistory playerId={id} goalie={false} /> }] : []),
    ...(me && who ? [
      { id: "deployment", title: "Deployment", hint: "His team, linemates, usage, what's behind his numbers", body: (
        <>
          <Title order={3}>{me.teams.includes("/") ? "This season, by team" : "This season, with his team"}</Title>
          <TeamSplits season={cur} who={[who]} />
          <Title order={3}>What's behind his on-ice numbers</Title>
          <ContextPanel id={id} name={me.name} teams={me.teams} season={cur} evPerGame={evPerGame} />
          <SkaterUsage {...who} pos={me.pos} season={cur} />
        </>
      ) },
      { id: "games", title: "Form and game by game", hint: "Season trend and last 10 games", body: (
        <>
          <SkaterForm {...who} season={cur} />
          <Title order={3}>Game by game</Title>
          <GameByGame key={id} season={cur} who={[who]} />
          <Title order={3}>Last 10 games</Title>
          <GameLog season={cur} who={who} />
        </>
      ) },
    ] : []),
    seasonsFold,
  ];

  return (
    <Stack gap="lg">
      <Anchor component={Link} to={goalie ? "/goalies" : "/skaters"} size="sm">
        <Group gap={4}><IconArrowLeft size={14} />{goalie ? "Goalies" : "Skaters"}</Group>
      </Anchor>
      <div>
        {team && <div style={{ marginBottom: 12 }}><TeamBand code={team} /></div>}
        <PageTitle name={name} />
        <Title order={1}>{name}</Title>
        <Text c="dimmed" size="sm">
          {team && <><TeamChip code={team} to />{", "}</>}
          {[posLabel(info?.position), info?.shoots && `shoots ${info.shoots}`, info?.birth_date && `age ${age(info.birth_date, meta.data.as_of)}`]
            .filter(Boolean).join(", ")}
        </Text>
        {!goalie && <Anchor component={Link} to={`/compare?a=${id}`} size="sm">Compare with another skater</Anchor>}
      </div>
      <ConfidencePicker />

      {rating && !goalie && (
        <>
          <Title order={2}>pELO and Impact, {seasonLabel(rating.season)} (through {niceDate(meta.data.last_game, false)})</Title>
          {me && (() => { const p = skaterPelo(me, rating); return p ? <PeloPanel p={p} /> : null; })()}
          <SimpleGrid cols={{ base: 2, sm: 3, lg: 6 }} spacing="xs">
            <RatingTile label="5v5 Impact" value={rating.ev_net} sd={rating.ev_net_se} span={0.5}
              help="Net expected goals per 60 minutes of 5-on-5 compared with an average skater: offence plus defence, after adjusting for teammates, opponents, home ice, score and zone starts. +0.30 means his team gains about 0.3 expected goals per hour of 5v5 with him instead of an average player."
              note={rating.ev_toi ? `${Math.round(rating.ev_toi)} 5v5 min` : undefined} />
            <RatingTile label="Off Impact" value={rating.ev_off} sd={rating.ev_off_se} span={0.4}
              help="Expected goals his team creates per 60 minutes of 5v5 with him on the ice, above an average skater, after the same adjustments." />
            <RatingTile label="Def Impact" value={rating.ev_def} sd={rating.ev_def_se} span={0.4}
              help="Expected goals his team prevents per 60 minutes of 5v5 with him on the ice, compared with an average skater. Positive = fewer chances against." />
            <RatingTile label="PP Impact" value={rating.pp} sd={rating.pp_se} span={1} tooFew={rating.pp_toi != null && rating.pp_toi < 10}
              help="Expected goals his team creates per 60 minutes of 5-on-4 power play with him on the ice, above an average power-play skater."
              note={minutes(rating.pp_toi, "PP")} />
            <RatingTile label="PK Impact" value={rating.pk} sd={rating.pk_se} span={1} tooFew={rating.pk_toi != null && rating.pk_toi < 10}
              help="Expected goals his team prevents per 60 minutes of 4-on-5 penalty kill with him on the ice, compared with an average penalty killer. Positive = fewer chances against."
              note={minutes(rating.pk_toi, "PK")} />
            <RatingTile label="Finishing" value={rating.fin} sd={rating.fin_sd} avg={1} span={0.3} format={(v) => `${v.toFixed(2)}×`}
              help="Goals per expected goal on his own shots since 2021-22, pulled toward average (1.00×) until he has taken enough shots for his record to count. 1.20× = he scores 20% more than an average shooter would from the same chances."
              note={rating.fin_shots ? `${rating.fin_shots} shots since 2021-22` : undefined} />
          </SimpleGrid>
          <HowToRead>
            <Text size="xs" c="dimmed" className="prose">
              Each tile shows the number, what it says about him, and its {getLevel()}% range (the bar and the two numbers):
              we're about {getLevel()}% sure his true value is inside. When the range crosses average (the thin vertical line), the data
              can't yet separate him from an average player. Tap ⓘ for what each one measures.
            </Text>
            <ColourKey picker={false} />
          </HowToRead>
        </>
      )}
      {rating && goalie && (
        <Stack gap="xs">
          <Title order={2}>Talent and pELO</Title>
          {(() => {
            const cur = rows.find((x) => x.season === String(meta.data!.current_season))?.gk;
            const p = cur ? goaliePelo(cur, rating) : null;
            const talent = (
              <RatingTile label="Talent (since 2021-22)" value={rating.gk_saved_per100} sd={rating.gk_q_sd != null ? rating.gk_q_sd * 100 : null}
              span={15} digits={1} help={TALENT_HELP}
              note={rating.gk_xga ? `Goals saved per 100 xG · ${Math.round(rating.gk_ga ?? 0)} goals on ${Math.round(rating.gk_xga)} xG since 2021-22` : undefined} />
            );
            return p ? <PeloPanel p={p} goalie lead={talent} /> : talent;
          })()}
        </Stack>
      )}
      {goalie && gkNow && (
        <Stack gap="xs">
          <Title order={2}>This season, {seasonLabel(meta.data.current_season)}</Title>
          <GoalieSeason row={gkNow} />
        </Stack>
      )}
      {goalie && (rating || gkNow) && (
        <HowToRead>
          {rating && gkNow && (
            <Text size="xs" c="dimmed" className="prose">
              Talent is our estimate of his true skill from every season since 2021-22, pulled toward average until the
              evidence is strong. This season's goals saved above expected (under Season trend and runs) is what actually happened, luck
              included, so the two can point different ways. The By season table shows where his talent comes from.
            </Text>
          )}
          <ColourKey raw picker={false} />
        </HowToRead>
      )}

      <FoldSections key={id} items={folds} />
    </Stack>
  );
}


type Mine = { id: number; name: string; teams: string; season: string };

/** His rows from the per-game files. */
function useMine({ id, name, teams, season }: Mine) {
  const games = useGames(season, [{ id, name, teams }]);
  return games.data?.get(id) ?? [];
}

/** Ice time by situation and team ranks. */
function SkaterUsage({ pos, ...who }: Mine & { pos: string }) {
  const mine = useMine(who);
  const team = useTeamGames(who.season, who.teams);
  if (!team.data || !mine.some((g) => g.toi_pp != null)) return null;
  return (
    <>
      <Title order={3}>Usage</Title>
      <UsagePanel games={mine} teamRows={team.data} id={who.id} pos={pos} />
    </>
  );
}

function SkaterShots(who: Mine) {
  const mine = useMine(who);
  return mine.length ? <ShotHeat key={who.id} id={who.id} season={who.season} gameIds={mine.map((g) => g.game_id)} /> : null;
}

/** Rolling form. */
function SkaterForm(who: Mine) {
  const mine = useMine(who);
  return mine.length ? (
    <>
      <Title order={3}>Form</Title>
      <FormChart games={mine} />
    </>
  ) : null;
}
