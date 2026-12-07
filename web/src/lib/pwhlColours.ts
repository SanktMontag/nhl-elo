// Our own approximations of each PWHL club's two colours: not official values, no logos. Identity only (chips and
// stripes), never on bars or numbers. Several codes are also NHL codes, so this map is separate from teamColours.ts.
export const PWHL_COLOURS: Record<string, [string, string]> = {
  BOS: ["#1f4d3f", "#9cc9e0"], MIN: ["#3b2063", "#b8a6d9"], MTL: ["#7a1f3d", "#c9bfae"], NY: ["#0b7f78", "#0b2242"],
  OTT: ["#b0182c", "#f2b52b"], TOR: ["#1f4fa3", "#f4c430"], SEA: ["#4d6b60", "#8fbfd8"], VAN: ["#0f5c78", "#a5793f"],
  DET: ["#141414", "#c8102e"], HAM: ["#7d2e22", "#d9a441"], SJ: ["#1c6ea4", "#ee7a2f"],
  // Vegas has not played in the data yet, so its code is a guess
  VGS: ["#4a6b3a", "#d4a63f"], VGK: ["#4a6b3a", "#d4a63f"], LV: ["#4a6b3a", "#d4a63f"], VEG: ["#4a6b3a", "#d4a63f"],
};
