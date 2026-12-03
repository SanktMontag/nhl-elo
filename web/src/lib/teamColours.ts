// Team colours for the identity chips and stripes beside a team's code or name. Our own approximations of each club's two main
// colours (not official values, no logos). Identity only: never used on a bar, dot, line or number, so blue and red
// keep meaning "clearly better / worse". Plain TypeScript (the posts may reuse it).

export const TEAM_COLOURS: Record<string, [string, string]> = {
  ANA: ["#F47A38", "#111111"], BOS: ["#FFB81C", "#111111"], BUF: ["#003087", "#FFB81C"], CAR: ["#CC0A2F", "#1F1F1F"],
  CBJ: ["#002654", "#CE1126"], CGY: ["#C8102E", "#F1BE48"], CHI: ["#CF0A2C", "#1A1A1A"], COL: ["#6F263D", "#236192"],
  DAL: ["#006847", "#8F8F8C"], DET: ["#CE1126", "#E6E9EE"], EDM: ["#F25C19", "#0B2A4E"], FLA: ["#C8102E", "#041E42"],
  LAK: ["#111111", "#A2AAAD"], MIN: ["#154734", "#A6192E"], MTL: ["#AF1E2D", "#192168"], NJD: ["#CE1126", "#111111"],
  NSH: ["#F5B423", "#0B2447"], NYI: ["#00539B", "#F47D30"], NYR: ["#1F45A8", "#CE1126"], OTT: ["#C8102E", "#1B1B1B"],
  PHI: ["#F74902", "#111111"], PIT: ["#FCB514", "#111111"], SEA: ["#0B2340", "#8FD3D6"], SJS: ["#006D75", "#111111"],
  STL: ["#003087", "#FCB514"], TBL: ["#002868", "#E6E9EE"], TOR: ["#00205B", "#E6E9EE"], UTA: ["#6FA8DC", "#101010"],
  VAN: ["#00205B", "#00843D"], VGK: ["#B4975A", "#333F42"], WPG: ["#0A2147", "#7A97C8"], WSH: ["#C8102E", "#0A2245"],
};
// Earlier names of the same franchises (team pages' history rows)
TEAM_COLOURS.ARI = ["#8C2633", "#E2D6B5"];

/** Whether dark text reads better than white on this colour (for the solid, home-team chip). */
export function needsDarkText(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) > 150;
}
