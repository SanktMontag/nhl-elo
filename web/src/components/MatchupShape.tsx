import { Loader, Text, Title } from "@mantine/core";
import { useMemo, useState, useSyncExternalStore } from "react";
import { loadCsv, useLoad, useMeta } from "../data";
import { Signed } from "../format";
import { getLevel, strength, subscribe, z } from "../lib/confidence";
import type { GamePreview } from "../lib/posts/preview";
import type { PreviewInputs } from "../lib/previewData";
import type { RoleRow } from "../lib/roleMix";
import { density, halved, leagueFrom, lineupOf, mirrored, nameRows, place, standing, versusAverage, type League, type Lineup, type RolePlayer, type RoleTemplate } from "../lib/roleShape";
import { ROLE_TIPS } from "../lib/roles";
import { Dot, PlayerBar, RoleKey, Seats, lastName, signed, verdict } from "./RoleParts";
import { TeamChip } from "./TeamStripe";

const MOST = 18;   // 5v5 minutes per game of the largest dot
const byIce = (ps: RolePlayer[], role: string) => ps.filter((p) => p.role === role).sort((a, b) => b.w - a.w);

/** One team's dots and names on a role's row: the away team above the line, the home team below. */
function Side({ players, out, y, up }: { players: RolePlayer[]; out: RolePlayer[]; y: number; up: boolean }) {
  const all = [...out.map((p) => ({ p, out: true })), ...players.map((p) => ({ p, out: false }))];   // those playing are drawn on top
  const named = players.filter((p) => verdict(p).cls !== "even");
  const rows = nameRows(named.map((p) => ({ x: place(p.v), text: lastName(p.name) })));
  return all.map(({ p, out }) => {
    const k = out ? -1 : named.indexOf(p);
    return (
      <span key={p.id} className="rs-at" style={{ left: `${place(p.v)}%`, top: y }} title={out ? `${p.name} (out)` : p.name}>
        <Dot p={p} most={MOST} out={out} />
        {k >= 0 && <span className="rs-name" style={{ top: up ? -24 - rows[k] * 13 : 9 + rows[k] * 13 }}>{lastName(p.name)}</span>}
      </span>
    );
  });
}

const extraRows = (ps: RolePlayer[]) => {
  const named = ps.filter((p) => verdict(p).cls !== "even");
  return Math.max(0, ...nameRows(named.map((p) => ({ x: place(p.v), text: lastName(p.name) }))));
};

function Row({ t, away, home }: { t: RoleTemplate; away: Lineup; home: Lineup }) {
  const [open, setOpen] = useState(false);
  const a = byIce(away.players, t.role), h = byIce(home.players, t.role), ao = byIce(away.out, t.role), ho = byIce(home.out, t.role);
  const all = [...a.map((p) => ({ p, note: `${away.code} · ${Math.round(p.w)} min` })), ...h.map((p) => ({ p, note: `${home.code} · ${Math.round(p.w)} min` })),
    ...ao.map((p) => ({ p, note: `${away.code} · out` })), ...ho.map((p) => ({ p, note: `${home.code} · out` }))];
  const top = extraRows(a) * 13, mid = 36 + top, height = 88 + top + extraRows(h) * 13;
  const about = `${t.role}: ${away.code} ${a.length}, ${home.code} ${h.length}; an average team has ${t.seats}.`;
  const inner = (
    <>
      <span className="rs-label">
        <span className="rs-role">{t.role}</span>
        {[{ code: away.code, n: a.length }, { code: home.code, n: h.length }].map((s) => <span key={s.code} className="rs-side"><b>{s.code}</b><Seats n={s.n} typical={t.seats} /></span>)}
      </span>
      <span className="rs-track two" style={{ height: 72 + top }}>
        <svg viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden style={{ top: mid - 20, height: 40, bottom: "auto" }}>
          <path d={standing(t.ridge, 20, 20)} /><path d={standing(t.ridge, 20, -20)} />
        </svg>
        <span className="rs-line" style={{ top: mid }} />
        <span className="rs-zero" style={{ left: `${place(0)}%`, top: mid - 24, height: 48 }} />
        <span className="rs-avg" style={{ left: `${place(t.avg)}%`, top: mid - 24, height: 48 }} />
        <Side players={a} out={ao} y={mid - 12} up />
        <Side players={h} out={ho} y={mid + 12} up={false} />
      </span>
      <span className="rs-sign" aria-hidden>{all.length ? (open ? "–" : "+") : ""}</span>
    </>
  );
  return (
    <div className="rs-item">
      {all.length
        ? <button type="button" className="rs-row" style={{ height }} aria-expanded={open} aria-label={about} onClick={() => setOpen((o) => !o)}>{inner}</button>
        : <div className="rs-row" style={{ height }} role="img" aria-label={about}>{inner}</div>}
      {open && (
        <div className="rs-open">
          <Text size="xs" c="dimmed">{ROLE_TIPS[t.role]}</Text>
          <div className="rs-open-head"><span>vs an average skater</span><span>xG per 60</span></div>
          {all.map(({ p, note }) => <PlayerBar key={p.id} p={p} avg={t.avg} note={note} />)}
        </div>
      )}
    </div>
  );
}

