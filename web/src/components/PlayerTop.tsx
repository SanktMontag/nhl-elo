import type { GoalieRow, RatingRow } from "../data";
import { getLevel } from "../lib/confidence";
import { z } from "../format";
import { valuesOf } from "../lib/leagueShape";
import { goaliePelo, skaterPelo, ELO_PER_GOAL } from "../lib/pelo";
import { goalsOnExpected, metric, ordinal, type Skater } from "../lib/skaters";
import { Answer, Glyph, KeyLine, PartRows, type Part } from "./Answer";

const sg = (v: number, d = 0) => {
  const s = Math.abs(v).toFixed(d);
  return Number(s) === 0 ? s : `${v > 0 ? "+" : "−"}${s}`;
};
const mins = (m: number | null | undefined) => (m == null ? "no time" : m < 10 ? "under 10 min" : `${Math.round(m)} min`);
const and = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/** "Clearly adds" / "Clearly costs" / "Can't tell from average yet", from a value and its range half-width. */
function verdictWords(v: number, m: number | null, up = "Clearly adds", down = "Clearly costs") {
  if (m == null || !Number.isFinite(m)) return { words: "Can't tell from average yet", cls: "even" };
  return v - m > 0 ? { words: up, cls: "good" } : v + m < 0 ? { words: down, cls: "bad" } : { words: "Can't tell from average yet", cls: "even" };
}

/**
 * The top of a skater's page: what he's worth (pELO) as an answer, where it comes from as rows, and beside it on
 * wide screens what has actually happened this season, luck included.
 */
