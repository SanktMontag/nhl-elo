import { Text } from "@mantine/core";
import { loadCsv, seasonLabel, useLoad } from "../data";
import { ROLE_NOTE, ROLE_TIPS } from "../lib/roles";
import { HeadTip } from "./HeadTip";

type RoleRow = { player_id: number; season: number; role: string; gp: number };

/** "Role: Two-way forward (2026-27)" under a skater's name; nothing when he hasn't played enough to have one. */
export function PlayerRole({ id, current }: { id: number; current: number }) {
  const all = useLoad("player-roles", () => loadCsv<RoleRow>("player_roles.csv"));
  const mine = (all.data ?? []).filter((r) => Number(r.player_id) === id);
  const row = mine.length ? mine.reduce((a, b) => (Number(b.season) > Number(a.season) ? b : a)) : null;
  if (!row) return null;
  const stale = Number(row.season) !== current;
  return (
    <Text size="sm" mt={2} className="player-role">
      Role{stale ? ` in ${seasonLabel(row.season)}` : ""}: <HeadTip label={<b>{row.role}</b>} tip={`${ROLE_TIPS[row.role] ?? ""} ${ROLE_NOTE}`.trim()} />
      {!stale && <span style={{ opacity: 0.7 }}> ({row.gp} games so far)</span>}
    </Text>
  );
}
