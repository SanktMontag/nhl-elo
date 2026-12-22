import { Anchor, Text, Title } from "@mantine/core";
import { useMemo, useState, useSyncExternalStore } from "react";
import { Link } from "react-router";
import { loadCsv, seasonLabel, useLoad, useMeta, type RatingRow, type SkaterRow } from "../data";
import { Signed } from "../format";
import { getLevel, strength, subscribe, z } from "../lib/confidence";
import { zoneRanks, type RoleRow, type ZoneRow } from "../lib/roleMix";
import { buildLeague, density, mirrored, nameRows, place, rolePlayers, standing, versusAverage, type League, type RolePlayer, type RoleTemplate } from "../lib/roleShape";
import { ROLE_HOW, ROLE_TIPS } from "../lib/roles";
import { HeadTip } from "./HeadTip";

const lastName = (n: string) => n.trim().split(/\s+/).slice(1).join(" ") || n;
const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
const pc = (x: number, d = 0) => `${(x * 100).toFixed(d)}%`;
const signed = (v: number) => `${v < 0 ? "−" : "+"}${Math.abs(v).toFixed(2)}`;

/** Blue or red when the range clears an average skater at the reader's confidence level, faded when it only leans, else grey. */
function verdict(p: RolePlayer) {
  const s = p.v / p.se, clear = Math.abs(s) > z(), lean = !clear && Math.abs(s) > 1;
  return { clear, lean, cls: clear || lean ? (s > 0 ? "good" : "bad") : "even" };
}

function useTeamShape(code: string, season: number | undefined) {
  const meta = useMeta();
  const games = meta.data?.seasons[String(season)]?.games ?? 0;
  const data = useLoad(`team-shape-${season}`, async () => {
    if (!season) return null;
    const [roles, ratings, skaters] = await Promise.all([
      loadCsv<RoleRow>("player_roles.csv"), loadCsv<RatingRow>("ratings.csv"), loadCsv<SkaterRow>(`skaters_${season}.csv`),
    ]);
    return { players: rolePlayers(roles, ratings, skaters, season), ice: skaters.reduce((a, s) => a + (s.toi_5v5 ?? 0), 0) };
  });
  return useMemo(() => {
    if (!data.data || !games) return null;
    const league = buildLeague(data.data.players, data.data.ice / 5 / (games * 2));
    const team = league.players.filter((p) => p.team === code);
    return team.length ? { league, team } : null;
  }, [data.data, games, code]);
}

/** The team's outline alone, for the closed row. */
export function MiniShape({ code, season }: { code: string; season: number }) {
  const s = useTeamShape(code, season);
  if (!s) return null;
  return <svg className="rs-mini" viewBox="0 0 100 80" preserveAspectRatio="none" aria-hidden><path d={mirrored(density(s.team), 40, 8.6)} /></svg>;
}

