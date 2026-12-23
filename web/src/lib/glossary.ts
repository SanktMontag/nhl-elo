// Short definitions of column headers used across the site, shown when a reader hovers (or taps) a header.
// A page's own "What the columns mean" list takes precedence over these (see components/HeadTip.tsx).

import { PELO_HELP } from "./pelo.ts";

export const GLOSSARY: Record<string, string> = {
  pELO: PELO_HELP,
  GP: "Games played.",
  "In a spot": "In a playoff position that day: top three in the division or a wild card, ranked by points percentage (points ÷ 2 × games played, so games in hand don't count against a team), then regulation wins, regulation + OT wins, wins and goal differential.",
  G: "Goals, all situations.",
  GA: "Goals allowed.",
  xG: "Expected goals: how many goals an average shooter would score from these shots, given where and how each was taken.",
  ixG: "Individual expected goals: goals an average shooter would score from his own unblocked shots.",
  xGA: "Expected goals against: how many goals an average goalie this season would allow on the same shots.",
  GSAx: "Goals saved above expected = xGA − GA. +10 means 10 fewer goals than an average goalie this season would have allowed. Each season's expected goals are scaled so the average goalie is 0.",
  "Sv%": "Save percentage: saves divided by shots on goal.",
  TOI: "Time on ice.",
  "TOI/GP": "Average ice time per game, all situations.",
  Shots: "Shots on goal, all situations.",
  "Shots faced": "Shots on goal against him.",
  "Unblocked att.": "Unblocked shot attempts: shots on goal plus misses.",
  "5v5 Impact": "Expected goals per 60 minutes of 5v5 versus an average skater, offence plus defence, adjusted for linemates, opponents and usage.",
  "Off Impact": "Adjusted expected goals his team creates per 60 minutes of 5v5, above an average skater.",
  "Def Impact": "Adjusted expected goals his team prevents per 60 minutes of 5v5, compared with an average skater. Positive = fewer chances against.",
  "PP Impact": "Adjusted expected goals created per 60 minutes of power play with him, above average.",
  "PK Impact": "Adjusted expected goals prevented per 60 minutes of penalty kill with him, compared with average.",
  "5v5": "At 5-on-5 only.",
  "5v5 xGF": "Expected goals for his team at 5-on-5 with him on the ice.",
  "5v5 xGA": "Expected goals against his team at 5-on-5 with him on the ice.",
  "5v5 xGF%": "His team's share of expected goals with him on the ice at 5-on-5 (raw, not adjusted). 50% is an equal split.",
  "5v5 xGF/60": "Expected goals for his team per 60 minutes of 5-on-5 with him on the ice.",
  "5v5 xGA/60": "Expected goals against his team per 60 minutes of 5-on-5 with him on the ice. Lower is better.",
  "5v5 xG%": "Share of the expected goals at 5-on-5 (flurry-adjusted). 50% is an equal split.",
  "Rel xGF%": "His on-ice 5v5 xGF% minus his team's xGF% without him.",
  Rel: "Relative to his team without him on the ice.",
  ELO: "Team strength rating. 1500 is average; a 100-point edge makes a team about a 64% favourite on neutral ice.",
  "ELO swing": "How much the team's ELO moved after this game.",
  "W–L–OTL": "Wins, regulation losses, and overtime or shootout losses.",
  PTS: "Standings points: 2 for a win, 1 for an overtime or shootout loss.",
  "Win chance": "The model's chance of winning before the game.",
  Chance: "The model's chance of winning before the game.",
  "Playoff chance": "Share of 10,000 simulated seasons in which the team makes the playoffs.",
  "Cup chance": "Share of 10,000 simulated seasons in which the team wins the Stanley Cup.",
  "Power play": "Minutes per game on the power play (his team had more skaters).",
  "Penalty kill": "Minutes per game killing penalties (his team had fewer skaters).",
  "PP rank": "Where his power-play minutes per game rank among the team's forwards or defencemen.",
  "PK rank": "Where his penalty-kill minutes per game rank among the team's forwards or defencemen.",
};

/** Turns a page's term list into header tips; "A, B" terms define both A and B. */
export function tipsFrom(terms: { term: string; def: string }[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const t of terms) {
    out.set(t.term, t.def);
    for (const part of t.term.split(/,\s*|\s\/\s/)) if (!out.has(part)) out.set(part.trim(), t.def);
  }
  return out;
}

/** For tables of one skater's numbers, where PTS is goals plus assists rather than standings points. */
export const PLAYER_TIPS = new Map([
  ["PTS", "Points: goals plus assists, all situations."],
  ["A", "Assists, all situations."],
]);

/** The tip for a header label: the page's own definition first, then the site glossary. */
export const tipFor = (label: string, page?: Map<string, string>) => page?.get(label) ?? GLOSSARY[label];
