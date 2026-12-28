// "Real or grey?" as a full-screen video: every team's 5v5 expected-goal share in plain grey, the band that is too close
// to 50% to call, the teams that clear it taking their colour, then the rest folding into one strip.
// Same numbers, verdicts and scale as the weekly card (cards.ts, realOrGrey).

import type { RecordVsPlay } from "../overview.ts";
import { L, SAFE, during, ease, group, headline, line, mix, rect, shell, type Reel } from "./reelKit.ts";
import { C, HEAD, bandKey, coded, day, pct, text } from "./svg.ts";

const COVER = 2, BAND = COVER + 2.8, COLOUR = BAND + 2.4, FOLD = COLOUR + 2.4, END = FOLD + 5;
const TOP = 590, BOTTOM = 1500, LO = 0.38, HI = 0.62;

export function realOrGreyReel(asOf: string, teams: RecordVsPlay[], level: number): Reel | null {
  const rows = teams.filter((t) => t.xg.share != null).sort((a, b) => b.xg.share! - a.xg.share!);
  if (!rows.length) return null;
  const by = (v: RecordVsPlay["verdict"]) => rows.filter((r) => r.verdict === v), good = by("good"), bad = by("bad"), grey = by("even");
  const clear = good.length + bad.length;
  const bx = L + 130, bw = SAFE - 130 - bx, X = (v: number) => bx + ((Math.min(HI, Math.max(LO, v)) - LO) / (HI - LO)) * bw;
  const small = (BOTTOM - TOP) / rows.length;
  // where each row ends up: the clear ones in two groups with room to read, the rest behind the strip
  const HEADS = 54, STRIP = grey.length ? 104 : 0;
  const big = clear ? Math.min(84, (BOTTOM - TOP - STRIP - HEADS * (Number(good.length > 0) + Number(bad.length > 0))) / clear) : small;
  const place = new Map<string, number>();
  let y = TOP;
  const goodY = y; if (good.length) { y += HEADS; for (const r of good) { place.set(r.code, y + big / 2); y += big; } }
  const stripY = y + STRIP / 2; for (const r of grey) place.set(r.code, stripY); y += STRIP;
  const badY = y; if (bad.length) { y += HEADS; for (const r of bad) { place.set(r.code, y + big / 2); y += big; } }
  const flagged = rows.filter((r) => r.verdict !== "even" && r.recordAbove !== (r.xg.share! > 0.5));

  const body = (t: number) => {
    const fold = ease(t, FOLD, 0.9), told = fold > 0.5;
    let out = group(1 - fold, line(X(0.5), TOP, X(0.5), BOTTOM, C.mid, 3) + [0.4, 0.5, 0.6].map((v) => text(X(v), TOP - 14, pct(v), { size: 26, weight: v === 0.5 ? 700 : 400, fill: v === 0.5 ? C.ink : C.grey, anchor: "middle" })).join(""));
    rows.forEach((r, i) => {
      const isClear = r.verdict !== "even", h = isClear ? mix(small, big, fold) : small, cy = mix(TOP + (i + 0.5) * small, place.get(r.code)!, fold);
      const s = r.xg.share!, half = r.lo != null ? (r.hi! - r.lo) / 2 : 0, grow = ease(t, COVER + 0.3 + i * 0.03, 0.6);
      const rank = isClear ? (r.verdict === "good" ? good.indexOf(r) : bad.length - 1 - bad.indexOf(r)) : 0;
      const k = isClear ? ease(t, COLOUR + 0.1 + rank * 0.12, 0.3) : 0, tone = r.verdict === "good" ? C.blue : C.red;
      const end = X(0.5) + (X(s) - X(0.5)) * grow, size = Math.min(44, h * 0.68);
      const bar = (fill: string) => rect(Math.min(end, X(0.5)), cy - h * 0.2, Math.abs(end - X(0.5)), h * 0.4, fill, 4);
      const num = (fill: string, z: number) => text(SAFE, cy + z * 0.36 - fold * h * 0.12, pct(s, 1), { size: z, family: HEAD, weight: 700, fill, anchor: "end" });
      out += group(isClear ? 1 : 1 - ease(t, FOLD, 0.5),
        coded(L, cy + size * 0.36, r.code, { size })
        + (half ? group(ease(t, BAND + i * 0.02, 0.4), rect(X(0.5 - half), cy - h * 0.42, X(0.5 + half) - X(0.5 - half), h * 0.84, C.zone, 4, 'opacity="0.6"')) : "")
        + bar(C.greyMark) + group(k, bar(tone))
        + (fold > 0 && isClear ? group(fold, line(X(0.5), cy - h * 0.46, X(0.5), cy + h * 0.46, C.mid, 3)) : "")
        + (told || t > COVER + 0.6 ? group(ease(t, COVER + 0.6 + i * 0.03, 0.3), num(k > 0.5 ? tone : C.ink, Math.min(40, h * (0.7 - fold * 0.18)))) : "")
        + (isClear && big > 44 ? group(ease(t, FOLD + 0.8, 0.4), text(SAFE, cy + big * 0.36, r.record, { size: Math.min(24, big * 0.36), fill: C.text2, anchor: "end" })) : ""));
    });
    const a = ease(t, FOLD + 0.6, 0.4);
    if (good.length) out += group(a, text(L, goodY + 36, `CLEARLY BETTER · ${good.length}`, { size: 32, weight: 700, fill: C.blue }));
    if (bad.length) out += group(a, text(L, badY + 38, `CLEARLY WORSE · ${bad.length}`, { size: 32, weight: 700, fill: C.red }));
    if (grey.length) out += group(a, rect(L, stripY - 36, SAFE - L, 72, C.zone, 8, 'opacity="0.6"')
      + text((L + SAFE) / 2, stripY + 12, `${grey.length} teams: can't tell yet`, { size: 36, family: HEAD, weight: 700, anchor: "middle" }));
    return out;
  };
  const note = flagged.length ? `${flagged[0].code} (${flagged[0].record}) is clearly ${flagged[0].xg.share! > 0.5 ? "better" : "worse"} than its record.` : "";
  const answer = !clear ? "All of it is still grey." : `${clear} of ${rows.length} teams are clear.\nThe rest is grey.`;
  const frame = (t: number) => shell(`Weekly · through ${day(asOf)}`,
    group(1 - ease(t, COVER, 0.3), text(L, 620, "Real", { size: 210, family: HEAD, weight: 700 }) + text(L, 820, "or grey?", { size: 210, family: HEAD, weight: 700, fill: C.greyMark })
      + text(L, 960, `${rows.length} teams. Which ones can we`, { size: 60, family: HEAD, weight: 600 }) + text(L, 1030, "really tell from average?", { size: 60, family: HEAD, weight: 600 }))
    + group(during(t, COVER + 0.2, BAND), headline("Every team's share of the chances.", "Share of expected goals at 5v5. Over 50% is better."))
    + group(during(t, BAND, COLOUR), headline("The grey band is too close to call.", "Inside it, a team can't be told from average yet."))
    + group(during(t, COLOUR, FOLD), headline("Past the band, it's real.", `${good.length} clearly better, ${bad.length} clearly worse.`))
    + group(during(t, FOLD), headline(clear > rows.length / 2 ? `${clear} of ${rows.length} teams are clear.\n${grey.length} are still grey.` : answer))
    + (t > COVER ? group(ease(t, COVER + 0.2, 0.3), body(t)) : "")
    + group(ease(t, FOLD + 1, 0.4), note ? text(L, 1544, note, { size: 30, weight: 600, max: SAFE - L }) : bandKey(L, 1544, 28, `too close to 50% to call (${level}%)`)));
  const list = (x: RecordVsPlay[]) => x.map((r) => `${r.code} ${pct(r.xg.share!, 1)}`).join(", ");
  const alt = `Video, no sound: all ${rows.length} teams' share of 5v5 expected goals, first in grey, then against the ${level}% band around 50%. `
    + `${good.length ? `Clearly better: ${list(good)}. ` : ""}${bad.length ? `Clearly worse: ${list(bad)}. ` : ""}${grey.length} teams can't be told from average yet.${note ? ` ${note}` : ""}`;
  return { seconds: END, frame, alt };
}
