// The player card as a full-screen video. A skater: each rating against average, one at a time, then every game against
// his usual range, then what it adds up to (pELO). A goalie: talent beside this season's results, how the season added up
// against luck, then the same ending. Same numbers, verdicts and words as playerCard.ts and goalieCard.ts.

import { posLabel } from "../position.ts";
import { settledRank, ordinal, type Verdict } from "../skaters.ts";
import { goalieHeadline, goalieLogSummary, range, runChart, type GoalieCardData } from "./goalieCard.ts";
import { col, gameStrip, logSummary, playerHeadline, sgn, type PlayerCardData } from "./playerCard.ts";
import { L, SAFE, during, ease, group, headline, rect, reveal, shell, type Reel } from "./reelKit.ts";
import { C, HEAD, chipWidth, coded, keyPic, para, signed, text, wrap, width } from "./svg.ts";

const COVER = 2, W = SAFE - L;
type Top = Pick<PlayerCardData, "first" | "last" | "team" | "age" | "gp" | "level" | "season" | "through" | "pelo" | "peloRange" | "peloVerdict">;

/** Title: the name, big, and the question. */
function cover(d: Top, pos: string, ask: string): string {
  const code = d.team.split("/").pop() ?? d.team, z = Math.min(170, 170 * (952 / Math.max(952, width(d.last, 170, HEAD, 700))));
  return (d.first ? text(L, 560, d.first, { size: 76, family: HEAD, weight: 600, fill: C.grey }) : "")
    + text(L, 720, d.last, { size: z, family: HEAD, weight: 700 })
    + coded(L, 812, code, { size: 56, home: true }) + text(L + chipWidth(56) + 24, 808, `${pos}${d.age != null ? ` · ${d.age}` : ""} · ${d.gp} GP`, { size: 40, fill: C.text2 })
    + para(L, 980, ask, { size: 64, lh: 74, family: HEAD, weight: 700, max: SAFE - L, lines: 3 }).svg;
}
/** Ending: pELO with its range, then the one sentence. */
function ending(t: number, a: number, d: Top, words: string): string {
  const known = d.pelo != null, y = known ? 1190 : 760;
  const lines = wrap(words, 58, W, HEAD, 700);
  return (known ? text(L, 640, "pELO", { size: 64, family: HEAD, weight: 700, fill: C.grey })
      + group(ease(t, a + 0.2, 0.4), text(L - 6, 880, sgn(d.pelo), { size: 280, family: HEAD, weight: 700, fill: col(d.peloVerdict) }))
      + group(ease(t, a + 0.7, 0.4), text(L, 965, d.peloRange == null ? "No range yet" : `${sgn(d.pelo! - d.peloRange)} to ${sgn(d.pelo! + d.peloRange)}`, { size: 64, family: HEAD, weight: 700 })
        + text(L, 1020, `${d.peloRange == null ? "" : `${d.level}% range · `}points of team ELO, against an average player`, { size: 32, fill: C.text2, max: W })) : "")
    + group(ease(t, a + 1.2, 0.4), lines.map((l, i) => text(L, y + i * 68, l, { size: 58, family: HEAD, weight: 700 })).join(""));
}
/** "Grey band" and the two colours, in pictures. */
const legend = (y: number, words: [string, string, string]) => ([0, 1, -1] as const).map((k, i) => keyPic(L + [0, 300, 610][i] + (k === -1 ? 16 : 0), y - 9, k, 1.15) + text(L + [84, 394, 712][i] + (k === -1 ? 0 : 0), y, words[i], { size: 26, fill: C.text2 })).join("");

