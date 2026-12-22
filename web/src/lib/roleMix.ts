// Team role mix and zone-time ranks, from the archetype research data files (data/player_roles.csv, data/team_zone_time.csv).
// Pure functions so they can be checked without the page.

export type RoleRow = { player_id: number; season: number; role: string; gp: number; team_tri: string; group: "F" | "D"; toi5: number };
export type ZoneRow = { season: number; tri: string; oz: number; nz: number; dz: number; cf: number };

export const F_ROLES = ["High-volume scorer", "Slot scorer", "Two-way forward", "Perimeter depth forward", "Defensive checker", "4th-line grinder"];
export const D_ROLES = ["Offensive star D", "Two-way workhorse", "Puck-moving 2nd pair", "Shutdown D", "Physical stay-at-home"];

/** Share of a team's regulars' 5v5 minutes by role, for one group (forwards or defence). */
export function roleMix(rows: RoleRow[], team: string, season: number, group: "F" | "D") {
  const mine = rows.filter((r) => r.team_tri === team && Number(r.season) === season && r.group === group);
  const total = mine.reduce((s, r) => s + Number(r.toi5), 0);
  const names = group === "F" ? F_ROLES : D_ROLES;
  return {
    total, players: mine.length,
    shares: names.map((role) => {
      const m = mine.filter((r) => r.role === role).sort((a, b) => Number(b.toi5) - Number(a.toi5));
      return { role, share: total > 0 ? m.reduce((s, r) => s + Number(r.toi5), 0) / total : 0, n: m.length, ids: m.map((r) => Number(r.player_id)) };
    }),
  };
}

/** One team's zone-time rows by season with league ranks (1 = most offensive-zone time, 1 = least defensive-zone time). */
export function zoneRanks(rows: ZoneRow[], team: string) {
  const out: { season: number; oz: number; dz: number; nz: number; cf: number; ozRank: number; dzRank: number; of: number; ozAvg: number; dzAvg: number }[] = [];
  for (const s of [...new Set(rows.map((r) => Number(r.season)))].sort((a, b) => b - a)) {
    const all = rows.filter((r) => Number(r.season) === s);
    const me = all.find((r) => r.tri === team);
    if (!me) continue;
    out.push({ season: s, oz: Number(me.oz), dz: Number(me.dz), nz: Number(me.nz), cf: Number(me.cf), of: all.length,
      ozRank: 1 + all.filter((r) => Number(r.oz) > Number(me.oz)).length, dzRank: 1 + all.filter((r) => Number(r.dz) < Number(me.dz)).length,
      ozAvg: all.reduce((a, r) => a + Number(r.oz), 0) / all.length, dzAvg: all.reduce((a, r) => a + Number(r.dz), 0) / all.length });
  }
  return out;
}
