// The NHL home and Games pages on PWHL data: same sections, order and rows.
import { Group, SegmentedControl, Select, Stack, Text, Title } from "@mantine/core";
import { useSyncExternalStore } from "react";
import { useSearchParams } from "react-router";
import { Answer, CLEAR_FAVOURITE, Glyph, KeyLine, PlayerRows, RACE_CLEAR, RaceRows, ResultList, TeamRows, type RaceTeam } from "../components/Answer";
import { FoldSections } from "../components/FoldSections";
import { MiniRanges } from "../components/Minis";
import { TeamWaffle } from "../components/TeamWaffle";
import { niceDate, z } from "../format";
import { getLevel } from "../lib/confidence";
import { leaderMinimums } from "../lib/minimums";
import { isUpset } from "../lib/overview";
import { getPwhlTeam, season, subscribePwhlTeam, type Pwhl } from "../lib/pwhl";
import { goalieRows, gsaxMargin } from "../lib/pwhlGoalies";
import { creation, minToiFor, skaterRows } from "../lib/pwhlSkaters";
import { eloWeek, pwhlRealOrGrey } from "../lib/pwhlTeams";
import { GameKey, nights, Note, Page, pwhlNight, shortSeason, SlateKey, TeamPicker, UpcomingRows, YourTeam } from "./Pwhl";

const last = (n: string) => n.split(" ").slice(1).join(" ") || n;

export function Race({ d, more = true }: { d: Pwhl; more?: boolean }) {
  if (!d.odds) return null;
  const parts = [...new Set(d.odds.rows.map((r) => r.conference))].sort().map((c) => ({ c, ts: d.odds!.rows.filter((r) => r.conference === c).map((r): RaceTeam => {
    const t = d.teams.find((x) => x.code === r.code);
    return { code: r.code, elo: t?.elo ?? 1500, eloWeek: t ? eloWeek(t, d.through) : null, proj: r.mean, p10: r.low, p90: r.high, playoffs: r.playoffs };
  }) }));
  const grey = (ts: RaceTeam[]) => ts.filter((t) => t.playoffs < RACE_CLEAR && t.playoffs > 1 - RACE_CLEAR).length;
  return (
    <Stack gap={6}>
      <Answer kicker={`The playoff race · ${d.odds.sims.toLocaleString("en-US")} simulated seasons`} to={more ? "/pwhl/outlook" : undefined} more="Outlook"
        title={`${parts.map((p) => `${grey(p.ts)} of ${p.ts.length} ${p.c}`).join(" and ")} teams are still in the grey area.`}
        sub={`Four of six in each conference make it, so 67% is no information. ${RACE_CLEAR * 100}% or more counts as in, ${Math.round((1 - RACE_CLEAR) * 100)}% or less as out.`} />
      <div className="race-pair">{parts.map((p) => <div key={p.c}><Text className="kicker" mb={4}>{p.c}</Text><RaceRows teams={p.ts} spots={4} at={d.odds!.cut?.[p.c]} /></div>)}</div>
      <KeyLine items={[[<Glyph kind="band" />, "points in 8 of 10 seasons"], [<Glyph kind="cut" />, "last playoff spot"], [<Glyph kind="settled" />, "settled"], ["▲▼", "ELO change from results, past week"]]} />
    </Stack>
  );
}

