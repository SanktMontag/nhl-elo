// Hashtags per platform. The rule: tag only the team the post is about, and keep it short.
//   Bluesky: #HockeySky, the lead team, #NHL     X: the lead team only (or nothing)
//   Threads: one topic tag                        Instagram: #NHL, the team(s), #HockeyAnalytics, #Hockey (3–5)
//   Discord: none
// Plain team-name tags, edit TEAM_TAGS to change one.

export const TEAM_TAGS: Record<string, string> = {
  ANA: "AnaheimDucks", BOS: "NHLBruins", BUF: "Sabres", CAR: "Canes", CBJ: "BlueJackets", CGY: "CalgaryFlames",
  CHI: "Blackhawks", COL: "ColoradoAvalanche", DAL: "DallasStars", DET: "RedWings", EDM: "Oilers", FLA: "FlaPanthers",
  LAK: "LAKings", MIN: "mnwild", MTL: "Habs", NJD: "NJDevils", NSH: "Preds", NYI: "Isles", NYR: "NYR", OTT: "Sens",
  PHI: "Flyers", PIT: "Penguins", SEA: "SeaKraken", SJS: "SJSharks", STL: "stlblues", TBL: "TBLightning",
  TOR: "MapleLeafs", UTA: "UtahMammoth", VAN: "Canucks", VGK: "GoldenKnights", WPG: "NHLJets", WSH: "WashingtonCapitals",
};

type TagPlatform = "x" | "bluesky" | "threads" | "instagram" | "discord";

/** In priority order: when a caption is nearly full, tags are dropped from the end. `lead` is the team the post is about. */
export function hashtags(p: TagPlatform, lead?: string, teams: string[] = []): string[] {
  const team = (c?: string) => (c && TEAM_TAGS[c] ? `#${TEAM_TAGS[c]}` : "");
  const first = team(lead);
  const all = p === "x" ? [first]
    : p === "bluesky" ? ["#HockeySky", first, "#NHL"]
    : p === "threads" ? [first || "#NHL"]
    : p === "instagram" ? ["#NHL", first, ...teams.map(team), "#HockeyAnalytics", "#Hockey"]
    : [];
  return [...new Set(all.filter(Boolean))].slice(0, 5);
}
