import { bandwidth, kde } from "../lib/leagueShape";
import { useBase } from "./League";
import { Anchor, Group, Text } from "@mantine/core";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { VERDICT_WORDS, isUpset, type NightGame, type RecordVsPlay } from "../lib/overview";
import { RangeBar } from "./RealOrGrey";
import { TeamChip } from "./TeamStripe";

// The cards' way of opening a section, for site pages: a small kicker (what and when), a headline that answers the
// question in plain words, one line of context, then the picture. The detail sits below or behind a link.

/** Kicker + answer headline + one line of context, with an optional "more" link. */
export function Answer({ kicker, title, sub, to, more, children, small = false }: {
  kicker?: string; title: ReactNode; sub?: ReactNode; to?: string; more?: string; children?: ReactNode; small?: boolean;
}) {
  return (
    <div className={small ? "answer small" : "answer"}>
      {kicker && <Text className="kicker">{kicker}</Text>}
      <Group justify="space-between" align="baseline" wrap="nowrap" gap="sm">
        <h2 className="answer-title">{title}</h2>
        {to && <Anchor component={Link} to={to} size="sm" style={{ whiteSpace: "nowrap" }}>{more ?? "See all"} →</Anchor>}
      </Group>
      {sub && <Text size="sm" c="dimmed" className="prose">{sub}</Text>}
      {children}
    </div>
  );
}

/** One short line of plain-language key under a picture: "Carried play: … · Close: …". */
export function KeyLine({ items }: { items: [ReactNode, string][] }) {
  return (
    <Text size="xs" c="dimmed" className="prose keyline">
      {items.map(([k, v], i) => <span key={i}>{i > 0 && " · "}<b style={{ color: "var(--mantine-color-text)" }}>{k}</b> {v}</span>)}
    </Text>
  );
}

/** Played games as one compact list: score line, xG, and the verdict; each row opens the game page. */
export function ResultList({ games, bare = false, pwhl = false }: { games: NightGame[]; bare?: boolean; pwhl?: boolean }) {
  return (
    <div className={`${bare ? "rows" : "panel rows"} game-list`}>
      {games.map((g) => {
        const homeWon = g.homeGoals > g.awayGoals, upset = isUpset(g.winnerChance), close = g.verdict === "coin flip";
        return (
          <Link key={g.id} to={`${pwhl ? "/pwhl" : ""}/game/${g.id}`} className="row-link result-row"
            aria-label={`${g.awayName} ${g.awayGoals}, ${g.homeName} ${g.homeGoals}${g.extra ? ` (${g.extra})` : ""}: game page`}>
            <span className="rr-left">
              <span className="rr-score">
                <TeamChip pwhl={pwhl} code={g.away} /> <b className={`num ${homeWon ? "lost" : ""}`}>{g.awayGoals}</b>
                <span className="dash">–</span>
                <b className={`num ${homeWon ? "" : "lost"}`}>{g.homeGoals}</b> <TeamChip pwhl={pwhl} code={g.home} home />
                {g.extra && <span className="extra"> {g.extra}</span>}
              </span>
              {g.awayXg != null && g.homeXg != null && (
                <span className="rr-xg num">xG {g.awayXg.toFixed(1)}–{g.homeXg.toFixed(1)}</span>
              )}
            </span>
            <span />
            <span className={`rr-verdict ${close ? "close" : ""}`}>
              {g.verdict ? VERDICT_WORDS[g.verdict] : ""}{upset && <span className="upset"> · upset</span>}
            </span>
          </Link>
        );
      })}
    </div>
  );
}

/** A win chance at or above this (in %) counts as a clear favourite: drawn in ink and counted in the headline. */
export const CLEAR_FAVOURITE = 65;

/** Upcoming games as one compact list: each side's win chance as a split bar, ink only for a clear favourite. */
export function SlateList({ games, bare = false, pwhl = false }: { games: { id: number | string; away: string; home: string; awayChance: number; projected: boolean }[]; bare?: boolean; pwhl?: boolean }) {
  return (
    <div className={`${bare ? "rows" : "panel rows"} game-list`}>
      {games.map((g) => {
        const a = Math.round(g.awayChance * 100), h = 100 - a;
        const fav = (x: number) => (x >= CLEAR_FAVOURITE ? "var(--chart-more)" : "var(--chart-less)");   // ink only for a clear favourite
        return (
          <Link key={g.id} to={`${pwhl ? "/pwhl" : ""}/game/${g.id}`} className="row-link slate-row" aria-label={`${g.away} at ${g.home}: ${g.away} ${a}%, ${g.home} ${h}%`}>
            <span className="sr-side"><TeamChip pwhl={pwhl} code={g.away} /> <b className="num">{a}%</b></span>
            <span className="sr-bar" aria-hidden>
              <span style={{ width: `${a}%`, background: fav(a) }} />
              <span style={{ width: `${h}%`, background: fav(h) }} />
            </span>
            <span className="sr-side right"><b className="num">{h}%</b> <TeamChip pwhl={pwhl} code={g.home} home /></span>
          </Link>
        );
      })}
    </div>
  );
}