export function PwhlOverview() {
  const mine = useSyncExternalStore(subscribePwhlTeam, getPwhlTeam, () => null);
  return <Page>{(d) => {
    const t = d.teams.find((x) => x.code === mine), night = nights(d.games)[0], rog = pwhlRealOrGrey(d);
    const next = d.schedule.filter((g) => g.date === d.schedule[0].date), made = creation(d), min = minToiFor(d, d.current_season);
    const skaters = skaterRows(d, d.current_season), info = new Map(skaters.map((r) => [r.player_id, r]));
    const creators = [...made].flatMap(([id, c]) => { const r = info.get(id); return r && r.toi >= min ? [{ id, name: r.name, team: r.team, v: c.v - c.avg, m: c.m, group: c.group }] : []; }).sort((a, b) => b.v - a.v);
    const clear = creators.filter((r) => r.v - r.m > 0).length, UNIT = "ixG per 60 above an average forward or defender";
    const minIxg = leaderMinimums(16 * d.games.filter((g) => g.regular).length * 2 / d.teams.length).ixg;   // 16: that function counts 32-team league games
    const shooters = skaters.filter((r) => r.ixg >= minIxg).map((r) => ({ id: r.player_id, name: r.name, team: r.team, v: r.g_minus_ixg, m: z() * Math.sqrt(r.ixg) })).sort((a, b) => b.v - a.v);
    const hot = shooters.slice(0, 3), cold = shooters.slice(-3).reverse(), odd = [shooters.filter((x) => x.v > x.m).length, shooters.filter((x) => -x.v > x.m).length];
    const nets = goalieRows(d, d.current_season).filter((g) => g.gp >= 3).map((g) => ({ id: g.id, name: g.name, team: g.team, v: g.gsax, m: gsaxMargin(g) })).sort((a, b) => b.v - a.v);
    const beyond = nets.filter((g) => Math.abs(g.v) > g.m).length;
    return (
      <Stack gap="xl">
        <div className="hero">
          <hr className="answer-rule" />
          <Text className="kicker">PWHL · {season(d.current_season)} · through {niceDate(d.through, false)}</Text>
          <Title order={1} className="hero-title">{rog ? `${rog.grey} of ${rog.teams.length} teams are still in the grey area.` : "Too early to rate anyone this season."}</Title>
          <Text size="md" mt={4} className="prose">Blue or red when it's clear. Grey when it isn't.</Text>
          {rog && <TeamWaffle rows={rog.teams} what="expected goals" />}
          <Text size="xs" c="dimmed" mt={6} className="prose">{shortSeason(d)}</Text>
          {!t && <Group gap="sm" mt="sm" wrap="nowrap"><Text size="sm" fw={500} style={{ whiteSpace: "nowrap" }}>Your team:</Text><TeamPicker teams={d.teams} value={null} /></Group>}
        </div>
        {t && <YourTeam d={d} t={t} />}
        <div className="home-pair">
          {night && (() => {
            const rows = night.games.map(pwhlNight), n = rows.length, of = (v: string) => rows.filter((g) => g.verdict === v).length;
            const close = n - of("earned") - of("stole"), upsets = rows.filter((g) => isUpset(g.winnerChance)).length;
            return (
              <Stack gap={6}>
                <Answer kicker={`Latest games · ${niceDate(night.date, false)} · ${n} ${n === 1 ? "game" : "games"}`} to="/pwhl/games" more="All games"
                  title={n === 1 ? (close ? "Close on the chances." : `${rows[0].winner} ${of("earned") ? "carried the play" : "won against the play"}.`) : close === n ? "Every game was close on the chances." : `${of("earned")} of ${n} winners carried the play.`}
                  sub={[close && close < n ? `${close} ${close === 1 ? "was" : "were"} close` : "", of("stole") && n > 1 ? `${of("stole")} won against the play` : "",
                    upsets ? `${upsets} ${upsets === 1 ? "upset" : "upsets"} by the odds` : "no upsets by the odds"].filter(Boolean).join(" · ").replace(/^n/, "N") + "."} />
                <ResultList pwhl games={rows} /><GameKey />
              </Stack>
            );
          })()}
          {next.length > 0 && (
            <Stack gap={6}>
              <Answer kicker={`Next up · ${niceDate(next[0].date, false)}`} to="/pwhl/games" more="All games" title={(() => {
                const c = next.filter((g) => Math.abs(g.home_chance - 0.5) * 100 >= CLEAR_FAVOURITE - 50).length;
                return c === 0 ? "No clear favourite." : `${c} of ${next.length} ${next.length === 1 ? "game has" : "games have"} a clear favourite.`;
              })()} sub="Tap a game for its preview." />
              <UpcomingRows games={next} /><SlateKey />
            </Stack>
          )}
        </div>
        <Race d={d} />
        <div className="home-pair wide2">
          {rog && (
            <Stack gap="sm">
              {(() => {
                const list = [...rog.better, ...rog.flattered], sure = list.filter((r) => r.verdict !== "even").length;
                return <Answer kicker="Real or grey? · records vs chances" to="/pwhl/teams" more="All teams"
                  title={!list.length ? "Every record matches its play, so far." : `${list.length} ${list.length === 1 ? "team's record and play point" : "teams' records and play point"} opposite ways.`}
                  sub={`${sure === 0 ? "None clearly yet: every one of their chance shares is still inside the grey band." : `${sure} of them clearly.`}`} />;
              })()}
              <TeamRows groups={[
                { label: "Better than their record", note: "below-average points, winning the chances", rows: rog.better, empty: "No team's record is short of its play right now." },
                { label: "Record flatters them", note: "above-average points, losing the chances", rows: rog.flattered, empty: "No team's record is ahead of its play right now." }]} />
              <KeyLine items={[[<Glyph kind="range" />, `share of expected goals, ${getLevel()}% range; centre line = 50%`]]} />
            </Stack>
          )}
          {creators.length > 0 && (
            <Stack gap={6}>
              <Answer kicker={`Player leaders · chance creation · ${getLevel()}% ranges`} to="/pwhl/skaters" more="All skaters"
                title={`${clear || "No"} ${clear === 1 ? "skater clearly creates" : "skaters clearly create"} more than average.`}
                sub={`ixG/60: expected goals from her own shots per 60 minutes. ${min}+ minutes. ${creators[0].name} leads at ${made.get(creators[0].id)!.v.toFixed(2)}.`} />
              <PlayerRows pwhl digits={2} unit={UNIT} rows={creators.slice(0, 5)} />
              <KeyLine items={[[<Glyph kind="range" />, `ixG/60, ${getLevel()}% range; centre line = average for her position`]]} />
            </Stack>
          )}
        </div>
        <Answer kicker="The model" to="/pwhl/accuracy" more="Accuracy" title={d.elo_test.elo < d.elo_test.home_only ? "ELO beats home advantage alone, but only just." : "ELO doesn't yet beat home advantage alone."}
          sub={`Tested on ${d.elo_test.games} games it hadn't seen. A young league with big roster changes is hard to forecast.`} />
        <FoldSections items={[{ id: "leaders", title: "More leaders", hint: "Forwards and defence, hot and cold shooters, goalies", aside: <MiniRanges rows={creators.slice(0, 3)} />, body: (
          <div className="leader-grid">
            {(() => {
              const f = creators.filter((x) => x.group === "F").slice(0, 3), b = creators.filter((x) => x.group === "D").slice(0, 3);
              return f.length > 0 && b.length > 0 && (
                <Stack gap={6}>
                  <Answer small kicker="Chance creation · ixG/60 vs average" to="/pwhl/skaters" more="All" title={`${last(f[0].name)} leads the forwards, ${last(b[0].name)} the defence.`} sub={`Each against her own position. ${min}+ minutes.`} />
                  <PlayerRows pwhl unit={UNIT} digits={2} groups={[{ label: "Forwards", rows: f }, { label: "Defence", rows: b }]} />
                </Stack>
              );
            })()}
            {shooters.length >= 6 && (
              <Stack gap={6}>
                <Answer small kicker="Finishing · goals minus expected, own shots" to="/pwhl/skaters?view=shooting" more="All" title={odd[0] + odd[1] === 0 ? "Nobody's hot or cold beyond luck yet." : `${odd[0]} hot and ${odd[1]} cold beyond luck.`}
                  sub={`Band: what luck alone gives on that many chances. ${minIxg}+ expected goals to qualify.`} />
                <PlayerRows pwhl unit="Goals minus expected goals" digits={1} groups={[{ label: "Above expected", rows: hot }, { label: "Below expected", rows: cold }]} />
              </Stack>
            )}
            {nets.length >= 6 && (
              <Stack gap={6}>
                <Answer small kicker="Goalies · saved above expected, this season" to="/pwhl/goalies" more="All" title={beyond === 0 ? "Every goalie is within normal luck so far." : `${beyond} of ${nets.length} goalies ${beyond === 1 ? "is" : "are"} beyond luck.`} sub="Results, not talent. 3+ games." />
                <PlayerRows pwhl unit="Goals saved above expected" digits={1} groups={[{ label: "Best", rows: nets.slice(0, 3) }, { label: "Worst", rows: nets.slice(-3).reverse() }]} />
              </Stack>
            )}
          </div>
        ) }]} />
        <Note />
      </Stack>
    );
  }}</Page>;
}

