import { Anchor, Button, Group, Modal, Text } from "@mantine/core";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { Goals, TeamChip } from "./TeamStripe";
import { atLevel, POST_LEVEL } from "../lib/confidence";
import { realOrGrey } from "../lib/overview";
import { gamePreview, gamePreviewCard, type GamePreview } from "../lib/posts/preview";
import type { Post } from "../lib/posts/cards";
import { getRenderer } from "../lib/posts/render";
import { loadPreviewInputs } from "../lib/previewData";
import type { EloPrediction, EloTeam, TeamXgGame } from "../lib/teams";
import { isUpset, VERDICT_WORDS, type NightGame } from "../lib/overview";
import { useLoad, type Meta } from "../data";

/**
 * Lineup-informed previews for a set of upcoming games, shared by the Games page and the Overview: loads the lineup
 * news once, then builds each game's preview (projected-lineup win chance, who's out, call-ups).
 */
export function useUpcomingPreviews({ upcoming, preds, teams, xgRows, season, c }: {
  upcoming: EloPrediction[]; preds: EloPrediction[]; teams: EloTeam[]; xgRows: TeamXgGame[]; season: Meta["current_season"]; c: (n: string) => string;
}) {
  const codes = useMemo(() => [...new Set(upcoming.flatMap((p) => [c(p.Away), c(p.Home)]))].sort(), [upcoming, c]);
  const inputs = useLoad(`games-preview-${season}-${codes.join(",")}`, () => loadPreviewInputs(season, codes));
  const play = useMemo(() => realOrGrey(teams, xgRows).teams, [teams, xgRows]);
  const previews = useMemo(() => {
    const m = new Map<number, GamePreview>();
    if (!inputs.data) return m;
    const d = inputs.data;
    for (const p of upcoming) {
      const g = gamePreview({ gameId: p.game_id, pred: preds, teams: teams as never, play, teamGames: xgRows, skaters: d.skaters, goalies: d.goalies,
        ratings: d.ratings, logs: d.logs, live: d.live, notes: d.notes, goalieProj: d.goalieProj });
      if (g) m.set(p.game_id, g);
    }
    return m;
  }, [inputs.data, upcoming, preds, teams, play, xgRows]);
  /** Win chance (0–100) for a side: from the projected lineups when we have them, else the model's own. */
  const chance = (p: EloPrediction, home: boolean) => {
    const g = previews.get(p.game_id);
    return g ? (home ? g.adjHome : 1 - g.adjHome) * 100 : p[home ? "Home Win %" : "Away Win %"];
  };
  return { previews, chance, inputs: inputs.data ?? null, loading: !inputs.data && !inputs.error, failed: !!inputs.error };
}

/** The social game-preview card (same image as /posts), drawn in the browser. */
export function PreviewModal({ game, onClose }: { game: GamePreview | null; onClose: () => void }) {
  const draw = useCallback(() => atLevel(POST_LEVEL, () => gamePreviewCard(game!, POST_LEVEL)), [game]);   // post cards always at 90%
  return <CardModal draw={game ? draw : null} onClose={onClose} title={game ? `${game.away.code} at ${game.home.code}` : ""} file={`greyarea-preview-${game?.id}`}
    alt={`Game preview: ${game?.away.name} at ${game?.home.name}, with projected lineups and win chances`}
    link={game && <Anchor component={Link} to={`/game/${game.id}`} size="sm" onClick={onClose}>Full preview page →</Anchor>} />;
}

/** Any post card as a picture to download, in a pop-up. `draw` must keep its identity while the card stays the same; null = closed. */
export function CardModal({ draw, onClose, title, alt, file, link }: { draw: (() => Post | Promise<Post>) | null; onClose: () => void; title: string; alt: string; file: string; link?: ReactNode }) {
  const [png, setPng] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    setPng(null); setErr(null);
    if (!draw) return;
    let live = true, url: string | null = null;
    Promise.all([getRenderer(), draw()]).then(([r, post]) => {
      if (!live) return;
      url = URL.createObjectURL(new Blob([r.render(post.svg) as BlobPart], { type: "image/png" }));
      setPng(url);
    }, (e: Error) => live && setErr(`Couldn't draw the card: ${e.message}`));
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
  }, [draw]);
  return (
    <Modal opened={draw != null} onClose={onClose} size="lg" title={title} centered>
      {err ? <Text size="sm" c="red">{err}</Text> : !png ? <Text size="sm" c="dimmed">Drawing the card…</Text>
        : <img src={png} alt={alt} style={{ width: "100%", height: "auto", display: "block" }} />}
      {png && draw && <Group mt="xs" justify="space-between">{link ?? <span />}<Button component="a" href={png} download={`${file}.png`} size="xs" variant="default">Download image</Button></Group>}
    </Modal>
  );
}

