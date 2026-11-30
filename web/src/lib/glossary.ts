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
  xGA: "Expected goals against: how many goals an average goalie would allow on the same shots.",
  GSAx: "Goals saved above expected = xGA − GA. +10 means 10 fewer goals than an average goalie would have allowed.",
  "Sv%": "Save percentage on unblocked shots (misses count as saves, so it runs lower than the NHL's).",
  TOI: "Time on ice.",
  "TOI/GP": "Average ice time per game, all situations.",
  Shots: "Unblocked shot attempts: shots on goal plus misses.",
  "5v5": "At 5-on-5 only.",
  "5v5 xGF": "Expected goals for his team at 5-on-5 with him on the ice.",
  "5v5 xGA": "Expected goals against his team at 5-on-5 with him on the ice.",
  "5v5 xGF%": "His team's share of expected goals with him on the ice at 5-on-5 (raw, not adjusted). 50% is even.",
  "5v5 xGF/60": "Expected goals for his team per 60 minutes of 5-on-5 with him on the ice.",
  "5v5 xGA/60": "Expected goals against his team per 60 minutes of 5-on-5 with him on the ice. Lower is better.",
  "5v5 xG%": "Share of the expected goals at 5-on-5 (flurry-adjusted). 50% is even.",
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
  "Power play": "Expected goals created per 60 minutes on the 5-on-4 power play.",
  "Penalty kill": "Expected goals prevented per 60 minutes on the 4-on-5 penalty kill.",
  "PP rank": "Where his power-play rating ranks on the team.",
  "PK rank": "Where his penalty-kill rating ranks on the team.",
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

/** The tip for a header label: the page's own definition first, then the site glossary. */
export const tipFor = (label: string, page?: Map<string, string>) => page?.get(label) ?? GLOSSARY[label];
