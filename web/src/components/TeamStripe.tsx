import { TEAM_COLOURS } from "../lib/teamColours";

/** A small two-colour stripe that says which team: always beside the team's code or name, never alone. */
export function TeamStripe({ code, h = 16, w }: { code: string; h?: number; w?: number }) {
  const c = TEAM_COLOURS[code];
  if (!c) return null;
  return (
    <span className="team-stripe" style={{ height: h, width: w ?? Math.max(6, Math.round(h * 0.36)) }} aria-hidden="true">
      <span style={{ background: c[0] }} /><span style={{ background: c[1] }} />
    </span>
  );
}

/** The wide version along the top of a team page. */
export function TeamBand({ code }: { code: string }) {
  const c = TEAM_COLOURS[code];
  if (!c) return null;
  return (
    <div className="team-band" aria-hidden="true"><span style={{ background: c[0] }} /><span style={{ background: c[1] }} /></div>
  );
}

/** "ANA/SEA" (a traded player's season) as codes, each with its stripe. */
export function TeamCodes({ teams }: { teams: string }) {
  return (
    <span style={{ whiteSpace: "nowrap" }}>
      {teams.split("/").map((t, i) => <span key={t}>{i > 0 && " / "}<TeamStripe code={t} h={14} />{t}</span>)}
    </span>
  );
}