const ord = (n: number) => `${n}${["th", "st", "nd", "rd"][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10 < 4 ? n % 10 : 0]}`;

/**
 * Teams as one compact list in groups, like the game lists: chip, record and points rank, the 5v5 xG share bar
 * with its grey band, and the share itself (coloured only when clear). Each row opens the team page.
 */
export function TeamRows({ groups, bare = false }: { groups: { label?: string; note?: string; rows: RecordVsPlay[]; empty: string }[]; bare?: boolean }) {
  const base = useBase();
  return (
    <div className={`${bare ? "rows" : "panel rows"} ${groups.length > 1 ? "group-cols" : ""}`}>
      {groups.map((g, gi) => (
        <div key={g.label ?? gi}>
          {g.label && <div className="rows-group"><b>{g.label}</b> <span>{g.note}</span></div>}
          {g.rows.length === 0 && <div className="rows-empty">{g.empty}</div>}
          {g.rows.map((r) => (
            <Link key={r.code} to={`${base}/teams/${r.code}`} className="row-link team-row" aria-label={`${r.name}: ${r.record}, 5v5 xG share ${((r.xg.share ?? 0) * 100).toFixed(1)}%`}>
              <span className="tr-team"><TeamChip code={r.code} home /><span className="tr-sub num">{r.record} · {ord(r.ptsRank)} in pts</span></span>
              <RangeBar r={r} />
              <b className={`tr-share num ${r.verdict}`}>{((r.xg.share ?? 0) * 100).toFixed(1)}%</b>
            </Link>
          ))}
        </div>
      ))}
    </div>
  );
}

export interface RaceTeam { code: string; elo: number; eloWeek: number | null; proj: number; p10: number; p90: number; playoffs: number }
/** Playoff chance at or above this is "in", at or below 1 − this "out"; between, the race is still in the grey area. */
export const RACE_CLEAR = 0.9;

/**
 * One conference's playoff race in rows: chip, ELO and its change this week, then the projected points as a band
 * holding 8 in 10 simulated seasons with a dot at the middle, against the line where the last playoff spot tends to
 * land; then the playoff chance. Model outputs, so never blue or red: ink for a race that's settled, grey otherwise.
 */
export function RaceRows({ teams, only, bare = false, spots = 8, at: usual }: { teams: RaceTeam[]; only?: string; bare?: boolean; /** playoff spots in the conference */ spots?: number; /** where the last spot usually lands, when the simulations say */ at?: number }) {
  const base = useBase();
  const rows = [...teams].sort((a, b) => b.playoffs - a.playoffs || b.proj - a.proj);
  const byPts = [...teams].sort((a, b) => b.proj - a.proj);
  const cut = usual ?? (byPts.length > spots ? (byPts[spots - 1].proj + byPts[spots].proj) / 2 : null);
  const lo = Math.floor(Math.min(...rows.map((r) => r.p10)) / 10) * 10, hi = Math.ceil(Math.max(...rows.map((r) => r.p90)) / 10) * 10;
  const at = (v: number) => `${((v - lo) / (hi - lo)) * 100}%`;
  const pc = (p: number) => (p >= 0.995 ? ">99%" : p < 0.005 ? "<1%" : `${Math.round(p * 100)}%`);
  return (
    <div className={bare ? "rows race" : "panel rows race"}>
      <div className="race-axis" aria-hidden>
        <span /><span className="ra-head" style={{ textAlign: "left" }}>ELO · week</span>
        <span className="ra-scale">
          {Array.from({ length: (hi - lo) / 10 + 1 }, (_, k) => lo + k * 10).filter((v) => v % 20 === 0).map((v) => <i key={v} style={{ left: at(v) }}>{v}</i>)}
          {cut != null && <i className="ra-cut" style={{ left: at(cut) }}>cut ≈{Math.round(cut)}</i>}
        </span>
        <span className="ra-head">Playoffs</span>
      </div>
      {rows.map((r, k) => ({ r, k })).filter(({ r }) => !only || r.code === only).map(({ r, k }) => {
        const settled = r.playoffs >= RACE_CLEAR || r.playoffs <= 1 - RACE_CLEAR;
        return (
          <Link key={r.code} to={`${base}/teams/${r.code}`} className={`row-link race-row ${k === spots ? "below-cut" : ""}`}
            aria-label={`${r.code}: ELO ${r.elo}, projected ${Math.round(r.proj)} points (8 in 10 seasons ${r.p10} to ${r.p90}), playoff chance ${pc(r.playoffs)}`}>
            <TeamChip code={r.code} home />
            <span className="race-elo num"><b>{r.elo}</b>{r.eloWeek ? <span> {r.eloWeek > 0 ? "▲" : "▼"}{Math.abs(r.eloWeek)}</span> : null}</span>
            <span className="race-bar" aria-hidden>
              <span className="rb-track" />
              {cut != null && <span className="rb-cut" style={{ left: at(cut) }} />}
              <span className="rb-band" style={{ left: at(r.p10), width: `calc(${at(r.p90)} - ${at(r.p10)})` }} />
              <span className={`rb-dot ${settled ? "settled" : ""}`} style={{ left: at(r.proj) }} />
            </span>
            <b className={`tr-share num ${settled ? "" : "even"}`}>{pc(r.playoffs)}</b>
          </Link>
        );
      })}
    </div>
  );
}

