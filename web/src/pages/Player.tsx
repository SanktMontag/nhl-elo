import { posLabel } from "../lib/position";
import { ageDate, ageOn } from "../lib/age";
import { Anchor, Group, Stack, Table, Text, Title } from "@mantine/core";
import { IconArrowLeft } from "@tabler/icons-react";
import { useState } from "react";
import { Link, useParams } from "react-router";
import { StickyName } from "../components/StickyName";
import { TeamBand, TeamChip, TeamCodes } from "../components/TeamStripe";
import { loadCsv, loadJson, seasonLabel, useLoad, useMeta, type GoalieRow, type GoalieSeasonRow, type PlayerInfo, type RatingRow, type SkaterRow } from "../data";
import { fmt, mmss, niceDate, pct, Signed, z } from "../format";
import { PageTitle } from "../lib/usePageTitle";
import { LoadError, Loading } from "../components/States";
import { RatingHistory } from "../components/RatingHistory";
import { GameLog, TeamSplits } from "../components/GameStats";
import { GameByGame } from "../components/GameStrip";
import { ContextPanel } from "../components/ContextPanel";
import { ShotHeat } from "../components/ShotHeat";
import { GoalieByGame, GoalieLast10, GoalieShotMaps, GoalieTrend } from "../components/GoalieSeason";
import { FormChart, UsagePanel } from "../components/FormUsage";
import { useGames, useTeamGames } from "../components/GameStats";
import { ColumnGuide } from "../components/Guide";
import { MiniAge, MiniBars, MiniBullet, MiniLine, MiniPair, MiniShots, MiniStack, usePlayerMinis } from "../components/Minis";
import { FoldSections, type Fold } from "../components/FoldSections";
import { verdictOf, goalsOnExpected, defaultMinToi, formatValue, mergeRatings, metric, percentiles, posGroup, qualifies, typicalEvPerGame } from "../lib/skaters";
import { BAR_GROUPS, PercentileBars } from "../components/PercentileBars";
import { shapeKey } from "../components/LeagueShape";
import { poolOf } from "../lib/leagueShape";
import { Th } from "../components/HeadTip";
import { PLAYER_TIPS } from "../lib/glossary";
import { GoalieTop, SkaterTop } from "../components/PlayerTop";
import { Answer, KeyLine, PartRows } from "../components/Answer";
import { CareerCompare } from "../components/CareerCompare";
import { PlayerOutlook } from "../components/PlayerOutlook";
import { seasonAge as ageInSeason, type CareerFile, type Now } from "../lib/career";
import { AGES } from "../lib/outlook";
import { PlayerRole } from "../components/PlayerRole";

function age(birth: string | null, on: string): string {
  if (!birth) return "–";
  const b = new Date(birth), d = new Date(on);
  let a = d.getFullYear() - b.getFullYear();
  if (d < new Date(d.getFullYear(), b.getMonth(), b.getDate())) a -= 1;
  return String(a);
}

