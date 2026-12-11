import { Anchor, Group, Text } from "@mantine/core";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { VERDICT_WORDS, isUpset, type NightGame, type RecordVsPlay } from "../lib/overview";
import { RangeBar } from "./RealOrGrey";
import { TeamChip } from "./TeamStripe";

// The cards' way of opening a section, for site pages: a small kicker (what and when), a headline that answers the
// question in plain words, one line of context, then the picture. The detail sits below or behind a link.

/** Kicker + answer headline + one line of context, with an optional "more" link. */
export function Answer({ kicker, title, sub, to, more, children }: {
  kicker?: string; title: ReactNode; sub?: ReactNode; to?: string; more?: string; children?: ReactNode;
}) {
  return (
    <div className="answer">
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
export function ResultList({ games }: { games: NightGame[] }) {
  return (
    <div className="panel rows">
      {games.map((g) => {
        const homeWon = g.homeGoals > g.awayGoals, upset = isUpset(g.winnerChance), close = g.verdict === "coin flip";
        return (
          <Link key={g.id} to={`/game/${g.id}`} className="row-link result-row"
            aria-label={`${g.awayName} ${g.awayGoals}, ${g.homeName} ${g.homeGoals}${g.extra ? ` (${g.extra})` : ""}: game page`}>
            <span className="rr-score">
              <TeamChip code={g.away} /> <b className={`num ${homeWon ? "lost" : ""}`}>{g.awayGoals}</b>
              <span className="dash">–</span>
              <b className={`num ${homeWon ? "" : "lost"}`}>{g.homeGoals}</b> <TeamChip code={g.home} home />
              {g.extra && <span className="extra"> {g.extra}</span>}
            </span>
            <span className="rr-xg num">{g.awayXg != null && g.homeXg != null ? `${g.awayXg.toFixed(1)}–${g.homeXg.toFixed(1)} xG` : ""}</span>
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
export function SlateList({ games }: { games: { id: number; away: string; home: string; awayChance: number; projected: boolean }[] }) {
  return (
    <div className="panel rows">
      {games.map((g) => {
        const a = Math.round(g.awayChance * 100), h = 100 - a;
        const fav = (x: number) => (x >= CLEAR_FAVOURITE ? "var(--chart-more)" : "var(--chart-less)");   // ink only for a clear favourite
        return (
          <Link key={g.id} to={`/game/${g.id}`} className="row-link slate-row" aria-label={`${g.away} at ${g.home}: ${g.away} ${a}%, ${g.home} ${h}%`}>
            <span className="sr-side"><TeamChip code={g.away} /> <b className="num">{a}%</b></span>
            <span className="sr-bar" aria-hidden>
              <span style={{ width: `${a}%`, background: fav(a) }} />
              <span style={{ width: `${h}%`, background: fav(h) }} />
            </span>
            <span className="sr-side right"><b className="num">{h}%</b> <TeamChip code={g.home} home /></span>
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
export function TeamRows({ groups }: { groups: { label: string; note: string; rows: RecordVsPlay[]; empty: string }[] }) {
  return (
    <div className="panel rows">
      {groups.map((g) => (
        <div key={g.label}>
          <div className="rows-group"><b>{g.label}</b> <span>{g.note}</span></div>
          {g.rows.length === 0 && <div className="rows-empty">{g.empty}</div>}
          {g.rows.map((r) => (
            <Link key={r.code} to={`/teams/${r.code}`} className="row-link team-row" aria-label={`${r.name}: ${r.record}, 5v5 xG share ${((r.xg.share ?? 0) * 100).toFixed(1)}%`}>
              <span className="tr-team"><TeamChip code={r.code} /><span className="tr-sub num">{r.record} · {ord(r.ptsRank)} in pts</span></span>
              <RangeBar r={r} />
              <b className={`tr-share num ${r.verdict}`}>{((r.xg.share ?? 0) * 100).toFixed(1)}%</b>
            </Link>
          ))}
        </div>
      ))}
    </div>
  );
}