/**
 * Players as compact rows: name, team chip, then the value with its range drawn from 0 (blue or red only when the
 * whole range is past 0), and the number. Each row opens the player page.
 */
type PRow = { id: number; name: string; team: string; v: number; m: number; note?: string };
export function PlayerRows({ rows = [], groups, digits = 0, better = "higher", unit, noTeam = false, pwhl = false }: {
  rows?: PRow[]; groups?: { label: string; rows: PRow[] }[]; digits?: number; better?: "higher" | "lower";
  /** What the numbers are, shown as a header over the bars and values: "pELO: ELO points per game". */
  unit?: string;
  /** Leave out the team chip (on a team's own page every row is the same team). */
  noTeam?: boolean;
  pwhl?: boolean;
}) {
  const gs = groups ?? [{ label: "", rows }];
  const all = gs.flatMap((g) => g.rows);
  const span = Math.max(...all.map((r) => Math.abs(r.v) + (Number.isFinite(r.m) ? r.m : 0)), 1e-9);
  const at = (x: number) => `${50 + (x / span) * 50}%`;
  const fmt = (x: number) => `${x >= 0 ? "+" : "−"}${Math.abs(x).toFixed(digits)}`;
  return (
    <div className="panel rows">
      {unit && (
        <div className="player-axis" aria-hidden><b>{unit}</b> · middle line = average</div>
      )}
      {gs.map((g) => [g.label ? <div key={`g-${g.label}`} className="rows-group"><b>{g.label}</b></div> : null, ...g.rows.map((r) => {
        const up = Number.isFinite(r.m) && r.v - r.m > 0, down = Number.isFinite(r.m) && r.v + r.m < 0;
        const cls = (better === "higher" ? up : down) ? "good" : (better === "higher" ? down : up) ? "bad" : "even";
        return (
          <Link key={r.id} to={`${pwhl ? "/pwhl" : ""}/player/${r.id}`} className="row-link player-row" aria-label={`${r.name}, ${r.team}: ${fmt(r.v)}${Number.isFinite(r.m) ? `, range ${fmt(r.v - r.m)} to ${fmt(r.v + r.m)}` : ""}`}>
            <span className="pr-name"><b>{r.name}</b> {!noTeam && <TeamChip pwhl={pwhl} code={r.team.split("/").pop() ?? r.team} home />}{r.note && <span className="pr-note">{r.note}</span>}</span>
            <span className="race-bar" aria-hidden>
              <span className="rb-track" />
              <span className="rb-cut" style={{ left: "50%", borderLeftStyle: "solid", opacity: 0.4 }} />
              {Number.isFinite(r.m) && <span className="rb-band" style={{ left: at(r.v - r.m), width: `calc(${at(r.v + r.m)} - ${at(r.v - r.m)})` }} />}
              <span className={`pr-dot ${cls}`} style={{ left: at(r.v) }} />
            </span>
            <b className={`tr-share num ${cls}`}>{fmt(r.v)}</b>
          </Link>
        );
      })])}
    </div>
  );
}

