// The game preview as a full-screen video: the win chance starts at 50-50 and moves as each thing the model uses is added:
// team ELO, home ice, then tonight's lineups. The steps are the model's own sum (all three add up in ELO points before
// becoming a chance), and they end on exactly the card's number (preview.ts). Home ice is what is left once the two ELOs
// and the two lineups are taken out: about 30 points for every home team.

import { callIt } from "./reel.ts";
import { favouriteWord, lastName, when, type GamePreview, type PreviewTeam } from "./preview.ts";
import { L, R, SAFE, during, ease, group, headline, line, mix, rect, shell, type Reel } from "./reelKit.ts";
import { C, HEAD, chipWidth, coded, day, signed, text } from "./svg.ts";

const COVER = 2.4, STEP = 3, END = 4.6;
const toElo = (p: number) => (Math.log(p / (1 - p)) * 400) / Math.LN10;
const toChance = (elo: number) => 1 / (1 + 10 ** (-elo / 400));

/** What the film reads of a game. `plain`: the chance is ELO and home ice only, with no lineups in it (the PWHL). */
type Side = Pick<PreviewTeam, "code" | "name" | "elo" | "record" | "total" | "absences" | "likely">;
export type ReelGame = Pick<GamePreview, "date" | "start" | "adjHome"> & { away: Side; home: Side; plain?: boolean };
export function previewReel(g: ReelGame): Reel {
  const { away, home } = g, sides = [away, home];
  const known = away.total != null && home.total != null;
  const ratings = home.elo - away.elo, lineups = known ? home.total!.elo - away.total!.elo : 0, all = toElo(g.adjHome), ice = all - ratings - lineups;
  const say = { [away.code]: callIt(away.name), [home.code]: callIt(home.name) };
  const names = (pick: (t: Side) => string | null) => sides.map((t) => { const s = pick(t); return s ? `${t.code} ${s}` : ""; }).filter(Boolean).join("  ·  ");
  const out = names((t) => { const a = t.absences.filter((x) => x.pelo != null); return a.length ? a.slice(0, 2).map((x) => lastName(x.name)).join(", ") : null; });
  const net = names((t) => (t.likely.length ? `${lastName(t.likely[0].name)} ${Math.round(t.likely[0].p * 100)}%` : null));

  const steps = [
    { title: "Team ELO", say: "Start with how good they are.", to: ratings, notes: [`${away.code} ${away.elo}  ·  ${home.code} ${home.elo}`, g.plain ? "Every team started at 1500." : "League average is 1500."] },
    ...(g.plain ? [{ title: "Home ice", say: "Add home ice.", to: all, notes: [`Worth about ${Math.round((all - ratings) / 5) * 5} ELO points to ${say[home.code].mid}.`, "The same for every home team."] }] : known ? [
      { title: "Home ice", say: "Add home ice.", to: ratings + ice, notes: [`Worth about ${Math.round(ice / 5) * 5} ELO points to ${say[home.code].mid}.`, "The same for every home team."] },
      { title: "Expected lineups", say: "Then who's expected to play.", to: all, notes: [`${away.code} ${signed(away.total!.elo, 0)}  ·  ${home.code} ${signed(home.total!.elo, 0)} ELO points${home.total!.vsUsual ? " against usual" : ""}`,
        out ? `Out: ${out}` : "", net ? `Likely in net: ${net}` : ""].filter(Boolean) },
    ] : [{ title: "Home ice and lineups", say: "Add home ice and lineups.", to: all, notes: [out ? `Out: ${out}` : "", net ? `Likely in net: ${net}` : ""].filter(Boolean) }]),
  ].map((s, i) => ({ ...s, a: COVER + 0.2 + i * STEP }));
  const chances = [0.5, ...steps.map((s) => toChance(s.to))], shown = chances.map((c) => Math.round(c * 100));
  const finish = COVER + 0.2 + steps.length * STEP;
  const hc = g.adjHome, fav = hc >= 0.5 ? home : away, dog = fav === home ? away : home, even = Math.abs(Math.max(hc, 1 - hc) - 0.5) < 0.05;
  const verdict = even ? "It looks like a coin flip." : `${say[fav.code].start} ${say[fav.code].wins === "win" ? "are" : "is"} ${favouriteWord(Math.max(hc, 1 - hc))} over ${say[dog.code].mid}.`;
  const start = when(g.start), basis = g.plain ? "ELO and home ice only" : "projected lineups";

  /** Home win chance at time t: each step glides from the last one. */
  const chanceAt = (t: number) => steps.reduce((c, s, i) => mix(c, chances[i + 1], ease(t, s.a + 0.9, 0.9)), 0.5);
  const board = (t: number) => {
    const h = chanceAt(t), a = 1 - h, w = R - L, aw = (w - 8) * a, hs = Math.round(h * 100);
    return [{ t: away, c: 100 - hs, x: L, anchor: "start" as const }, { t: home, c: hs, x: R, anchor: "end" as const }].map((s, i) =>
      coded(i ? R - chipWidth(56) : L, 590, s.t.code, { size: 56, home: i === 1 })
      + text(i ? R - chipWidth(56) - 20 : L + chipWidth(56) + 20, 588, i ? "Home" : "Away", { size: 30, fill: C.grey, anchor: s.anchor })
      + text(s.x, 752, `${s.c}%`, { size: 170, family: HEAD, weight: 700, fill: s.c >= 50 ? C.ink : C.grey, anchor: s.anchor })).join("")
      + rect(L, 790, aw, 48, a >= h ? C.ink : C.zone, 8) + rect(L + aw + 8, 790, w - 8 - aw, 48, h >= a ? C.ink : C.zone, 8)
      + line(540, 780, 540, 848, C.mid, 3);
  };
  const ledger = (t: number) => {
    let y = 930, body = "";
    steps.forEach((s, i) => {
      const d = shown[i + 1] - shown[i], who = d > 0 ? home : away, now = t < s.a + STEP || i === steps.length - 1;
      body += group(ease(t, s.a + 0.2, 0.35), text(L, y, s.title, { size: 46, family: HEAD, weight: 700, fill: now ? C.ink : C.text2 })
        + s.notes.map((n, k) => text(L, y + 46 + k * 42, n, { size: 31, fill: C.text2, max: SAFE - L })).join(""))
        + group(ease(t, s.a + 1.5, 0.35), text(SAFE, y, d === 0 ? "no change" : `${who.code} +${Math.abs(d)}`, { size: 42, family: HEAD, weight: 700, fill: d === 0 ? C.grey : C.ink, anchor: "end" })
        + (d === 0 ? "" : text(SAFE, y + 40, "win chance", { size: 27, fill: C.grey, anchor: "end" })));
      y += 60 + s.notes.length * 42 + 48;
      if (i < steps.length - 1) body += group(ease(t, steps[i + 1].a, 0.3), line(L, y - 62, SAFE, y - 62, C.line, 2));
    });
    return body;
  };
  const frame = (t: number) => shell(`Game preview · ${day(g.date)}${start ? ` · ${start}` : ""}`,
    group(1 - ease(t, COVER, 0.3), [away, home].map((s, i) => {
      const y = 560 + i * 270, z = 130;
      return coded(L, y, s.code, { size: z, home: i === 1 }) + text(L + chipWidth(z) + 40, y - 38, `${i ? "Home" : "Away"} · ${s.record}`, { size: 38, fill: C.text2 })
        + text(L + chipWidth(z) + 40, y + 12, `Team ELO ${s.elo}`, { size: 38, fill: C.text2 });
    }).join("") + text(L, 694, "at", { size: 56, family: HEAD, weight: 600, fill: C.grey })
      + text(L, 1040, "Who has the edge,", { size: 84, family: HEAD, weight: 700 }) + text(L, 1134, "and why?", { size: 84, family: HEAD, weight: 700, fill: C.grey }))
    + steps.map((s, i) => group(during(t, s.a, i === steps.length - 1 ? finish : s.a + STEP), headline(s.say, i ? "" : "Every game starts at 50-50."))).join("")
    + group(during(t, finish), headline(verdict))
    + (t > COVER ? group(ease(t, COVER + 0.2, 0.3), board(t) + ledger(t)) : "")
    + group(ease(t, finish + 0.4, 0.4), text(L, 1530, `A rough estimate, from ${basis}. Even big favourites lose often.`, { size: 27, fill: C.text2, max: SAFE - L })));
  const alt = `Video, no sound: ${away.code} at ${home.code}. The win chance starts at 50-50 and moves as each piece is added. `
    + steps.map((s, i) => `${s.title}: ${away.code} ${100 - shown[i + 1]}%, ${home.code} ${shown[i + 1]}%.`).join(" ") + ` ${verdict} ${out ? `Out: ${out.replace(/ {2}· {2}/g, "; ")}. ` : ""}${net ? `Likely in net: ${net.replace(/ {2}· {2}/g, "; ")}. ` : ""}A rough estimate, from ${basis}.`;
  return { seconds: finish + END, frame, alt };
}