export default function Player() {
  const id = Number(useParams().id);
  const meta = useMeta();
  const seasons = meta.data ? Object.keys(meta.data.seasons) : [];
  const minis = usePlayerMinis(id);
  const [title, setTitle] = useState<HTMLHeadingElement | null>(null);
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
  const evPerGame = typicalEvPerGame(league, group ?? undefined);
  const poolN = me ? league.filter((r) => posGroup(r.pos) === group && qualifies(r, minToi)).length : 0;
  const ranks = me ? percentiles(league, minToi, undefined, new Set([id])) : new Map();
  const under = me ? !qualifies(me, minToi) : false;

  const cur = String(meta.data.current_season);
  const who = me ? { id, name: me.name, teams: me.teams } : null;
  const onDefence = posGroup(info?.position ?? latest?.sk?.pos ?? "") === "D";   // their own comparison groups
  const careerFile = onDefence ? "career_d.json" : "career.json";
  const impactNow = rating && String(rating.season) === cur
    ? [[rating.ev_net, rating.ev_net_se], [rating.ev_off, rating.ev_off_se], [rating.ev_def, rating.ev_def_se]] as ImpactParts : null;
  const bySeason = (
    <>
        <Table.ScrollContainer minWidth={goalie ? 560 : 880}>
          <Table striped fz="sm" verticalSpacing={4} withTableBorder>
            <Table.Thead>
              {goalie ? (
                <Table.Tr><Table.Th>Season</Table.Th><Table.Th ta="right">Age</Table.Th><Table.Th>Team</Table.Th><Th ta="right">GP</Th><Th ta="right">GA</Th><Th ta="right">Sv%</Th><Th ta="right">GSAx</Th><Th ta="right">xGA</Th></Table.Tr>
              ) : (
                <Table.Tr><Table.Th>Season</Table.Th><Table.Th ta="right">Age</Table.Th><Table.Th>Team</Table.Th><Th ta="right">GP</Th><Th ta="right">G</Th><Th ta="right" tips={PLAYER_TIPS}>A</Th><Th ta="right" tips={PLAYER_TIPS}>PTS</Th><Th ta="right">TOI/GP</Th><Th ta="right">ixG</Th><Th ta="right">5v5 xGF%</Th><Th ta="right">Rel xGF%</Th><Th ta="right">5v5 Impact</Th><Th ta="right">Off Impact</Th><Th ta="right">Def Impact</Th></Table.Tr>
              )}
            </Table.Thead>
            <Table.Tbody>
              {[...rows].reverse().map(({ season, sk, gk }) => goalie && gk ? (
                <Table.Tr key={season}><Table.Td>{seasonLabel(season)}</Table.Td><Table.Td ta="right">{seasonAge(season)}</Table.Td><Table.Td><TeamCodes teams={gk.teams} /></Table.Td><Table.Td ta="right">{gk.gp}</Table.Td><Table.Td ta="right">{gk.ga + (gk.ps_ga ?? 0)}</Table.Td><Table.Td ta="right" className="num">{pct(gk.sv_pct)}</Table.Td><Table.Td ta="right"><Signed v={gk.gsax} digits={1} margin={z() * Math.sqrt(gk.xga_faced)} /></Table.Td><Table.Td ta="right" className="num">{fmt(gk.xga_faced, 1)}</Table.Td></Table.Tr>
              ) : sk ? (
                <Table.Tr key={season}><Table.Td>{seasonLabel(season)}</Table.Td><Table.Td ta="right">{seasonAge(season)}</Table.Td><Table.Td><TeamCodes teams={sk.teams} /></Table.Td><Table.Td ta="right">{sk.gp}</Table.Td><Table.Td ta="right">{sk.g}</Table.Td><Table.Td ta="right">{sk.a ?? "–"}</Table.Td><Table.Td ta="right">{sk.a == null ? "–" : sk.g + sk.a}</Table.Td><Table.Td ta="right" className="num">{mmss(sk.toi / sk.gp)}</Table.Td><Table.Td ta="right" className="num">{fmt(sk.ixg, 1)}</Table.Td><Table.Td ta="right" className="num">{pct(sk.oi_xgf_pct_5v5)}</Table.Td><Table.Td ta="right"><Signed v={sk.rel_xgf_pct_5v5} scale={100} digits={1} /></Table.Td><ImpactCells id={id} file={careerFile} season={season} now={season === cur ? impactNow : null} /></Table.Tr>
              ) : null)}
              {!goalie && <EarlierSeasons id={id} file={careerFile} seasonAge={seasonAge} />}
              {goalie && <EarlierGoalieSeasons id={id} seasonAge={seasonAge} />}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
        <Text size="xs" c="dimmed" className="prose">
          {goalie
            ? "Raw results, luck included. Sv% is saves over shots on goal. Seasons go back to 2010-11."
            : "Raw results, except Impact. Rel xGF%: his 5v5 xG share minus the team's with him off, in points. Impact: expected goals per 60 minutes against an average skater, adjusted for linemates and opponents, coloured only when clearly above or below average. Past seasons need 200 5v5 minutes and start in 2011-12; the rest go back to 2010-11."}
        </Text>
    </>
  );
  // Everything under the headline numbers folds open.
  const gkNow = goalie ? rows.find((x) => x.season === cur)?.gk : undefined;
  const gkWho = gkNow ? { id, name, teams: gkNow.teams, season: cur } : null;
  const seasonsFold: Fold = { id: "seasons", title: "By season", hint: "Season-by-season results", aside: <MiniBars v={minis?.seasons ?? []} />, body: bySeason };
  // Shooting and on-ice 5v5 get their own rows, with a one-line summary on the closed row.
  const sk = rows.find((x) => x.season === cur)?.sk;
  const onIce = (k: string) => formatValue(metric(k)!, metric(k)!.get(me!));
  const bars = (group: string) => (
    <>
      <PercentileBars r={me!} pct={ranks} groupWord={`${poolN} ${groupWord}`} isCurrent only={group} pool={poolOf(league, me!, minToi)} />
      <KeyLine items={[...shapeKey(`all ${poolN} ${groupWord} (${minToi}+ min)`), ["Top right", "his percentile among them"]]} />
      {under && me && <Text size="xs" c="dimmed">He's under the minimum ({Math.round(me.toi)} minutes), so read with care.</Text>}
      <ColumnGuide title="What the bars measure" terms={BAR_GROUPS.find((g) => g.title === group)!.keys.map((k) => {
        const m = metric(k)!;
        return { term: m.label, def: m.def };
      })} />
    </>
  );
  const shootingFold: Fold | null = me && sk && who ? {
    id: "shooting", title: "Shooting and scoring", aside: <MiniBullet v={me.g} tick={me.ixg} max={Math.max(me.g, me.ixg) * 1.1 || 1} />,
    hint: `${goalsOnExpected(me)}${sk.a == null ? "" : ` · ${sk.g + sk.a} points`}`,
    body: (
      <>
        {(() => {
          const gm = metric("g_minus_ixg")!, vd = verdictOf(gm, me);
          return (
            <Answer small title={<>{goalsOnExpected(me)}: <span className={vd === "good" || vd === "bad" ? vd : ""}>{vd === "good" ? "more than luck usually gives" : vd === "bad" ? "fewer than luck usually costs" : "within normal luck"}</span></>}
              sub={sk.a == null ? undefined : `${sk.a} assists${sk.a1 != null && sk.a2 != null ? ` (${sk.a1} primary, ${sk.a2} secondary)` : ""} · ${sk.g + sk.a} points in ${sk.gp} games.`} />
          );
        })()}
        {bars("Shooting")}
        <Title order={3}>Where his shots came from</Title>
        <SkaterShots {...who} season={cur} />
      </>
    ),
  } : null;
  // penalties drawn and taken: a real, repeatable skill (claude/penalty-value-test.md), shown apart from pELO and the model
  const pen = sk && sk.pen_drawn != null && sk.pen_taken != null ? sk : null;
  const worth = pen?.pen_fc_goals ?? pen?.pen_fc_goals82, worthSe = pen?.pen_fc_goals_se ?? pen?.pen_fc_goals82_se, worthGames = pen?.pen_fc_games ?? 82;
  const penaltiesFold: Fold | null = pen ? {
    id: "penalties", title: "Penalties drawn and taken", aside: <MiniPair left={pen.pen_taken!} right={pen.pen_drawn!} />,
    hint: `${pen.pen_drawn} drawn · ${pen.pen_taken} taken${worth != null ? ` · about ${Math.abs(worth) < 0.05 ? "" : worth > 0 ? "+" : "−"}${Math.abs(worth).toFixed(1)} goals a season` : ""}`,
    body: (
      <>
        {(() => {
          const m = worthSe == null ? null : z() * worthSe;
          const cls = worth == null || m == null ? "even" : worth - m > 0 ? "good" : worth + m < 0 ? "bad" : "even";
          const sg = (v: number, d: number) => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(d)}`;
          return (
            <>
              <Answer small title={worth == null ? `${pen.pen_drawn} drawn, ${pen.pen_taken} taken` : <>{cls === "good" ? "Draws more than he takes" : cls === "bad" ? "Takes more than he draws" : "Can't tell from average yet"}: <span className={cls === "even" ? "" : cls}>{sg(worth, 1)}</span> goals a season</>}
                sub={`${pen.pen_drawn} drawn, ${pen.pen_taken} taken this season.`} />
              <PartRows groups={[
                { label: "This season", unit: "net penalties vs an average player with his minutes", rows: [
                  { label: "Drawn minus taken", v: pen.pen_net_rel ?? null, m: pen.pen_net_rel_se == null ? null : z() * pen.pen_net_rel_se, fmt: (x) => sg(x, 1) }] },
                { label: "Worth", unit: `goals over ${worthGames} games, up to three seasons`, rows: [
                  { label: "Goals a season", v: worth ?? null, m, fmt: (x) => sg(x, 1), note: "× 0.18 goals per net penalty" }] },
              ]} />
            </>
          );
        })()}
        <Text size="xs" c="dimmed" className="prose" mt={6}>A real, repeating skill (tested 2015-16 to 2025-26), worth up to about two goals a season. Not part of pELO.</Text>
      </>
    ),
  } : null;
  const onIceFold: Fold | null = me ? {
    id: "onice", title: "On-ice 5v5", aside: me.oi_xgf_pct_5v5 != null && <MiniBullet v={me.oi_xgf_pct_5v5} tick={0.5} max={1} />, hint: `${onIce("xgf_pct")} of expected goals · ${onIce("gf_ga")} goal difference`, body: (() => {
      const vd = verdictOf(metric("xgf_pct")!, me);
      return (
        <>
          <Answer small title={(me.gp_shifts ?? me.gp) < 10 ? `Too few games to judge yet: ${me.gp_shifts ?? me.gp} of 10 with a shift chart` : <>His team gets <span className={vd === "good" || vd === "bad" ? vd : ""}>{onIce("xgf_pct")}</span> of the chances with him on: {vd === "good" ? "clearly more than half" : vd === "bad" ? "clearly less than half" : "can't tell from even yet"}</>}
            sub={`5v5 goals ${me.oi_gf_5v5 ?? "–"} for, ${me.oi_ga_5v5 ?? "–"} against. Raw results, not adjusted for teammates or opponents (that's 5v5 Impact, above).`} />
          {bars("On-ice 5v5")}
        </>
      );
    })(),
  } : null;
  const impactParts: Now["impact"] = rating && rating.ev_net != null && rating.ev_net_se != null && rating.ev_off != null && rating.ev_off_se != null && rating.ev_def != null && rating.ev_def_se != null
    ? { net: { v: rating.ev_net, se: rating.ev_net_se }, off: { v: rating.ev_off, se: rating.ev_off_se }, def: { v: rating.ev_def, se: rating.ev_def_se }, minutes: rating.ev_toi ?? 0 } : null;
  const careerFold: Fold | null = !goalie && info?.birth_date ? {
    id: "career", title: "For his age and experience", aside: <MiniAge age={ageInSeason(info.birth_date, meta.data.current_season)} />, hint: `Points, ixG, offence and defence against ${onDefence ? "defencemen" : "forwards"} the same age, or as far into their careers`,
    body: <CareerCompare defence={onDefence} id={id} birth={info.birth_date} season={meta.data.current_season} teams={sk?.teams ?? null} impact={impactParts} />,
  } : null;
  const outlookAge = info?.birth_date ? ageInSeason(info.birth_date, meta.data.current_season) : 0;
  const outlookFold: Fold | null = me && info?.birth_date && outlookAge >= AGES[0] && outlookAge <= AGES[1] ? {
    id: "outlook", title: "Where players like him ended up", aside: <MiniAge age={outlookAge} ahead />, hint: `The ${onDefence ? "defencemen" : "forwards"} most like him at his age, and their offence and defence a few years later`,
    body: <PlayerOutlook defence={onDefence} id={id} name={name} birth={info.birth_date} season={meta.data.current_season} teams={sk?.teams ?? null} impact={impactParts} />,
  } : null;
  // two groups, so the page doesn't jump between this season and the long view
  const thisSeason = (list: Fold[]) => list.map((f) => ({ ...f, group: `This season, ${seasonLabel(cur)}` }));
  const longView = (list: Fold[]) => list.map((f) => ({ ...f, group: "Career" }));
  const history: Fold[] = rating || me ? [{ id: "history", title: "Rating over time", hint: "5v5, offence, defence, special teams, finishing", aside: <MiniLine v={minis?.rating ?? []} at={0} span={20} />,
    body: <RatingHistory playerId={id} goalie={false} past={careerFile} /> }] : [];
  const folds: Fold[] = goalie ? [
    ...thisSeason(gkWho ? [
      { id: "trend", title: "Season trend and runs", hint: "Goals saved above expected, hot and cold stretches", aside: <MiniLine v={(minis?.games ?? []).map((_, i, g) => g.slice(0, i + 1).reduce((a, x) => a + x, 0))} at={0} />, body: <GoalieTrend {...gkWho} /> },
      { id: "shots", title: "Shot map", hint: "Where the shots he faced came from, and where he saves or allows more than expected", aside: <MiniShots shots={minis?.shots} />, body: <GoalieShotMaps {...gkWho} /> },
      { id: "games", title: "Game by game", hint: "Every game against normal luck, and the last 10", aside: <MiniBars v={minis?.games ?? []} />, body: (
        <>
          <GoalieByGame {...gkWho} />
          <Title order={3}>Last 10 games</Title>
          <GoalieLast10 {...gkWho} />
        </>
      ) },
    ] : []),
    ...longView([seasonsFold,
      ...(rating ? [{ id: "history", title: "Rating over time", hint: "His talent estimate by date", aside: <MiniLine v={minis?.rating ?? []} at={0} span={8} />, body: <RatingHistory playerId={id} goalie /> }] : [])]),
  ] : [
    ...thisSeason([
      ...(shootingFold ? [shootingFold] : []),
      ...(onIceFold ? [onIceFold] : []),
      ...(penaltiesFold ? [penaltiesFold] : []),
      ...(me && who ? [
        { id: "deployment", title: "Deployment", hint: "His team, linemates, usage, what's behind his numbers", aside: rating && sk && <MiniStack v={[sk.toi_5v5 ?? 0, rating.pp_toi ?? 0, rating.pk_toi ?? 0]} />, body: (
          <>
            <ContextPanel id={id} name={me.name} teams={me.teams} season={cur} evPerGame={evPerGame} answer />
            {me.teams.includes("/") && <><Title order={3}>This season, by team</Title><TeamSplits season={cur} who={[who]} /></>}
            <SkaterUsage {...who} pos={me.pos} season={cur} />
          </>
        ) },
        { id: "games", title: "Form and game by game", hint: "Season trend and last 10 games", aside: <MiniBars v={minis?.games ?? []} />, body: (
          <>
            <SkaterForm {...who} season={cur} />
            <Title order={3}>Game by game</Title>
            <GameByGame key={id} season={cur} who={[who]} />
            <Title order={3}>Last 10 games</Title>
            <GameLog season={cur} who={who} />
          </>
        ) },
      ] : []),
    ]),
    ...longView([seasonsFold, ...(careerFold ? [careerFold] : []), ...(outlookFold ? [outlookFold] : []), ...history]),
  ];

  return (
    <Stack gap="lg">
      <StickyName watch={title} name={name} team={team} sub={[posLabel(info?.position), info?.birth_date && `age ${age(info.birth_date, meta.data.as_of)}`].filter(Boolean).join(", ")} />
      <Anchor component={Link} to={goalie ? "/goalies" : "/skaters"} size="sm">
        <Group gap={4}><IconArrowLeft size={14} />{goalie ? "Goalies" : "Skaters"}</Group>
      </Anchor>
      <div>
        {team && <div style={{ marginBottom: 12 }}><TeamBand code={team} /></div>}
        <PageTitle name={name} />
        <Title order={1} ref={setTitle}>{name}</Title>
        <Text c="dimmed" size="sm">
          {team && <><TeamChip code={team} to />{", "}</>}
          {[posLabel(info?.position), info?.shoots && `shoots ${info.shoots}`, info?.birth_date && `age ${age(info.birth_date, meta.data.as_of)}`]
            .filter(Boolean).join(", ")}
        </Text>
        {(() => {
          const now = rows.find((x) => x.season === cur);
          const line = goalie ? (now?.gk ? `${now.gk.gp} GP · ${pct(now.gk.sv_pct)} save % · ${now.gk.ga + (now.gk.ps_ga ?? 0)} goals allowed${now.gk.g ? ` · ${now.gk.g} ${now.gk.g === 1 ? "goal" : "goals"} scored` : ""}` : null)
            : now?.sk ? `${now.sk.gp} GP · ${now.sk.g} G · ${now.sk.a ?? "–"} A · ${now.sk.a == null ? "–" : now.sk.g + now.sk.a} PTS · ${mmss(now.sk.toi / Math.max(now.sk.gp, 1))} a game` : null;
          return line ? <Text className="player-head-line num" mt={2}>{seasonLabel(cur)}: {line}</Text> : null;
        })()}
        {!goalie && <PlayerRole id={id} current={meta.data.current_season} />}
        {!goalie && <Anchor component={Link} to={`/compare?a=${id}`} size="sm">Compare with another skater</Anchor>}
      </div>
      {rating && !goalie && me && <SkaterTop me={me} rating={rating} pct={ranks.get(id)} league={poolOf(league, me, minToi)}
        pool={`${poolN} ${groupWord} (${minToi}+ min)${under ? `; he has only ${Math.round(me.toi)} minutes, so read ranks with care` : ""}`} through={`${seasonLabel(rating.season)}, through ${niceDate(meta.data.last_game, false)}`} />}
      {goalie && (rating || gkNow) && <GoalieTop rating={rating} row={gkNow} through={`through ${niceDate(meta.data.last_game, false)}`} />}

      <FoldSections key={id} items={folds} />
    </Stack>
  );
}


const FIRST_TABLE = 20242025;   // the site's own season tables start here

type Earlier = { season: number; player_id: number; team: string; gp: number; g: number; a: number; toi: number; ixg: number; oi_xgf_pct_5v5: number | null; rel_xgf_pct_5v5: number | null };

type ImpactFile = "career.json" | "career_d.json";
type ImpactParts = [number | null | undefined, number | null | undefined][];   // [value, standard error]: 5v5, offence, defence

/** The three Impact cells of a "By season" row: `now` this season, the rebuilt end-of-season ratings in career.json for
 *  finished ones. 2010-11 is left out, as on the charts: the first season of the chain has no prior. */
function ImpactCells({ id, file, season, now }: { id: number; file: ImpactFile; season: number | string; now?: ImpactParts | null }) {
  const past = useLoad(`season-impact-${file}`, () => loadJson<CareerFile>(file));
  const r = Number(season) > 20102011 ? past.data?.players[id]?.i?.find((x) => x[0] === Number(season)) : undefined;
  const parts: ImpactParts = now ?? (r ? [[r[2], r[3]], [r[5], r[6]], [r[7], r[8]]] : [[null, null], [null, null], [null, null]]);
  return parts.map(([v, se], i) => (
    <Table.Td key={i} ta="right"><Signed v={v} margin={se == null ? null : z() * se} /></Table.Td>
  ));
}

/** "By season" rows from before the site's season tables, from career_history.csv. */
function EarlierSeasons({ id, file, seasonAge }: { id: number; file: ImpactFile; seasonAge: (s: string) => number | string }) {
  const all = useLoad("career-history", () => loadCsv<Earlier>("career_history.csv"));
  return (all.data ?? []).filter((r) => r.player_id === id).reverse().map((r) => (
    <Table.Tr key={r.season}><Table.Td>{seasonLabel(String(r.season))}</Table.Td><Table.Td ta="right">{seasonAge(String(r.season))}</Table.Td><Table.Td><TeamCodes teams={r.team} /></Table.Td><Table.Td ta="right">{r.gp}</Table.Td><Table.Td ta="right">{r.g}</Table.Td><Table.Td ta="right">{r.a}</Table.Td><Table.Td ta="right">{r.g + r.a}</Table.Td><Table.Td ta="right" className="num">{mmss(r.toi / r.gp)}</Table.Td><Table.Td ta="right" className="num">{fmt(r.ixg, 1)}</Table.Td><Table.Td ta="right" className="num">{pct(r.oi_xgf_pct_5v5)}</Table.Td><Table.Td ta="right"><Signed v={r.rel_xgf_pct_5v5} scale={100} digits={1} /></Table.Td><ImpactCells id={id} file={file} season={r.season} /></Table.Tr>
  ));
}

type Mine = { id: number; name: string; teams: string; season: string };

/** A goalie's "By season" rows from before the site's season tables, from goalie_history.csv. */
function EarlierGoalieSeasons({ id, seasonAge }: { id: number; seasonAge: (s: string) => number | string }) {
  const all = useLoad("goalie-history", () => loadCsv<GoalieSeasonRow>("goalie_history.csv"));
  return (all.data ?? []).filter((r) => r.player_id === id && r.season < FIRST_TABLE).reverse().map((r) => (
    <Table.Tr key={r.season}><Table.Td>{seasonLabel(String(r.season))}</Table.Td><Table.Td ta="right">{seasonAge(String(r.season))}</Table.Td><Table.Td><TeamCodes teams={r.team} /></Table.Td><Table.Td ta="right">{r.gp}</Table.Td><Table.Td ta="right">{r.ga}</Table.Td><Table.Td ta="right" className="num">{pct(1 - r.ga / r.sog)}</Table.Td><Table.Td ta="right"><Signed v={r.xga - r.ga} digits={1} margin={z() * Math.sqrt(r.xga)} /></Table.Td><Table.Td ta="right" className="num">{fmt(r.xga, 1)}</Table.Td></Table.Tr>
  ));
}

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
      <Title order={4}>Ice time</Title>
      <UsagePanel games={mine} teamRows={team.data} id={who.id} pos={pos} compact />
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
<FormChart games={mine} />
  ) : null;
}