/**
 * One player's numbers as rows, in groups that each have their own unit and scale: label (and a small note), the
 * range band around average with a dot for the number, and the number. Blue or red only when the whole range is
 * past average; no range (too few minutes, or none estimated) stays grey. Not links.
 */
export type Part = {
  label: string; v: number | null; m?: number | null; avg?: number; fmt: (x: number) => string; note?: string;
  better?: "higher" | "lower"; /** scale this row on its own, not with the rest of its group (rows in different units) */ ownScale?: boolean; /** shown instead of a bar: "too few minutes" */ instead?: string; /** everyone else's values, sorted: drawn as a shape over the row */ league?: number[];
};
/** How far from average the league reaches (all but the outer 2%). */
const reach = (r: Part) => (r.league && r.league.length >= 30 ? Math.max(...[0.01, 0.99].map((q) => Math.abs(r.league![Math.round((r.league!.length - 1) * q)] - (r.avg ?? 0)))) : 0);
const peak = (vals: number[]) => { const bw = bandwidth(vals); let t = 0; for (let i = 0; i <= 60; i++) t = Math.max(t, kde(vals, bw, vals[0] + ((vals[vals.length - 1] - vals[0]) * i) / 60)); return t; };
function RowShape({ vals, lo, hi, top, flip }: { vals: number[]; lo: number; hi: number; top: number; flip: boolean }) {
  const bw = bandwidth(vals);
  const pts = Array.from({ length: 61 }, (_, i) => `L${((flip ? 60 - i : i) / 60) * 100},${(100 - Math.min(1, kde(vals, bw, lo + ((hi - lo) * i) / 60) / top) * 100).toFixed(1)}`);
  return <svg className="row-shape" viewBox="0 0 100 100" preserveAspectRatio="none"><path d={`M${flip ? 100 : 0},100 ${pts.join(" ")} L${flip ? 0 : 100},100Z`} /></svg>;
}
export function PartRows({ groups }: { groups: { label: string; unit?: string; rows: Part[] }[] }) {
  return (
    <div className="panel rows">
      {groups.map((g) => {
        const span = Math.max(1e-9, ...g.rows.filter((r) => r.v != null && !r.instead)
          .map((r) => Math.max(Math.abs(r.v! - (r.avg ?? 0)) + (r.m != null && Number.isFinite(r.m) ? r.m : 0), reach(r))));
        // shapes in one unit share one height scale, so a narrower spread looks taller and narrower
        const shaped = g.rows.filter((r) => r.league && r.league.length >= 30), most = Math.max(0, ...shaped.filter((r) => !r.ownScale).map((r) => peak(r.league!)));
        const tops = new Map(shaped.map((r) => [r.label, r.ownScale ? peak(r.league!) : most]));
        return [
          <div key={`g-${g.label}`} className="rows-group"><b>{g.label}</b>{g.unit && <span> · {g.unit}</span>}</div>,
          ...g.rows.map((r) => {
            const avg = r.avg ?? 0, has = r.v != null && !r.instead, ranged = has && r.m != null && Number.isFinite(r.m);
            const rowSpan = r.ownScale && has ? Math.max(1e-9, Math.abs(r.v! - avg) + (ranged ? r.m! : 0), reach(r)) : span;
            const at = (x: number) => `${50 + ((x - avg) / rowSpan) * 50}%`;
            const up = ranged && r.v! - r.m! > avg, down = ranged && r.v! + r.m! < avg;
            const cls = (r.better === "lower" ? down : up) ? "good" : (r.better === "lower" ? up : down) ? "bad" : "even";
            return (
              <div key={r.label} className="row-link player-row part-row"
                aria-label={`${r.label}: ${has ? r.fmt(r.v!) : r.instead ?? "none"}${ranged ? `, range ${r.fmt(r.v! - r.m!)} to ${r.fmt(r.v! + r.m!)}` : ""}`}>
                <span className="pr-name"><b>{r.label}</b>{r.note && <span className="pr-note">{r.note}</span>}</span>
                {has ? (
                  <span className="race-bar" aria-hidden>
                    {r.league && r.league.length >= 30 && <RowShape vals={r.league} lo={avg - rowSpan} hi={avg + rowSpan} top={tops.get(r.label)!} flip={r.better === "lower"} />}
                    <span className="rb-track" />
                    <span className="rb-cut" style={{ left: "50%", borderLeftStyle: "solid", opacity: 0.4 }} />
                    {ranged && <span className="rb-band" style={{ left: at(r.v! - r.m!), width: `calc(${at(r.v! + r.m!)} - ${at(r.v! - r.m!)})` }} />}
                    <span className={`pr-dot ${cls}`} style={{ left: at(r.v!) }} />
                  </span>
                ) : <span className="pr-note">{r.instead ?? "–"}</span>}
                <b className={`tr-share num ${cls}`}>{has ? r.fmt(r.v!) : "–"}</b>
              </div>
            );
          }),
        ];
      })}
    </div>
  );
}

