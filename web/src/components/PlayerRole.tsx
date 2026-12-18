import { Text, Tooltip } from "@mantine/core";
import { IconInfoCircle } from "@tabler/icons-react";
import { loadCsv, seasonLabel, useLoad } from "../data";
import { ROLE_HOW, ROLE_TIPS } from "../lib/roles";
import { HeadTip } from "./HeadTip";

type RoleRow = { player_id: number; season: number; role: string; gp: number };

/** "Best-fit role: Two-way forward" under a skater's name, with what the role means and how it is decided
 *  (a statistical grouping, not a fact); nothing when he hasn't played enough to have one. */
export function PlayerRole({ id, current }: { id: number; current: number }) {
  const all = useLoad("player-roles", () => loadCsv<RoleRow>("player_roles.csv"));
  const mine = (all.data ?? []).filter((r) => Number(r.player_id) === id);
  const row = mine.length ? mine.reduce((a, b) => (Number(b.season) > Number(a.season) ? b : a)) : null;
  if (!row) return null;
  const stale = Number(row.season) !== current;
  return (
    <Text size="sm" mt={2} className="player-role">
      Best-fit role{stale ? ` in ${seasonLabel(row.season)}` : ""}: <HeadTip label={<b>{row.role}</b>} tip={ROLE_TIPS[row.role]} />
      {!stale && <span style={{ opacity: 0.7 }}> ({row.gp} games so far)</span>}
      {" "}
      <Tooltip label={ROLE_HOW} multiline w={300} withArrow openDelay={100} position="bottom" zIndex={300}
        events={{ hover: true, focus: true, touch: true }}>
        <span className="has-tip" tabIndex={0} role="img" aria-label="How this role is decided" style={{ display: "inline-flex", verticalAlign: "-2px", cursor: "help" }}>
          <IconInfoCircle size={15} />
        </span>
      </Tooltip>
    </Text>
  );
}
