// The top of a PWHL player's page: an answer, then her numbers as rows with ranges, like the NHL SkaterTop and GoalieTop.
import { Text } from "@mantine/core";
import { getLevel } from "../lib/confidence";
import { MISSES_NOTE } from "../lib/pwhlRate";
import { rate, season, type Pwhl, type PwhlEntry } from "../lib/pwhl";
import { creation, MIN_CREATION_GAMES, PWHL_METRICS, pwhlMetric, minToiFor, skaterRows } from "../lib/pwhlSkaters";
import { goalsOnExpected, metric, ordinal, percentiles, posGroup, qualifies } from "../lib/skaters";
import { pct as pctText, z } from "../format";
import { valuesOf } from "../lib/leagueShape";
import { goalieRows, gsaxMargin } from "../lib/pwhlGoalies";
import { Answer, Glyph, KeyLine, PartRows } from "./Answer";

const sg = (v: number, d = 1) => { const s = Math.abs(v).toFixed(d); return Number(s) === 0 ? s : `${v > 0 ? "+" : "−"}${s}`; };
const goalsWord = "goals per expected goal, every season";

export function PwhlSkaterTop({ d, p }: { d: Pwhl; p: PwhlEntry }) {
  const c = creation(d).get(p.id), fin = rate(d, "skaters", null).find((r) => r.id === p.id);
  const all = skaterRows(d, d.current_season), me = all.find((r) => r.player_id === p.id), min = minToiFor(d, d.current_season);
  const group = p.pos === "D" ? "defender" : "forward";
  const rank = me ? percentiles(all, min, PWHL_METRICS, new Set([p.id])).get(p.id)?.ixg_per60 : undefined;
  const pool = all.filter((r) => posGroup(r.pos) === (p.pos === "D" ? "D" : "F") && qualifies(r, min)).length;
  const cls = !c || Math.abs(c.v - c.avg) <= c.m ? "even" : c.v > c.avg ? "good" : "bad";
  const pct = rank == null ? "" : `${ordinal(Math.min(Math.max(rank, 1), 99))} pct · `;
  const others = (k: string) => valuesOf(pwhlMetric(k)!, all.filter((r) => posGroup(r.pos) === (p.pos === "D" ? "D" : "F") && qualifies(r, min)));
  const gm = metric("g_minus_ixg")!, level = getLevel(), ranged = c && Number.isFinite(c.m);
  return (
    <div className="home-pair wide2">
      <div>
        {c ? (
          <Answer kicker={`Chance creation · ${season(d.current_season)}`}
            title={<>{cls === "good" ? `Creates more chances than an average ${group}` : cls === "bad" ? `Creates fewer chances than an average ${group}` : "Can't tell from average yet"}: <span className={cls === "even" ? "" : cls}>{c.v.toFixed(2)}</span> ixG/60</>}
            sub={`An average ${group} is at ${c.avg.toFixed(2)}. ${ranged ? `${level}% range ${Math.max(0, c.v - c.m).toFixed(2)} to ${(c.v + c.m).toFixed(2)}.` : `Too few games for a range: ${c.gp} of ${MIN_CREATION_GAMES}.`}`} />
        ) : <Answer kicker={`Chance creation · ${season(d.current_season)}`} title="No games yet this season." />}
        <PartRows groups={[
          { label: "Chances", unit: `expected goals per 60 against an average ${group}`, rows: [
            { label: "ixG/60", league: others("ixg_per60"), v: c?.v ?? null, m: ranged ? c.m : null, avg: c?.avg, fmt: (x) => Math.max(0, x).toFixed(2), note: c ? `${pct}${c.gp} GP` : undefined }] },
          { label: "Finishing", unit: goalsWord, rows: [
            { label: "Finishing", league: others("finish"), v: fin?.rating ?? null, m: fin ? z() * fin.se : null, avg: 1, fmt: (x) => `${x.toFixed(2)}×`, note: fin ? `${fin.shots} shots · ${Math.round(fin.own * 100)}% her own record` : undefined }] },
        ]} />
        <KeyLine items={[[<Glyph kind="range" />, `her number, ${level}% range; centre line = average`], [<Glyph kind="shape" />, `where ${pool} ${group}s (${min}+ min) sit`], ["pct", "her percentile among them"]]} />
      </div>
      {me && (
        <div>
          <Answer small kicker="This season · luck included" title={`${me.g + me.a!} ${me.g + me.a! === 1 ? "point" : "points"} in ${me.gp} ${me.gp === 1 ? "game" : "games"}`} sub={`${pwhlGoals(me)}.`} />
          <PartRows groups={[{ label: "Scoring", unit: "goals minus expected goals", rows: [
            { label: "Goals vs expected", v: me.g_minus_ixg, m: gm.margin!(me), fmt: (x) => sg(x), note: `${me.g - (me.g_no_xg ?? 0)} goals on ${me.ixg.toFixed(1)} expected` }] }]} />
        </div>
      )}
    </div>
  );
}

/** "4 goals on 2.0 expected (plus 1 with no xG: empty net or penalty shot)". */
export function pwhlGoals(r: Parameters<typeof goalsOnExpected>[0]): string {
  const extra = r.g_no_xg ?? 0;
  return goalsOnExpected({ ...r, g: r.g - extra, g_no_xg: 0 }) + (extra > 0 ? ` (plus ${extra} with no xG: empty net or penalty shot)` : "");
}

export function PwhlGoalieTop({ d, p }: { d: Pwhl; p: PwhlEntry }) {
  const all = rate(d, "goalies", null).find((r) => r.id === p.id), now = goalieRows(d, d.current_season).find((r) => r.id === p.id);
  if (!all) return null;
  const m = z() * all.se, cls = all.rating - m > 0 ? "good" : all.rating + m < 0 ? "bad" : "even", level = getLevel();
  return (
    <div className="home-pair wide2">
      <div>
        <Answer kicker="Talent · since 2023-24"
          title={<>{cls === "even" ? "Can't tell from average yet" : cls === "good" ? "Clearly above average" : "Clearly below average"}: <span className={cls === "even" ? "" : cls}>{sg(all.rating)}</span> goals saved per 100 expected</>}
          sub={`${level}% range ${sg(all.rating - m)} to ${sg(all.rating + m)}. Pools every season, playoffs included, and is pulled toward average until there's enough evidence.`} />
        <PartRows groups={[{ label: "Talent", unit: "goals saved per 100 expected, vs average", rows: [{ label: "Since 2023-24", v: all.rating, m, fmt: (x) => sg(x), note: `${all.goals} goals on ${Math.round(all.xg)} xG` }] }]} />
        <KeyLine items={[[<Glyph kind="range" />, `her number, ${level}% range; centre line = average`]]} />
        <Text size="xs" c="dimmed" className="prose">{MISSES_NOTE}</Text>
      </div>
      {now && (
        <div>
          <Answer small kicker="This season · luck included" title={`${now.ga} goals allowed on ${now.xga.toFixed(1)} expected`} sub={`${pctText(now.sv_pct)} save percentage on ${now.faced} shots.`} />
          <PartRows groups={[{ label: "Goals saved above expected", rows: [{ label: "GSAx", v: now.gsax, m: gsaxMargin(now), fmt: (x) => sg(x), note: "xGA minus goals allowed" }] }]} />
        </div>
      )}
    </div>
  );
}