function Row({ t, players }: { t: RoleTemplate; players: RolePlayer[] }) {
  const [open, setOpen] = useState(false);
  const named = players.filter((p) => verdict(p).cls !== "even");
  const rows = nameRows(named.map((p) => ({ x: place(p.v), text: lastName(p.name) })));
  const extra = Math.max(0, ...rows);
  const inner = (
    <>
      <span className="rs-label">
        <span className="rs-role">{t.role}</span>
        <span className="rs-seats">
          {Array.from({ length: Math.max(players.length, t.seats) }, (_, i) => <i key={i} className={i >= players.length ? "fewer" : i >= t.seats ? "extra" : ""} />)}
        </span>
      </span>
      <span className="rs-track">
        <svg viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden><path d={standing(t.ridge, 30, 28)} /></svg>
        <span className="rs-zero" style={{ left: `${place(0)}%` }} />
        <span className="rs-avg" style={{ left: `${place(t.avg)}%` }} />
        {players.map((p) => {
          const v = verdict(p), k = named.indexOf(p), size = Math.round(9 + 11 * Math.sqrt(Math.min(p.w, 650) / 650));
          return (
            <span key={p.id} className="rs-at" style={{ left: `${place(p.v)}%` }} title={p.name}>
              <span className={`rs-dot ${v.cls}${v.lean ? " lean" : ""}`} style={{ width: size, height: size, left: -size / 2, top: -size / 2 }} />
              {k >= 0 && <span className="rs-name" style={{ top: 9 + rows[k] * 13 }}>{lastName(p.name)}</span>}
            </span>
          );
        })}
      </span>
      <span className="rs-sign" aria-hidden>{players.length ? (open ? "–" : "+") : ""}</span>
    </>
  );
  const height = 58 + extra * 13;
  const about = `${t.role}: ${players.length ? players.map((p) => p.name).join(", ") : "nobody"}. An average team has ${t.seats}.`;
  return (
    <div className="rs-item">
      {players.length
        ? <button type="button" className="rs-row" style={{ height }} aria-expanded={open} aria-label={about} onClick={() => setOpen((o) => !o)}>{inner}</button>
        : <div className="rs-row" style={{ height }} role="img" aria-label={about}>{inner}</div>}
      {open && (
        <div className="rs-open">
          <Text size="xs" c="dimmed">{ROLE_TIPS[t.role]}</Text>
          <div className="rs-open-head"><span>vs an average skater</span><span>xG per 60</span></div>
          {players.map((p) => <PlayerBar key={p.id} p={p} avg={t.avg} />)}
        </div>
      )}
    </div>
  );
}

/** One player's Impact as on the rest of the site (grey band = range of an average skater), plus his role's average as a tick. */
function PlayerBar({ p, avg }: { p: RolePlayer; avg: number }) {
  const S = 0.6, at = (v: number) => ((Math.min(S, Math.max(-S, v)) + S) / (2 * S)) * 100;
  const half = z() * p.se, clear = Math.abs(p.v) > half;
  return (
    <div className="rs-player">
      <span className="rs-who"><Anchor component={Link} to={`/player/${p.id}`} size="sm">{p.name}</Anchor><Text span size="xs" c="dimmed" display="block">{p.gp} GP</Text></span>
      <span className={`rbar rs-bar ${clear ? (p.v > 0 ? "good" : "bad") : "even"}`}>
        <span className="rbar-band" style={{ left: `${at(-half)}%`, width: `${at(half) - at(-half)}%` }} />
        <span className="rbar-fill" style={{ left: `${Math.min(50, at(p.v))}%`, width: `${Math.abs(at(p.v) - 50)}%` }} />
        <span className="rbar-mid" style={{ left: "50%" }} />
        <span className="rs-tick" style={{ left: `${at(avg)}%` }} />
      </span>
      <span className="rs-value"><Signed v={p.v} digits={2} margin={half} /></span>
    </div>
  );
}

function answer(team: RolePlayer[]): string {
  const up = team.filter((p) => p.v > z() * p.se).length, down = team.filter((p) => p.v < -z() * p.se).length;
  if (!up && !down) return "Every regular is too close to an average skater to call.";
  const word = strength(), adverb = word === "Leans" ? "" : `${word.toLowerCase()} `;
  const first = up >= down ? { n: up, w: "better" } : { n: down, w: "worse" }, other = up >= down ? { n: down, w: "worse" } : { n: up, w: "better" };
  const verb = word === "Leans" ? (first.n === 1 ? "leans" : "lean") : first.n === 1 ? "is" : "are";
  return `${first.n} ${first.n === 1 ? "regular" : "regulars"} ${verb} ${adverb}${first.w} than an average skater, ${other.n || "none"} ${adverb}${other.w}.`;
}