const SPANS: Record<string, number> = { "1": 0, "7": 6, "30": 29, all: Infinity };
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

export function PwhlGames() {
  const [params, setParams] = useSearchParams();
  const set = (k: string, v: string | null) => setParams((p) => { if (v) p.set(k, v); else p.delete(k); return p; }, { replace: true });
  return <Page>{(d) => {
    const team = d.teams.some((t) => t.code === params.get("team")) ? params.get("team") : null, mine = (g: { home: string; away: string }) => !team || g.home === team || g.away === team;
    const days = nights(d.games.filter(mine)), day = days.find((n) => n.date === params.get("day")) ?? days[0], rows = (day?.games ?? []).map(pwhlNight);
    const n = (v: string) => rows.filter((g) => g.verdict === v).length, upsets = rows.filter((g) => isUpset(g.winnerChance)).length;
    const span = params.get("span") && params.get("span")! in SPANS ? params.get("span")! : "7", left = d.schedule.filter(mine);
    const until = left[0] ? Date.parse(left[0].date) + SPANS[span] * 86400e3 : 0, shown = left.filter((g) => Date.parse(g.date) <= until);
    return (
      <>
        <div><Title order={1}>Games</Title><Text c="dimmed" size="sm" className="prose">{season(d.current_season)}: results with what the model expected, and win chances for upcoming games.</Text></div>
        <Note />
        <Select aria-label="Team" placeholder="All teams" w={240} clearable searchable value={team} onChange={(v) => set("team", v)}
          data={[...d.teams].sort((a, b) => a.name.localeCompare(b.name)).map((t) => ({ value: t.code, label: t.name }))} />
        <div>
          <Group justify="space-between" align="flex-end" mb={6} wrap="wrap">
            <Title order={2}>{day === days[0] ? "Latest results" : "Results"}{day && `: ${niceDate(day.date, false)}`}</Title>
            {day && <Select aria-label="Day" size="xs" w={170} allowDeselect={false} value={day.date} data={days.map((x) => ({ value: x.date, label: niceDate(x.date, false) }))} onChange={(v) => set("day", v === days[0].date ? null : v)} />}
          </Group>
          {!rows.length ? <Text size="sm" c="dimmed">No games{team ? ` for ${team}` : ""} yet.</Text> : (
            <>
              <Answer small title={n("earned") + n("stole") === 0 ? `${plural(rows.length, "game")}, ${rows.length === 1 ? "" : "all "}close on the chances.` : `${plural(n("earned"), "winner")} carried the play; ${n("stole")} won against it.`}
                sub={`${plural(rows.length, "game")}, ${n("coin flip")} close. ${upsets === 0 ? "No upsets by the model's odds." : `${plural(upsets, "upset")} by the model's odds.`}`} />
              <ResultList pwhl games={rows} /><GameKey />
            </>
          )}
        </div>
        <div>
          <Group justify="space-between" align="flex-end" mb={6} wrap="wrap">
            <Title order={2}>Upcoming</Title>
            <SegmentedControl size="xs" value={span} color="dark" onChange={(v) => set("span", v === "7" ? null : v)}
              data={[{ value: "1", label: "Next day" }, { value: "7", label: "7 days" }, { value: "30", label: "30 days" }, { value: "all", label: "All" }]} />
          </Group>
          {!shown.length ? <Text size="sm" c="dimmed">No upcoming games{team ? ` for ${team}` : ""}.</Text> : (
            <Stack gap={6}>
              <Answer small kicker={plural(shown.length, "game")} title={(() => {
                const c = shown.filter((g) => Math.abs(g.home_chance - 0.5) * 100 >= CLEAR_FAVOURITE - 50).length;
                return c === 0 ? "No clear favourite anywhere." : `${c} of ${shown.length} ${shown.length === 1 ? "game has" : "games have"} a clear favourite.`;
              })()} sub="Tap a game for its preview. Chances from ELO and home ice only: no lineups." />
              <UpcomingRows games={shown} /><SlateKey />
            </Stack>
          )}
        </div>
      </>
    );
  }}</Page>;
}
