// Hashtags per platform. The rule: tag only the team the post is about, and keep it short.
//   Bluesky: #HockeySky, the lead team, #NHL     X: up to two teams, lead first (or nothing)
//   Threads: one topic tag                        Instagram: #NHL, the team(s), #HockeyAnalytics, #Hockey (3–5)
//   Discord: none
// Team tags are the clubs' own 2026-27 hashtags as published by hockey sites (Pro Hockey Rumors, Inside the Rink),
// the best public stand-in for "most used": actual use per platform isn't measured. Edit TEAM_TAGS to change one.

export const TEAM_TAGS: Record<string, string> = {
  ANA: "FlyTogether", BOS: "NHLBruins", BUF: "LetsGoBuffalo", CAR: "CarolinaCulture", CBJ: "CBJ", CGY: "Flames",
  CHI: "Blackhawks", COL: "GoAvsGo", DAL: "TexasHockey", DET: "LGRW", EDM: "LetsGoOilers", FLA: "FlaPanthers",
  LAK: "GoKingsGo", MIN: "mnwild", MTL: "GoHabsGo", NJD: "NJDevils", NSH: "Preds", NYI: "Isles", NYR: "NYR",
  OTT: "GoSensGo", PHI: "LetsGoFlyers", PIT: "LetsGoPens", SEA: "SeaKraken", SJS: "SJSharks", STL: "stlblues",
  TBL: "GoBolts", TOR: "PassionNeverSleeps", UTA: "TusksUp", VAN: "Canucks", VGK: "VegasBorn", WPG: "GoJetsGo", WSH: "ALLCAPS",
};

// PWHL: the eight established teams as listed for 2025-26 (@TXHT_Hockey on X). The four 2026-27 teams (DET, HAM, SJ,
// VGS) follow the same #PWHL<city> pattern and are NOT confirmed: edit them here once the clubs' tags are known.
export const PWHL_TEAM_TAGS: Record<string, string> = {
  BOS: "PWHLFleet", MIN: "PWHLFrost", MTL: "PWHLVictoire", NY: "PWHLSirens", OTT: "PWHLCharge", TOR: "PWHLSceptres",
  SEA: "PWHLSeattle", VAN: "PWHLVancouver", DET: "PWHLDetroit", HAM: "PWHLHamilton", SJ: "PWHLSanJose", VGS: "PWHLVegas",
};

type TagPlatform = "x" | "bluesky" | "threads" | "instagram" | "discord";

/** In priority order: when a caption is nearly full, tags are dropped from the end. `lead` is the team the post is about. */
export function hashtags(p: TagPlatform, lead?: string, teams: string[] = [], league?: "pwhl"): string[] {
  const table = league === "pwhl" ? PWHL_TEAM_TAGS : TEAM_TAGS;   // several codes are in both leagues
  const lg = league === "pwhl" ? "#PWHL" : "#NHL";
  const team = (c?: string) => (c && table[c] ? `#${table[c]}` : "");
  const first = team(lead);
  const all = p === "x" ? [...new Set([first, ...teams.map(team)].filter(Boolean))].slice(0, 2)
    : p === "bluesky" ? ["#HockeySky", first, lg]
    : p === "threads" ? [first || lg]
    : p === "instagram" ? [lg, first, ...teams.map(team), "#HockeyAnalytics", "#Hockey"]
    : [];
  return [...new Set(all.filter(Boolean))].slice(0, 5);
}