/** One rating: the band first, the bar growing to its value, then its colour and number. `u` is the distance in margins. */
function ratingBar(t: number, a: number, o: { label: string; note: string; value: string; u: number | null; verdict: Verdict; max: number }, y: number, h: number): string {
  const out = o.verdict === "good" || o.verdict === "bad", cy = y + h / 2, bx = L + 400, bw = W - 400 - 150, mid = bx + bw / 2;
  const X = (u: number) => mid + Math.max(-1, Math.min(1, u / o.max)) * (bw / 2), k = ease(t, a + 0.15, 0.6), done = k >= 1;
  return group(ease(t, a, 0.25), text(L, o.note ? cy : cy + 13, o.label, { size: 38, family: HEAD, weight: 700, max: 385 }) + text(L, cy + 32, o.note, { size: 25, fill: C.grey, max: 385 })
    + rect(mid - 1, cy - 32, 2, 64, C.mid)
    + (o.u == null ? "" : rect(X(-1), cy - 24, X(1) - X(-1), 48, C.zone, 5, 'opacity="0.6"')
      + rect(Math.min(mid, X(o.u * k)), cy - 9, Math.max(3, Math.abs(X(o.u * k) - mid)), 18, done ? col(o.verdict) : C.greyMark, 4)))
    + group(ease(t, a + 0.55, 0.25), text(SAFE, cy + 16, o.value, { size: 46, family: HEAD, weight: 700, anchor: "end", fill: out ? col(o.verdict) : C.ink }));
}

/** A chart drawn for the card, enlarged to fill the width and drawing itself left to right. */
function drawn(id: string, t: number, a: number, d: number, y: number, h: number, scale: number, make: (w: number, h: number) => string): string {
  const w = W / scale, k = Math.max(0, Math.min(1, (t - a) / d));
  return `<g transform="translate(${L},${y}) scale(${scale})">${reveal(id, -10, -20, (w + 20) * k, h / scale + 60, make(w, h / scale))}</g>`;
}

export function skaterReel(d: PlayerCardData): Reel {
  const rows = d.rows.slice(1), first = COVER + 0.5, each = 0.5, rated = first + rows.length * each + 1.6;
  const games = d.log.length > 0, summed = rated + (games ? 0.5 + 3.2 : 0), last = games ? summed + 2.6 : rated;
  const kicker = `${d.season} through ${d.through}`, [count, chance] = logSummary(d.log, d.level).split(/(?<=\.) /);
  const h = 118, top = 590;
  const frame = (t: number) => shell(kicker,
    group(1 - ease(t, COVER, 0.3), cover(d, posLabel(d.pos), "What can we say about his season for sure?"))
    + group(during(t, COVER + 0.2, rated), headline("Every rating, against average.", "Impact is adjusted for linemates and opponents. Right is better.")
      + rows.map((r, i) => ratingBar(t, first + i * each, { label: r.label, value: r.value, u: r.units, verdict: r.verdict, max: 3,
        note: r.tooFew ? "too few minutes to rate" : r.pct == null ? "" : r.pctLo != null && r.pctHi != null && settledRank(r.pctLo, r.pctHi) ? `${ordinal(r.pct)} percentile` : "" }, top + i * h, h)).join("")
      + legend(top + rows.length * h + 60, ["can't tell yet", "clearly better", "clearly worse"]))
    + (games && t > rated ? group(during(t, rated, last), headline("Every game, against his own usual night.", "5v5 expected goals for minus against, while he was on the ice.")
      + drawn("strip", t, rated + 0.4, 3.2, 640, 560, 1.75, (w, x) => gameStrip(d.log, 0, 0, w, x))
      + legend(1310, ["usual for him", "unusually good", "unusually bad"])
      + group(ease(t, summed, 0.4), text(L, 1420, count, { size: 38, family: HEAD, weight: 700, max: W }) + (chance ? text(L, 1470, chance, { size: 32, fill: C.text2, max: W }) : ""))) : "")
    + (t > last ? group(during(t, last), headline("What it adds up to.") + ending(t, last, d, playerHeadline(d))) : ""));
  const alt = `Video, no sound: ${playerHeadline(d)} ${d.pelo == null ? "" : `pELO ${sgn(d.pelo)}${d.peloRange == null ? "" : `, ${d.level}% range ${sgn(d.pelo - d.peloRange)} to ${sgn(d.pelo + d.peloRange)}`}. `}`
    + `Ratings against average: ${rows.map((r) => `${r.label} ${r.value}${r.verdict === "good" ? " (clearly above)" : r.verdict === "bad" ? " (clearly below)" : ""}`).join(", ")}.${games ? ` Then a bar for each game against his usual range. ${logSummary(d.log, d.level)}` : ""}`;
  return { seconds: last + 5, frame, alt };
}