/**
 * Tiny pictures for key lines, drawn like the marks they explain, so a key can show instead of describe:
 * range (band, dot, centre line), tick (a typical player's mark), line, faint (a season-average hairline), band (luck band).
 */
export function Glyph({ kind }: { kind: "range" | "tick" | "line" | "faint" | "band" | "cut" | "settled" | "shape" }) {
  const ink = "var(--mantine-color-text)";
  return (
    <svg className="glyph" width={kind === "range" ? 30 : 18} height={12} viewBox={`0 0 ${kind === "range" ? 30 : 18} 12`} aria-hidden>
      {kind === "shape" && <path d="M0,12 C5,12 6,1 9,1 C12,1 13,12 18,12Z" fill="var(--zone)" />}
      {kind === "range" && <>
        <line x1={0} x2={30} y1={6} y2={6} stroke="var(--mantine-color-default-border)" strokeWidth={2} />
        <line x1={9} x2={9} y1={0} y2={12} stroke={ink} strokeWidth={1} opacity={0.4} />
        <rect x={12} y={1.5} width={16} height={9} rx={4.5} fill="var(--zone)" opacity={0.8} />
        <circle cx={20} cy={6} r={4} fill="var(--chart-less)" />
      </>}
      {kind === "tick" && <><line x1={2} x2={16} y1={6} y2={6} stroke="var(--mantine-color-gray-5)" strokeWidth={6} strokeLinecap="round" /><rect x={8} y={0} width={2} height={12} fill={ink} /></>}
      {kind === "line" && <path d="M1,9 L6,4 L11,7 L17,2" fill="none" stroke={ink} strokeWidth={2} />}
      {kind === "faint" && <line x1={1} x2={17} y1={6} y2={6} stroke={ink} strokeWidth={1} opacity={0.35} />}
      {kind === "band" && <rect x={1} y={1} width={16} height={10} rx={2} fill={ink} opacity={0.12} />}
      {kind === "cut" && <line x1={9} x2={9} y1={0} y2={12} stroke={ink} strokeWidth={1.5} strokeDasharray="2 2" />}
      {kind === "settled" && <circle cx={9} cy={6} r={5} fill="var(--chart-more)" />}
    </svg>
  );
}

/**
 * Teams ranked by ELO as compact rows: rank, chip, record, a bar from 1500 (average) and the rating with its two parts
 * (base, usual lineup) or its change this season. A model output, so never blue or red. In two columns (1–16, 17–32) in wide containers.
 */
export interface EloTeamRow {
  code: string; rank: number; elo: number;
  /** The rating without the usual lineup; when given, the small numbers are base and lineup instead of the season change. */
  base?: number; lineup?: number | null;
  delta: number | null; record: string; pts: number | null;
}
/** `show` writes the rating and `diff` its parts and changes in another unit (the Teams page's goals); ELO points without them. */
export function EloRows({ teams, pwhl = false, show = String, diff }: { teams: EloTeamRow[]; pwhl?: boolean; show?: (elo: number) => string; diff?: (points: number) => string }) {
  const span = Math.max(40, ...teams.map((t) => Math.abs(t.elo - 1500)));
  const at = (v: number) => `${50 + ((v - 1500) / span) * 50}%`;
  const half = Math.ceil(teams.length / 2);
  const parts = teams.length > 8 ? [teams.slice(0, half), teams.slice(half)] : [teams];
  const sg = diff ?? ((v: number) => (v > 0 ? `+${v}` : v < 0 ? `−${-v}` : "±0"));
  const label = diff ? "rating" : "ELO";
  return (
    <div className={`panel rows ${parts.length > 1 ? "group-cols" : ""}`}>
      {parts.map((p, i) => (
        <div key={i}>
          {p.map((t) => (
            <Link key={t.code} to={`${pwhl ? "/pwhl" : ""}/teams/${t.code}`} className="row-link elo-row" aria-label={`#${t.rank} ${t.code}: ${label} ${show(t.elo)}${t.lineup != null ? `, base ${show(t.base!)}, usual lineup ${sg(t.lineup)}` : t.delta != null ? `, ${sg(t.delta)} this season` : ""}, ${t.record}`}>
              <span className="er-rank num">{t.rank}</span>
              <span className="tr-team"><TeamChip pwhl={pwhl} code={t.code} home /><span className="tr-sub num">{t.record}{t.pts != null ? ` · ${t.pts} pts` : ""}</span></span>
              <span className="race-bar" aria-hidden>
                <span className="rb-track" />
                <span className="rb-cut" style={{ left: "50%", borderLeftStyle: "solid", opacity: 0.4 }} />
                <span className="er-fill" style={{ left: at(Math.min(t.elo, 1500)), width: `calc(${at(Math.max(t.elo, 1500))} - ${at(Math.min(t.elo, 1500))})` }} />
              </span>
              <span className="er-elo num"><b>{show(t.elo)}</b>{t.lineup != null ? <span style={{ whiteSpace: "nowrap" }}>{show(t.base!)} {sg(t.lineup)}</span> : t.delta != null && <span>{sg(t.delta)}</span>}</span>
            </Link>
          ))}
        </div>
      ))}
    </div>
  );
}

