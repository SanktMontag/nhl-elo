// A PWHL player's page, built like the NHL one: heading, an answer with ranges, then fold-open rows.
import { Anchor, Group, Stack, Table, Text, Title } from "@mantine/core";
import { IconArrowLeft } from "@tabler/icons-react";
import { useState } from "react";
import { Link, useParams } from "react-router";
import { FoldSections, type Fold } from "../components/FoldSections";
import { ColumnGuide } from "../components/Guide";
import { KeyLine } from "../components/Answer";
import { UsagePanel } from "../components/FormUsage";
import { MiniBars, MiniBullet, MiniLine, MiniStack } from "../components/Minis";
import { PercentileBars } from "../components/PercentileBars";
import { shapeKey } from "../components/LeagueShape";
import { poolOf } from "../lib/leagueShape";
import { PwhlGoalieTop, pwhlGoals, PwhlSkaterTop } from "../components/PwhlPlayerTop";
import { RatingHistory } from "../components/RatingHistory";
import { ShotHeat } from "../components/ShotHeat";
import { StickyName } from "../components/StickyName";
import { TeamBand, TeamChip, TeamCodes } from "../components/TeamStripe";
import { mmss, niceDate, pct, Signed, z } from "../format";
import { ageOn } from "../lib/age";
import { posLabel } from "../lib/position";
import { goalieRows, gsaxMargin, talentAt, talentHistory } from "../lib/pwhlGoalies";
import { MISSES_NOTE } from "../lib/pwhlRate";
import { season, usePwhlNights, type Pwhl, type PwhlEntry } from "../lib/pwhl";
import { minToiFor, PWHL_BARS, PWHL_METRICS, pwhlMetric, pwhlMetricFor, skaterRows } from "../lib/pwhlSkaters";
import { formatValue, percentiles, posGroup, qualifies, verdictOf } from "../lib/skaters";
import { PageTitle } from "../lib/usePageTitle";
import { Note, Page } from "./Pwhl";

const Missing = () => <Text>No player with that address. <Anchor component={Link} to="/pwhl">Back to PWHL</Anchor></Text>;
const find = (d: Pwhl, id: number) => d.skaters.find((x) => x.id === id) ?? d.goalies.find((x) => x.id === id);

/** Season by season, with the NHL page's columns where the data has them. */
function BySeason({ d, p }: { d: Pwhl; p: PwhlEntry }) {
  const goalie = p.pos === "G";
  const years = Object.keys((goalie ? p.net : p.reg) ?? {}).map(Number).sort((a, b) => b - a);
  const heads = goalie ? ["GP", "GA", "Sv%", "GSAx", "xGA", "Talent"] : ["GP", "G", "A", "PTS", "TOI/GP", "ixG", "ixG/60", "Finishing"];
  return (
    <>
      <Table.ScrollContainer minWidth={goalie ? 520 : 680}>
        <Table striped fz="sm" verticalSpacing={4} withTableBorder>
          <Table.Thead><Table.Tr><Table.Th>Season</Table.Th><Table.Th ta="right">Age</Table.Th><Table.Th>Team</Table.Th>{heads.map((h) => <Table.Th key={h} ta="right">{h}</Table.Th>)}</Table.Tr></Table.Thead>
          <Table.Tbody>{years.map((y) => {
            if (goalie) {
              const r = goalieRows(d, y).find((x) => x.id === p.id)!, t = talentAt(p, y);
              return (
                <Table.Tr key={y}><Table.Td>{season(y)}</Table.Td><Table.Td ta="right">{r.age ?? "–"}</Table.Td><Table.Td><TeamCodes pwhl teams={r.teams} /></Table.Td>
                  <Table.Td ta="right">{r.gp}</Table.Td><Table.Td ta="right">{r.ga}</Table.Td><Table.Td ta="right" className="num">{pct(r.sv_pct)}</Table.Td>
                  <Table.Td ta="right"><Signed v={r.gsax} digits={1} margin={gsaxMargin(r)} /></Table.Td><Table.Td ta="right" className="num">{r.xga.toFixed(1)}</Table.Td>
                  <Table.Td ta="right">{t ? <Signed v={t.rating} digits={1} margin={z() * t.se} /> : "–"}</Table.Td></Table.Tr>
              );
            }
            const r = skaterRows(d, y).find((x) => x.player_id === p.id)!;
            return (
              <Table.Tr key={y}><Table.Td>{season(y)}</Table.Td><Table.Td ta="right">{r.age ?? "–"}</Table.Td><Table.Td><TeamCodes pwhl teams={r.teams} /></Table.Td>
                <Table.Td ta="right">{r.gp}</Table.Td><Table.Td ta="right">{r.g}</Table.Td><Table.Td ta="right">{r.a}</Table.Td><Table.Td ta="right">{r.g + r.a!}</Table.Td>
                <Table.Td ta="right" className="num">{mmss(r.toi / r.gp)}</Table.Td><Table.Td ta="right" className="num">{r.ixg.toFixed(1)}</Table.Td><Table.Td ta="right" className="num">{r.ixg_per60?.toFixed(2) ?? "–"}</Table.Td>
                <Table.Td ta="right">{r.finish == null ? "–" : <span className={`num ${verdictOf(pwhlMetric("finish")!, r)}`}>{r.finish.toFixed(2)}×</span>}</Table.Td></Table.Tr>
            );
          })}</Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      <Text size="xs" c="dimmed" className="prose">{goalie
        ? "Regular season, raw results, luck included. GSAx: goals saved above expected, scaled so the average goalie each season is 0. Talent: goals saved per 100 expected over every season up to that one, playoffs included, pulled toward average."
        : "Regular season; Finishing also counts playoffs. Finishing: goals per expected goal over every season up to that one, pulled toward average (1.00×)."}</Text>
    </>
  );
}

