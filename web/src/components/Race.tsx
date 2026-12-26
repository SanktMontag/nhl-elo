import { SegmentedControl, Stack, Text } from "@mantine/core";
import { useState } from "react";
import { movers, type SimSnapshot } from "../lib/overview";
import type { SimTeam } from "../lib/teams";
import { Answer, Glyph, KeyLine, RACE_CLEAR, RaceRows, type RaceTeam } from "./Answer";

/** One conference's playoff race on phones (with a switch), both side by side on wide screens. */
export function Race({ sim, hist, initial, more = true }: { sim: (SimTeam & { Conference: string })[]; hist: SimSnapshot[]; initial: string; more?: boolean }) {
  const confs = [...new Set(sim.map((t) => t.Conference))].sort();
  const [conf, setConf] = useState(confs.includes(initial) ? initial : confs[0]);
  const wk = movers(hist, 7, 64);
  const change = new Map([...wk.up, ...wk.down].map((m) => [m.code, m.eloChange]));
  const of = (c: string): RaceTeam[] => sim.filter((t) => t.Conference === c).map((t) => ({
    code: t.Abbrev, elo: t.ELO, eloWeek: change.get(t.Abbrev) ?? null, proj: t["Proj PTS"], p10: t["PTS p10"], p90: t["PTS p90"], playoffs: t.Playoffs,
  }));
  const grey = (ts: RaceTeam[]) => ts.filter((t) => t.playoffs < RACE_CLEAR && t.playoffs > 1 - RACE_CLEAR).length;
  const short = (c: string) => c.replace(/ern$/, "");
  const parts = confs.map((c) => ({ c, ts: of(c) }));
  const total = parts.reduce((n, p) => n + grey(p.ts), 0);
  return (
    <Stack gap={6}>
      <Answer kicker="The playoff race · 10,000 simulated seasons" to={more ? "/outlook" : undefined} more="Outlook"
        title={total === 0 ? "Every team's fate looks settled." : `${parts.map((p) => `${grey(p.ts)} of ${p.ts.length} ${short(p.c)}`).join(" and ")} teams are still in the grey area.`}
        sub={`Eight in each conference make it. Each season is played out from the teams' ELO ratings; ${RACE_CLEAR * 100}% or more counts as in, ${Math.round((1 - RACE_CLEAR) * 100)}% or less as out.`} />
      {/* phones: one conference at a time; wide screens: both side by side, no switch */}
      <SegmentedControl className="narrow-only" size="xs" value={conf} onChange={setConf} color="dark" data={confs.map((c) => ({ value: c, label: c }))} style={{ alignSelf: "flex-start" }} />
      <div className="race-pair">
        {parts.map((p) => (
          <div key={p.c} className={p.c === conf ? "" : "wide-only"}>
            <Text className="kicker wide-only-block" mb={4}>{p.c}</Text>
            <RaceRows teams={p.ts} />
          </div>
        ))}
      </div>
      <KeyLine items={[[<Glyph kind="band" />, "points in 8 of 10 seasons"], [<Glyph kind="cut" />, "last playoff spot"], [<Glyph kind="settled" />, "settled"], ["▲▼", "ELO change from results, past week"]]} />
    </Stack>
  );
}