export function SkaterTop({ me, rating, through, pct, pool, league = [] }: { me: Skater; rating: RatingRow; through: string;
  /** everyone he is ranked among, for the shapes */ league?: Skater[];
  /** his percentile by metric key, and the group it ranks him in ("387 forwards (100+ min)") */
  pct: Record<string, number | undefined> | undefined; pool: string }) {
  const p = skaterPelo(me, rating);
  const level = getLevel();
  if (!p) return null;
  const m = p.se == null ? null : z() * p.se;
  const v = verdictWords(p.pelo, m);
  const partNames: [string, number][] = [["5v5", p.parts.ev], ["the power play", p.parts.pp], ["the penalty kill", p.parts.pk], ["finishing", p.parts.fin]];
  const main = Math.abs(p.goals) < 0.5 ? [] : partNames.filter(([, x]) => Math.sign(x) === Math.sign(p.goals) && Math.abs(x) >= 0.25 * Math.abs(p.goals)).map(([n]) => n);
  const goalsNote = (x: number) => `${sg(x, 1)} goals`;
  const r = rating;
  const rank = (k: string) => { const x = pct?.[k]; return x == null ? null : ordinal(Math.min(Math.max(Math.round(x), 1), 99)); };
  // a row's note, led by his rank where there is one
  const ranked = (k: string, note: string) => (rank(k) ? `${rank(k)} pct · ${note}` : note);
  const per60 = (x: number) => sg(x, 2), others = (k: string) => valuesOf(metric(k)!, league);
  // no minutes this season: the export carries last season's estimate (shrunk) with no range, so show no rating
  const tooFew = (t: number | null | undefined) => (!t ? "no minutes this season" : t < 10 ? "too few minutes" : undefined);
  const groups: { label: string; unit?: string; rows: Part[] }[] = [
    { label: "5v5", unit: "expected goals per 60 vs an average skater", rows: [
      { label: "Overall", league: others("ev_net"), v: r.ev_net, m: r.ev_net_se == null ? null : z() * r.ev_net_se, fmt: per60, note: r.ev_source === "prior" ? "last season's estimate: no 5v5 minutes yet" : ranked("ev_net", `${mins(r.ev_toi)} · ${goalsNote(p.parts.ev)}`) },
      { label: "Offence", league: others("ev_off"), v: r.ev_off, m: r.ev_off_se == null ? null : z() * r.ev_off_se, fmt: per60, note: r.ev_source === "prior" ? "chances created" : ranked("ev_off", "chances created") },
      { label: "Defence", league: others("ev_def"), v: r.ev_def, m: r.ev_def_se == null ? null : z() * r.ev_def_se, fmt: per60, note: r.ev_source === "prior" ? "chances prevented" : ranked("ev_def", "chances prevented") },
    ] },
    { label: "Special teams", unit: "per 60", rows: [
      { label: "Power play", league: others("pp"), v: r.pp, m: r.pp_se == null ? null : z() * r.pp_se, fmt: per60, instead: tooFew(r.pp_toi), note: r.pp_toi ? (tooFew(r.pp_toi) ? mins(r.pp_toi) : ranked("pp", `${mins(r.pp_toi)} · ${goalsNote(p.parts.pp)}`)) : "no PP time" },
      { label: "Penalty kill", league: others("pk"), v: r.pk, m: r.pk_se == null ? null : z() * r.pk_se, fmt: per60, instead: tooFew(r.pk_toi), note: r.pk_toi ? (tooFew(r.pk_toi) ? mins(r.pk_toi) : ranked("pk", `${mins(r.pk_toi)} · ${goalsNote(p.parts.pk)}`)) : "no PK time" },
    ] },
    { label: "Finishing", unit: "goals per expected goal", rows: [
      { label: "Finishing", league: others("fin"), v: r.fin, m: r.fin_sd == null ? null : z() * r.fin_sd, avg: 1, fmt: (x) => `${x.toFixed(2)}×`,
        note: ranked("fin", `${r.fin_shots ?? 0} shots since 2021-22 · ${goalsNote(p.parts.fin)}`) },
    ] },
  ];

  // what happened, luck included
  const gm = metric("g_minus_ixg")!, xs = metric("xgf_pct")!, gd = metric("gf_ga")!;
  const pts = me.a == null ? null : me.g + me.a;
  // on-ice results need 10 games with a shift chart before they get a range (the site-wide rule); before that, no number
  const shiftGames = me.gp_shifts ?? me.gp, fewOnIce = shiftGames < 10 ? `too few games (${shiftGames} of 10)` : undefined;
  const res: { label: string; unit?: string; rows: Part[] }[] = [
    { label: "Scoring", unit: "goals minus expected goals", rows: [
      { label: "Goals vs expected", v: gm.get(me), m: gm.margin!(me), fmt: (x) => sg(x, 1), note: `${me.g - (me.g_no_xg ?? 0)} goals on ${me.ixg.toFixed(1)} expected` },
    ] },
    { label: "On ice at 5v5", rows: [
      { label: "Share of chances", v: xs.get(me), m: xs.margin!(me), avg: 0.5, ownScale: true, fmt: (x) => `${(x * 100).toFixed(1)}%`, note: "his team's share of xG", instead: fewOnIce },
      { label: "Goal difference", v: gd.get(me), m: gd.margin!(me), ownScale: true, fmt: (x) => sg(x), instead: fewOnIce, note: me.oi_gf_5v5 != null && me.oi_ga_5v5 != null ? `${me.oi_gf_5v5} for, ${me.oi_ga_5v5} against` : undefined },
    ] },
    ...(me.pen_net_rel != null ? [{ label: "Penalties", unit: "net vs an average player with his minutes", rows: [
      { label: "Drawn minus taken", v: me.pen_net_rel, m: me.pen_net_rel_se == null ? null : z() * me.pen_net_rel_se, fmt: (x: number) => sg(x, 1),
        note: `${me.pen_drawn ?? 0} drawn · ${me.pen_taken ?? 0} taken` },
    ] }] : []),
  ];
  const luck = verdictWords(gm.get(me) ?? 0, gm.margin!(me), "more than luck usually gives", "fewer than luck usually costs");

  return (
    <div className="home-pair wide2">
      <div>
        <Answer kicker={`pELO · ${through}`} title={<>{v.words}: <span className={v.cls === "even" ? "" : v.cls}>{sg(p.pelo)}</span> ELO a game</>}
          sub={`About ${sg(p.goals, 1)} goals ${p.goals >= 0 ? "above" : "below"} an average player in ${me.gp} ${me.gp === 1 ? "game" : "games"}${main.length ? `, mostly from ${and(main)}` : ""}.${m != null ? ` ${level}% range ${sg(p.pelo - m)} to ${sg(p.pelo + m)}.` : ""}${rank("pelo") ? ` ${rank("pelo")} percentile in pELO.` : ""}`} />
        <PartRows groups={groups} />
        <KeyLine items={[[<Glyph kind="range" />, `his number, ${level}% range; centre line = average`],
          [<Glyph kind="shape" />, `where ${pool} sit`], ["pct", "his percentile among them"],
          ["Goals", `added this season: ${sg(p.goals, 1)} ÷ ${(Math.round(p.games * 10) / 10).toString()} GP × ${ELO_PER_GOAL.toFixed(0)} = ${sg(p.pelo)} pELO`]]} />
      </div>
      <div>
        <Answer small kicker="This season · luck included" title={`${pts == null ? `${me.g} goals` : `${pts} ${pts === 1 ? "point" : "points"}`} in ${me.gp} ${me.gp === 1 ? "game" : "games"}`}
          sub={`${goalsOnExpected(me)}: ${luck.cls === "even" ? "within normal luck" : luck.words}.`} />
        <PartRows groups={res} />
        <KeyLine items={[[<Glyph kind="range" />, "range = normal luck"]]} />
      </div>
    </div>
  );
}