export function goalieReel(d: GoalieCardData): Reel {
  const first = COVER + 0.5, second = first + 1.5, told = second + 3.2, games = d.log.length > 0, summed = told + (games ? 0.5 + 3.2 : 0), last = games ? summed + 2.6 : told;
  const u = (v: number | null, m: number | null) => (v == null || !m ? null : v / m), few = d.seasonV === "none";
  const block = (t: number, a: number, y: number, o: { label: string; note: string; v: number | null; m: number | null; verdict: Verdict }) => {
    const cy = y + 130, mid = L + W / 2, X = (x: number) => mid + Math.max(-1, Math.min(1, x / 2.6)) * (W / 2), k = ease(t, a + 0.2, 0.8), x = u(o.v, o.m), out = o.verdict === "good" || o.verdict === "bad";
    return group(ease(t, a, 0.3), text(L, y, o.label, { size: 48, family: HEAD, weight: 700, max: W - 230 }) + text(L, y + 42, o.note, { size: 30, fill: C.text2, max: W - 260 })
      + (x == null ? "" : rect(X(-1), cy - 32, X(1) - X(-1), 64, C.zone, 6, 'opacity="0.6"') + rect(Math.min(mid, X(x * k)), cy - 13, Math.max(4, Math.abs(X(x * k) - mid)), 26, k >= 1 ? col(o.verdict) : C.greyMark, 5)) + rect(mid - 1.5, cy - 44, 3, 88, C.mid))
      + group(ease(t, a + 0.8, 0.3), text(SAFE, y + 14, o.v == null ? "–" : signed(o.v), { size: 84, family: HEAD, weight: 700, anchor: "end", fill: out ? col(o.verdict) : C.ink })
        + (o.v == null || o.m == null ? "" : text(SAFE, y + 54, range(o.v, o.m), { size: 30, fill: C.grey, anchor: "end" })));
  };
  const summary = goalieLogSummary(d.log), cut = summary.indexOf(": ");
  const frame = (t: number) => shell(`${d.season} through ${d.through}`,
    group(1 - ease(t, COVER, 0.3), cover(d, "Goalie", "Talent, or a run of luck?"))
    + group(during(t, COVER + 0.2, told), headline("Talent and results aren't the same thing.")
      + block(t, first, 680, { label: "Talent, since 2021-22", note: "goals saved per 100 expected", v: d.talent, m: d.talentM, verdict: d.talentV })
      + block(t, second, 980, { label: "Results, this season", note: few ? "too few games to judge" : "goals saved, luck included", v: d.gsax, m: d.gsaxM, verdict: d.seasonV })
      + legend(1260, ["can't tell yet", "clearly better", "clearly worse"])
      + group(ease(t, second + 1.2, 0.4), text(L, 1400, `${d.ga} goals allowed on ${d.xga.toFixed(1)} expected`, { size: 44, family: HEAD, weight: 700 })
        + (d.sv == null || d.xsv == null ? "" : text(L, 1456, `Save percentage ${(d.sv * 100).toFixed(1)}%, against ${(d.xsv * 100).toFixed(1)}% expected`, { size: 32, fill: C.text2, max: W }))))
    + (games && t > told ? group(during(t, told, last), headline("How the season added up.", "Goals saved above expected. Grey is where luck alone usually keeps him.")
      + drawn("run", t, told + 0.4, 3.2, 620, 660, 1.75, (w, x) => runChart(d, 0, 0, w, x))
      + group(ease(t, summed, 0.4), text(L, 1390, summary.slice(0, cut), { size: 44, family: HEAD, weight: 700 }) + para(L, 1442, `${summary[cut + 2].toUpperCase()}${summary.slice(cut + 3)}`, { size: 34, lh: 44, max: W, fill: C.text2, lines: 2 }).svg)) : "")
    + (t > last ? group(during(t, last), headline("What it adds up to.") + ending(t, last, d, goalieHeadline(d))) : ""));
  const alt = `Video, no sound: ${goalieHeadline(d)} ${d.pelo == null ? "" : `pELO ${sgn(d.pelo)}. `}${d.talent == null ? "" : `Talent ${signed(d.talent)} goals saved per 100 expected since 2021-22. `}`
    + `This season ${d.ga} goals on ${d.xga.toFixed(1)} expected, ${signed(d.gsax)} saved.${games ? ` A line of the running total against what luck alone gives. ${summary}` : ""}`;
  return { seconds: last + 5, frame, alt };
}