/**
 * A card for one upcoming game, built like the Overview's played-game card (same size and rows): the team and its win
 * chance where the played card has the goals, and its ELO where the played card has the xG; the favourite is in bold.
 */
export function UpcomingCard({ id, away, home, awayChance, homeChance, awayElo, homeElo, projected, modelAway, onPreview }: {
  id: number; away: string; home: string; awayChance: number; homeChance: number; awayElo: number; homeElo: number;
  /** True when the chances come from projected lineups; modelAway is then the model's own away chance (0–100) before lineup news. */
  projected: boolean; modelAway: number; onPreview?: () => void;
}) {
  const side = (code: string, p: number, elo: number) => (
    <div className="gc-row">
      <Text fw={p > 50 ? 700 : 500} ff="heading" size="lg" style={{ whiteSpace: "nowrap" }}>
        <TeamChip code={code} home={code === home} to />
      </Text>
      <Text fw={p > 50 ? 700 : 500} ff="heading" size="lg" className="num">{Math.round(p)}%</Text>
      <Text size="xs" c="dimmed" className="num" ta="right">{Math.round(elo)} ELO</Text>
    </div>
  );
  const moved = projected && Math.abs(awayChance - modelAway) >= 1;
  return (
    <div className="panel game-card static">
      {side(away, awayChance, awayElo)}
      {side(home, homeChance, homeElo)}
      <Text size="xs" c="dimmed">{projected ? "Projected lineups" : "Model chance"}</Text>
      <Text size="xs" c="dimmed">{!projected ? "Lineup news not in yet" : moved ? `Before lineup news: ${Math.round(modelAway)}–${100 - Math.round(modelAway)}%` : "Lineup news changes little"}</Text>
      <Group gap={4} mt={4} grow wrap="nowrap">
        {onPreview && <Button size="compact-xs" variant="light" onClick={onPreview}>Preview</Button>}
        <Button component={Link} to={`/game/${id}`} size="compact-xs" variant="default">Details</Button>
      </Group>
    </div>
  );
}


/** "62%" as the cards say it: the winner's chance before the game. */
const oddsWord = (p: number) => (p >= 0.995 ? ">99%" : p > 0 && p < 0.005 ? "<1%" : `${Math.round(p * 100)}%`);

/** A card for one played game (the Overview's last night and the Games page results): score, xG, verdict, and Details. */
export function PlayedCard({ g, swing }: { g: NightGame; swing?: number }) {
  const side = (code: string, goals: number, xg: number | null) => (
    <div className="gc-row">
      <Text fw={code === g.winner ? 700 : 500} ff="heading" size="lg" style={{ whiteSpace: "nowrap" }}>
        <TeamChip code={code} home={code === g.home} to />
      </Text>
      <Text fw={700} ff="heading" size="lg" className="num"><Goals n={goals} won={code === g.winner} /></Text>
      <Text size="xs" c="dimmed" className="num" ta="right">{xg == null ? "" : `${xg.toFixed(1)} xG`}</Text>
    </div>
  );
  const upset = isUpset(g.winnerChance);
  return (
    <div className="panel game-card static">
      {side(g.away, g.awayGoals, g.awayXg)}
      {side(g.home, g.homeGoals, g.homeXg)}
      <Text size="xs" c="dimmed">
        {g.extra ? `Final (${g.extra})` : "Final"}{g.verdict && <> · <Text span size="xs" fw={600} c="var(--mantine-color-text)">{VERDICT_WORDS[g.verdict]}</Text></>}
      </Text>
      <Text size="xs" c="dimmed">
        {upset ? `Upset: ${g.winner} had a ${oddsWord(g.winnerChance)} chance to win going in` : `${g.winner} had a ${oddsWord(g.winnerChance)} chance to win going in`}
        {swing != null && ` · ±${swing.toFixed(1)} ELO`}
      </Text>
      <Group gap={4} mt={4} grow wrap="nowrap">
        <Button component={Link} to={`/game/${g.id}`} size="compact-xs" variant="default"
          aria-label={`${g.awayName} ${g.awayGoals}, ${g.homeName} ${g.homeGoals}${g.extra ? ` (${g.extra})` : ""}: game page`}>Details</Button>
      </Group>
    </div>
  );
}