/** Where she ranks on one group of stats, as on the NHL page. */
function Bars({ d, p, group: title }: { d: Pwhl; p: PwhlEntry; group: string }) {
  const all = skaterRows(d, d.current_season), me = all.find((r) => r.player_id === p.id)!, min = minToiFor(d, d.current_season);
  const group = posGroup(me.pos), word = group === "D" ? "defenders" : "forwards";
  const n = all.filter((r) => posGroup(r.pos) === group && qualifies(r, min)).length;
  return (
    <>
      <PercentileBars r={me} pct={percentiles(all, min, PWHL_METRICS, new Set([p.id]))} groupWord={`${n} ${word}`} isCurrent only={title} bars={PWHL_BARS} pool={poolOf(all, me, min)} of={pwhlMetricFor(d)} />
      <KeyLine items={[...shapeKey(`all ${n} ${word} (${min}+ min)`), ["Top right", "her percentile among them"]]} />
      {!qualifies(me, min) && <Text size="xs" c="dimmed">She's under the minimum ({Math.round(me.toi)} minutes), so read with care.</Text>}
      <ColumnGuide title="What the bars measure" terms={PWHL_BARS.find((g) => g.title === title)!.keys.map((k) => ({ term: pwhlMetric(k)!.label, def: pwhlMetric(k)!.def }))} />
    </>
  );
}

function GameLog({ d, p }: { d: Pwhl; p: PwhlEntry }) {
  const games = new Map(d.games.map((g) => [g.id, g])), goalie = p.pos === "G";
  return (
    <Table fz="sm" withTableBorder>
      <Table.Thead><Table.Tr><Table.Th>Game</Table.Th>{(goalie ? ["Faced", "xGA", "Min"] : ["G-A", "Shots", "ixG"]).map((h) => <Table.Th key={h} ta="right">{h}</Table.Th>)}</Table.Tr></Table.Thead>
      <Table.Tbody>{[...p.log].reverse().map(([gid, g, a, min, shots, xg]) => {
        const game = games.get(gid)!;
        return (
          <Table.Tr key={gid}><Table.Td><Anchor component={Link} to={`/pwhl/game/${gid}`} size="sm">{niceDate(game.date, false)} · {game.away} at {game.home}</Anchor></Table.Td>
            {(goalie ? [shots, xg.toFixed(1), Math.round(min)] : [`${g}-${a}`, shots, xg.toFixed(2)]).map((v, i) => <Table.Td key={i} ta="right" className="num">{v}</Table.Td>)}</Table.Tr>
        );
      })}</Table.Tbody>
    </Table>
  );
}

function Body({ d, p }: { d: Pwhl; p: PwhlEntry }) {
  const [title, setTitle] = useState<HTMLHeadingElement | null>(null);
  const goalie = p.pos === "G", cur = d.current_season, age = ageOn(p.born, d.through);
  const sub = [goalie ? "G" : posLabel(p.spot ?? p.pos), age != null && `age ${age}`, p.former && `formerly ${p.former}`].filter(Boolean).join(", ");
  const me = goalie ? undefined : skaterRows(d, cur).find((r) => r.player_id === p.id);
  const nights = usePwhlNights(), mine = goalie ? [] : (nights.data?.rows ?? []).filter((r) => r.player_id === p.id);
  const net = goalie ? goalieRows(d, cur).find((r) => r.id === p.id) : undefined;
  const map = <ShotHeat pwhl goalie={goalie} id={p.id} season={String(cur)} gameIds={p.log.map((l) => l[0])} />;
  const group = `This season, ${season(cur)}`, talents = goalie ? talentHistory(p) : [];
  const folds: Fold[] = [
    ...(me ? [{ id: "shooting", group, title: "Shooting and scoring", aside: <MiniBullet v={me.g} tick={me.ixg} max={Math.max(me.g, me.ixg) * 1.1 || 1} />,
      hint: `${pwhlGoals(me)} · ${me.g + me.a!} points`,
      body: <><Bars d={d} p={p} group="Shooting" /><Title order={3}>Where her shots came from</Title>{map}</> }] : []),
    ...(me && me.oi_xgf_pct_5v5 != null ? [{ id: "on-ice", group, title: "On-ice results at 5v5", hint: `Her team had ${pct(me.oi_xgf_pct_5v5)} of the chances with her on the ice${me.rel_xgf_pct_5v5 == null ? "" : `, ${formatValue(pwhlMetric("rel_xgf")!, me.rel_xgf_pct_5v5)} points on her team without her`}`,
      aside: null, body: <><Text size="sm" c="dimmed" className="prose">Linemates, usage and opponents are baked in, and PWHL shift records are rough. No colour until 10 games.</Text><Bars d={d} p={p} group="On-ice 5v5" /></> }] : []),
    ...(goalie && p.log.length ? [{ id: "shots", group, title: "Shot map", hint: "Where the shots she faced came from", body: map }] : []),
    ...(mine.length ? [{ id: "deployment", group, title: "Deployment", hint: "Ice time at 5v5, on the power play and on the kill",
      aside: <MiniStack v={(["toi_5v5", "toi_pp", "toi_pk"] as const).map((k) => mine.reduce((t, r) => t + (r[k] ?? 0), 0))} />,
      body: <UsagePanel games={mine} teamRows={nights.data!.rows} id={p.id} pos={p.pos} compact /> }] : []),
    ...(p.log.length ? [{ id: "games", group, title: "Game by game", hint: goalie ? "Shots faced and expected goals against" : "Goals, assists, shots and chances",
      aside: <MiniBars v={p.log.map((l) => l[5])} />, body: <GameLog d={d} p={p} /> }] : []),
    { id: "seasons", group: "Career", title: "By season", hint: "Season-by-season results", body: <BySeason d={d} p={p} /> },
    ...(goalie && (p.track?.length ?? 0) > 1 ? [{ id: "history", group: "Career", title: "Rating over time", hint: "Her talent estimate after every game since 2023-24",
      aside: <MiniLine v={talents.map((h) => 100 * (1 - h.gk_q!))} at={0} span={8} />,
      body: <><RatingHistory playerId={p.id} goalie given={talents} /><Text size="xs" c="dimmed" className="prose">Each point pools her games up to that day, playoffs included; each season's expected goals are scaled once, for the whole season. {MISSES_NOTE}</Text></> }] : []),
  ];
  return (
    <Stack gap="lg">
      <StickyName pwhl watch={title} name={p.name} team={p.team} sub={sub} />
      <Anchor component={Link} to={goalie ? "/pwhl/goalies" : "/pwhl/skaters"} size="sm"><Group gap={4}><IconArrowLeft size={14} />{goalie ? "Goalies" : "Skaters"}</Group></Anchor>
      <div>
        <div style={{ marginBottom: 12 }}><TeamBand pwhl code={p.team} /></div>
        <PageTitle name={p.name} />
        <Title order={1} ref={setTitle}>{p.name}</Title>
        <Text c="dimmed" size="sm"><TeamChip pwhl to code={p.team} />{", "}{sub}</Text>
        {net && <Text className="player-head-line num" mt={2}>{season(cur)}: {net.gp} GP · {pct(net.sv_pct)} save % · {net.ga} goals allowed</Text>}
        {me && <Text className="player-head-line num" mt={2}>{season(cur)}: {me.gp} GP · {me.g} G · {me.a} A · {me.g + me.a!} PTS · {mmss(me.toi / me.gp)} a game</Text>}
        <Anchor component={Link} to={`/pwhl/compare?a=${p.id}`} size="sm">Compare with another player</Anchor>
      </div>
      {goalie ? <PwhlGoalieTop d={d} p={p} /> : <PwhlSkaterTop d={d} p={p} />}
      <FoldSections items={folds} />
      <Note />
    </Stack>
  );
}

export function PwhlPlayerPage() {
  const id = Number(useParams().id);
  return <Page>{(d) => { const p = find(d, id); return p ? <Body key={id} d={d} p={p} /> : <Missing />; }}</Page>;
}

/** One side of the compare page. */
export function PwhlPlayerBlock({ d, id }: { d: Pwhl; id: number }) {
  const p = find(d, id);
  if (!p) return <Missing />;
  return (
    <>
      <Group gap="sm"><TeamChip pwhl to home code={p.team} /><Title order={2}><Anchor component={Link} to={`/pwhl/player/${p.id}`} inherit>{p.name}</Anchor></Title></Group>
      {p.pos === "G" ? <PwhlGoalieTop d={d} p={p} /> : <PwhlSkaterTop d={d} p={p} />}
      <BySeason d={d} p={p} />
    </>
  );
}
