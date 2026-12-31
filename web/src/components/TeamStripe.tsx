import { Anchor, Box } from "@mantine/core";
import type { CSSProperties } from "react";
import { Link } from "react-router";
import { useWomen } from "./League";
import { PWHL_COLOURS } from "../lib/pwhlColours";
import { needsDarkText, TEAM_COLOURS } from "../lib/teamColours";

/**
 * A team's code on a chip in its colours. Solid = the home team in a game; light (a colour edge) = the road team, and any
 * place with no home side. So two clubs with the same colours still look different in a matchup.
 */
export function TeamChip({ code, home = false, to, pwhl: asked }: { code: string; home?: boolean; to?: boolean; pwhl?: boolean }) {
  const women = useWomen(), pwhl = asked ?? women;
  const c = (pwhl ? PWHL_COLOURS : TEAM_COLOURS)[code];   // several codes are shared, so the league picks the map
  const cls = c ? `team-chip ${home ? `solid${needsDarkText(c[0]) ? " dark-text" : ""}` : "light"}` : undefined;
  const style = c ? ({ "--chip-a": c[0], "--chip-b": c[1] } as CSSProperties) : undefined;
  return to ? <Link to={`${pwhl ? "/pwhl" : ""}/teams/${code}`} className={cls} style={style}>{code}</Link> : <span className={cls} style={style}>{code}</span>;
}

/** A game score; the winner's is boxed. */
export function Goals({ n, won }: { n: number; won: boolean }) {
  return <span className={won ? "goals won" : "goals"}>{n}</span>;
}

/** A small two-colour stripe that says which team, beside a team's full name: never alone. */
export function TeamStripe({ code, h = 16, w, pwhl }: { code: string; h?: number; w?: number; pwhl?: boolean }) {
  const c = (pwhl ? PWHL_COLOURS : TEAM_COLOURS)[code];
  if (!c) return null;
  return (
    <span className="team-stripe" style={{ height: h, width: w ?? Math.max(6, Math.round(h * 0.36)) }} aria-hidden="true">
      <span style={{ background: c[0] }} /><span style={{ background: c[1] }} />
    </span>
  );
}

/** The wide version along the top of a team page. */
export function TeamBand({ code, pwhl }: { code: string; pwhl?: boolean }) {
  const c = (pwhl ? PWHL_COLOURS : TEAM_COLOURS)[code];
  if (!c) return null;
  return (
    <div className="team-band" aria-hidden="true"><span style={{ background: c[0] }} /><span style={{ background: c[1] }} /></div>
  );
}

/** "ANA/SEA" (a traded player's season) as codes, each on its chip. */
export function TeamCodes({ teams, pwhl }: { teams: string; pwhl?: boolean }) {
  return (
    <span style={{ whiteSpace: "nowrap" }}>
      {teams.split("/").map((t, i) => <span key={t}>{i > 0 && " / "}<TeamChip pwhl={pwhl} code={t} /></span>)}
    </span>
  );
}

/** A table's team cell: the code chip on a phone (so the numbers fit beside it), stripe and full name on wider screens. */
export function TeamCell({ code, name }: { code: string; name: string }) {
  return (
    <span style={{ whiteSpace: "nowrap" }}>
      <Box component="span" hiddenFrom="sm" title={name}><TeamChip code={code} to /></Box>
      <Box component="span" visibleFrom="sm"><TeamStripe code={code} /><Anchor component={Link} to={`/teams/${code}`} size="sm" fw={500}>{name}</Anchor></Box>
    </span>
  );
}