function Shape({ code, league, team }: { code: string; league: League; team: RolePlayer[] }) {
  const total = versusAverage(team, league), m = total ? z() * total.se : 0;
  const group = (g: "F" | "D") => league.roles.filter((r) => r.group === g)
    .map((t) => <Row key={t.role} t={t} players={team.filter((p) => p.role === t.role).sort((a, b) => b.w - a.w)} />);
  return (
    <>
      <div className="rs-top">
        <div className="rs-answer">{answer(team)}</div>
        {total && (
          <div><span className="rs-total"><Signed v={total.v} digits={2} margin={m} /></span>{" "}
            <Text span size="xs" c="dimmed">5v5 xG per game vs an average team ({signed(total.v - m)} to {signed(total.v + m)})</Text></div>
        )}
      </div>
      <div>
        <svg className="rs-shape" viewBox="0 0 100 80" preserveAspectRatio="none" role="img" aria-label={`${code}'s regulars by 5v5 Impact, against an average team`}>
          <path className="mine" d={mirrored(density(team), 40, 8.6)} /><path className="league" d={mirrored(league.shape, 40, 8.6)} />
        </svg>
        <div className="rs-axis"><span>◀ worse</span><span className="rs-key"><span><i className="k-mine" />{code}</span><span><i className="k-league" />average team</span></span><span>better ▶</span></div>
      </div>
      <div className="rs-cols">
        <div><Title order={4} c="dimmed" fz="sm">Forwards</Title>{group("F")}</div>
        <div><Title order={4} c="dimmed" fz="sm">Defence</Title>{group("D")}</div>
      </div>
      <div className="rs-key wrap">
        <span><i className="k-all" />all NHL</span><span><i className="k-avg" />role average</span><span><i className="k-zero" />average skater</span>
        <span><i className="rs-dot good" />better</span><span><i className="rs-dot bad" />worse</span>
        {getLevel() >= 80 && <span><i className="rs-dot bad lean" />faded: leans</span>}<span><i className="rs-dot even" />can't tell</span>
        <span className="rs-seats"><i className="extra" />extra</span><span className="rs-seats"><i className="fewer" />one fewer</span>
        <span><HeadTip label="How roles work" tip={ROLE_HOW} /></span>
      </div>
    </>
  );
}

/** "Team shape and roles" on a team page: the regulars' 5v5 Impact as a shape and role by role, against an average NHL team,
 *  and where the puck is (zone time). Descriptive only: neither has been shown to predict results beyond a team's total talent. */
export function TeamRoster({ code, season }: { code: string; season: number }) {
  useSyncExternalStore(subscribe, getLevel);   // colours follow the reader's confidence level
  const shape = useTeamShape(code, season);
  const zones = useLoad("team-zone-time", () => loadCsv<ZoneRow>("team_zone_time.csv"));
  const zs = useMemo(() => (zones.data ? zoneRanks(zones.data, code).slice(0, 4) : []), [zones.data, code]);
  return (
    <>
      {shape && <Shape code={code} {...shape} />}
      {zs.length > 0 && (
        <div>
          <Title order={3} mb={4}>Where the puck is</Title>
          <div className="rz-row rz-head"><span /><span><span>own zone</span><span>offensive zone</span></span><span>rank</span></div>
          {zs.map((r) => (
            <div key={r.season} className="rz-row" role="img" aria-label={`${seasonLabel(r.season)}: ${pc(r.dz)} own zone, ${pc(r.oz)} offensive zone, ${ordinal(r.ozRank)} of ${r.of}`}>
              <span>{seasonLabel(r.season).slice(2)}</span>
              <span className="rz-rink">
                <span style={{ flex: r.dz }}>{pc(r.dz)}</span><span className="nz" style={{ flex: r.nz }} /><span className="oz" style={{ flex: r.oz }}>{pc(r.oz)}</span>
                <i style={{ left: pc(r.dzAvg, 1) }} /><i style={{ right: pc(r.ozAvg, 1) }} />
              </span>
              <b>{ordinal(r.ozRank)}</b>
            </div>
          ))}
          <Text size="xs" c="dimmed">Ticks: league average. Rank: 5v5 offensive-zone time (NHL EDGE).</Text>
        </div>
      )}
    </>
  );
}