/**
 * Chances as compact rows: chip, a short note, an ink bar scaled to the biggest chance shown and the chance. Model
 * outputs, so never blue or red. Each row opens the team page.
 */
export function OddsRows({ rows, pwhl = false }: { rows: { code: string; p: number; note?: string }[]; pwhl?: boolean }) {
  const top = Math.max(...rows.map((r) => r.p), 1e-9);
  const pc = (p: number) => (p >= 0.995 ? ">99%" : p > 0 && p < 0.005 ? "<1%" : `${Math.round(p * 100)}%`);
  return (
    <div className={`panel rows ${rows.length > 6 ? "group-cols" : ""}`}>
      {(rows.length > 6 ? [rows.slice(0, Math.ceil(rows.length / 2)), rows.slice(Math.ceil(rows.length / 2))] : [rows]).map((part, i) => (
        <div key={i}>
          {part.map((r) => (
            <Link key={r.code} to={`${pwhl ? "/pwhl" : ""}/teams/${r.code}`} className="row-link odds-row" aria-label={`${r.code}: ${pc(r.p)}`}>
              <span className="tr-team"><TeamChip pwhl={pwhl} code={r.code} home />{r.note && <span className="tr-sub num">{r.note}</span>}</span>
              <span className="race-bar" aria-hidden><span className="rb-track" /><span className="er-fill" style={{ left: 0, width: `${(r.p / top) * 100}%` }} /></span>
              <b className="tr-share num">{pc(r.p)}</b>
            </Link>
          ))}
        </div>
      ))}
    </div>
  );
}

/**
 * How each team gets in: a bar split into 1st, 2nd and 3rd in the division and a wild card, in ink shades (a model
 * output, never blue or red), adding up to the playoff chance. Each row opens the team page.
 */
export interface PathTeam { code: string; first: number; second: number; third: number; wc: number; playoffs: number }
export function PathRows({ teams, pwhl = false }: { teams: PathTeam[]; pwhl?: boolean }) {
  const pc = (p: number) => (p >= 0.995 ? ">99%" : p > 0 && p < 0.005 ? "<1%" : `${Math.round(p * 100)}%`);
  const seg = (k: string, v: number) => (v > 0.002 ? <span key={k} className={`path-${k}`} style={{ width: `${v * 100}%` }} /> : null);
  return (
    <div className="rows">
      {teams.map((t) => (
        <Link key={t.code} to={`${pwhl ? "/pwhl" : ""}/teams/${t.code}`} className="row-link path-row"
          aria-label={`${t.code}: playoffs ${pc(t.playoffs)}; 1st ${pc(t.first)}, 2nd ${pc(t.second)}, 3rd ${pc(t.third)}, wild card ${pc(t.wc)}`}>
          <span className="tr-team"><TeamChip pwhl={pwhl} code={t.code} home /><span className="tr-sub num">3rd {pc(t.third)} · WC {pc(t.wc)}</span></span>
          <span className="path-bar" aria-hidden>{seg("first", t.first)}{seg("second", t.second)}{seg("third", t.third)}{seg("wc", t.wc)}</span>
          <b className="tr-share num">{pc(t.playoffs)}</b>
        </Link>
      ))}
    </div>
  );
}