function Total({ l, league, home }: { l: Lineup; league: League; home?: boolean }) {
  const total = versusAverage(l.players, league), m = total ? z() * total.se : 0;
  const up = l.players.filter((p) => p.v > z() * p.se).length, down = l.players.filter((p) => p.v < -z() * p.se).length;
  const word = strength() === "Leans" ? "leaning" : strength().toLowerCase();
  return (
    <div className={home ? "home" : undefined}>
      <TeamChip code={l.code} home={home} />
      {total && <><div className="rs-total"><Signed v={total.v} digits={2} margin={m} /></div><Text size="xs" c="dimmed" className="num">{signed(total.v - m)} to {signed(total.v + m)}</Text></>}
      <Text size="sm" lh={1.3} mt={2}>{up || "None"} {word} better than an average skater, {down || "none"} {word} worse</Text>
    </div>
  );
}

function useMatchup(game: GamePreview, inputs: PreviewInputs) {  const meta = useMeta();
  const roles = useLoad("player-roles-all", () => loadCsv<RoleRow>("player_roles.csv"));
  const d = useMemo(() => {
    if (!roles.data || !meta.data) return null;
    const season = meta.data.current_season, league = leagueFrom(roles.data, inputs.ratings, inputs.skaters, season, meta.data.seasons[String(season)]?.games ?? 0);
    const names = new Map([...[...(inputs.live?.roster.values() ?? [])].flat().map((p) => [p.id, p.name] as const), ...inputs.skaters.map((s) => [s.player_id, s.name] as const)]);
    return { league, away: lineupOf(game.away, league, names), home: lineupOf(game.home, league, names) };
  }, [roles.data, meta.data, inputs, game]);
  return { d, error: roles.error };
}

/** Both outlines alone, for the closed row: away above, home below. */
export function MiniMatchup({ game, inputs }: { game: GamePreview; inputs: PreviewInputs }) {
  const { d } = useMatchup(game, inputs);
  if (!d?.away.players.length || !d.home.players.length) return null;
  return (
    <svg className="rs-mini" viewBox="0 0 100 80" preserveAspectRatio="none" aria-hidden>
      <path d={halved(density(d.away.players), 39, 8.6, -1)} /><path d={halved(density(d.home.players), 41, 8.6, 1)} />
    </svg>
  );
}

/** Both teams' expected lineups for one upcoming game, by role, against an average NHL team: away above the line, home below.
 *  Describes the lineups; it does not predict the game. */
export function MatchupShape({ game, inputs }: { game: GamePreview; inputs: PreviewInputs }) {
  useSyncExternalStore(subscribe, getLevel);   // colours follow the reader's confidence level
  const { d, error } = useMatchup(game, inputs);
  if (error) return <Text size="sm" c="red">Couldn't load the roles: {error}</Text>;
  if (!d) return <Loader size="sm" />;
  const { league, away, home } = d;
  if (!away.players.length || !home.players.length) return <Text size="sm" c="dimmed">No ratings to draw this from yet.</Text>;
  const group = (g: "F" | "D") => league.roles.filter((r) => r.group === g).map((t) => <Row key={t.role} t={t} away={away} home={home} />);
  const list = (f: (l: Lineup) => string[]) => [away, home].flatMap((l) => f(l).map((n) => `${lastName(n)} (${l.code})`)).join(", ");
  const noRole = list((l) => l.noRole), dtd = list((l) => l.dayToDay);
  return (
    <>
      <div className="rs-totals"><Total l={away} league={league} /><Total l={home} league={league} home /></div>
      <Text size="xs" c="dimmed" ta="center">5v5 xG per game vs an average team</Text>
      <div>
        <div className="rs-both">
          <svg className="rs-shape" viewBox="0 0 100 80" preserveAspectRatio="none" role="img" aria-label={`Expected lineups by 5v5 Impact against an average team: ${away.code} above the line, ${home.code} below`}>
            <path className="mine" d={halved(density(away.players), 40, 8.2, -1)} /><path className="mine" d={halved(density(home.players), 40, 8.2, 1)} />
            <path className="league" d={mirrored(league.shape, 40, 8.2)} />
          </svg>
          <span><TeamChip code={away.code} /></span><span><TeamChip code={home.code} home /></span>
        </div>
        <div className="rs-axis"><span>◀ worse</span><span className="rs-key"><span><i className="k-league" />average team</span></span><span>better ▶</span></div>
      </div>
      <div className="rs-cols">
        <div><Title order={4} c="dimmed" fz="sm">Forwards</Title>{group("F")}</div>
        <div><Title order={4} c="dimmed" fz="sm">Defence</Title>{group("D")}</div>
      </div>
      <RoleKey out />
      <Text size="xs" c="dimmed">Lineups not confirmed.{dtd && ` Day-to-day, counted in: ${dtd}.`}{noRole && ` No role yet, not counted: ${noRole}.`}</Text>
    </>
  );
}