/** The top of a goalie's page: talent as the answer, then talent, pELO and this season's GSAx as rows. */
export function GoalieTop({ rating, row, through }: { rating: RatingRow | null; row: GoalieRow | undefined; through: string }) {
  const level = getLevel();
  const tal = rating?.gk_saved_per100 ?? null, talM = rating?.gk_q_sd != null ? z() * rating.gk_q_sd * 100 : null;
  const p = row && rating ? goaliePelo(row, rating) : null;
  const gsaxM = row ? z() * Math.sqrt(Math.max(row.xga_faced, 0)) : null;
  const v = tal != null ? verdictWords(tal, talM, "Clearly above average", "Clearly below average") : null;
  const season = row ? verdictWords(row.gsax, gsaxM, "more than luck usually gives", "worse than luck usually explains") : null;
  const groups: { label: string; unit?: string; rows: Part[] }[] = [
    ...(tal != null ? [{ label: "Talent", unit: "goals saved per 100 expected, vs average", rows: [
      { label: "Since 2021-22", v: tal, m: talM, fmt: (x: number) => sg(x, 1),
        note: rating?.gk_xga ? `${Math.round(rating.gk_ga ?? 0)} goals on ${Math.round(rating.gk_xga)} xG` : undefined },
    ] }] : []),
    ...(p ? [{ label: "pELO", unit: "ELO points per game", rows: [
      { label: "This season", v: p.pelo, m: p.se == null ? null : z() * p.se, fmt: (x: number) => sg(x), note: `talent × shots faced · ${sg(p.goals, 1)} goals` },
    ] }] : []),
    ...(row ? [{ label: "Results", unit: "goals saved above expected, luck included", rows: [
      { label: "This season", v: row.gsax, m: gsaxM, fmt: (x: number) => sg(x, 1), note: `${row.ga} goals on ${row.xga_faced.toFixed(1)} xG` },
    ] }] : []),
  ];
  const svp = (x: number | null | undefined) => (x == null ? "–" : `${(x * 100).toFixed(1)}%`);
  return (
    <div className="answer-block">
      <Answer kicker={`Talent · since 2021-22 · ${through}`}
        title={v ? <>{v.words}: <span className={v.cls === "even" ? "" : v.cls}>{sg(tal!, 1)}</span> goals saved per 100 expected</> : "No talent rating yet"}
        sub={row && season ? `This season ${sg(row.gsax, 1)} saved above expected in ${row.gp} games: ${season.cls === "even" ? "within normal luck" : season.words}. Talent pools every season since 2021-22, so the two can disagree.` : undefined} />
      {groups.length > 0 && <PartRows groups={groups} />}
      <KeyLine items={[[<Glyph kind="range" />, `his number, ${level}% range; centre line = average`],
        ...(row ? [["Save %", `${svp(row.sv_pct)}, ${svp(row.xsv_pct)} expected`] as [string, string]] : [])]} />
    </div>
  );
}
