// Player roles from the archetype research (research/archetypes): a description of how a regular is used and what he
// does on the ice, from hits, faceoffs, penalties, special-teams time, line slot and shot volume and location.
// A label says how he plays, not how good he is, and says nothing about whether a team built this way wins.

export const ROLE_TIPS: Record<string, string> = {
  "High-volume scorer": "Forward in a top-line role with the most shots (about 15 attempts per 60), heavy power-play time and the most points per 60.",
  "Slot scorer": "Forward who scores from close in: about half his shots come from the slot, with regular power-play time.",
  "Two-way forward": "Forward on the power play and the penalty kill, often a centre who takes many faceoffs. Mid-line scoring with defensive duties.",
  "Perimeter depth forward": "Middle-six or lower forward with modest scoring and little physical or special-teams role.",
  "Defensive checker": "Forward used on the penalty kill and in the defensive zone, with few offensive-zone starts.",
  "4th-line grinder": "Fourth-line forward with the most hits (about 13 per 60) and the most penalties taken.",
  "Offensive star D": "Defenceman with the most ice time, most shots and most power-play time, and the most points per 60.",
  "Two-way workhorse": "Top-four defenceman with heavy penalty-kill time and regular power-play minutes.",
  "Puck-moving 2nd pair": "Second-pair defenceman who starts in the offensive zone, little power play and moderate scoring.",
  "Shutdown D": "Defenceman used on the penalty kill and in the defensive zone against tough matchups.",
  "Physical stay-at-home": "Defenceman with the most hits, the most penalties taken and no power-play time.",
};

export const ROLE_HOW = "A best-fit label from a statistical grouping, not a fact about the player. Skaters with enough ice time are compared with others that season on hits, faceoffs, penalties, power-play and penalty-kill time, line slot, shot volume and shot location, and grouped by similarity. The groups blend into each other, so a player near a border could fit a neighbouring role, and about one in three players lands in a different role the next season. Roles describe how a player is used; they do not rank him or show that a team built from them wins more.";
