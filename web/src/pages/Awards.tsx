import { Anchor, Stack, Text, Title } from "@mantine/core";
import { Link } from "react-router";
import { useMemo } from "react";
import { LoadError, Loading } from "../components/States";
import { ConfidencePicker } from "../components/Guide";
import { RookieTag } from "../components/RookieTag";
import { TeamStripe } from "../components/TeamStripe";
import { loadCsv, seasonLabel, useLoad, useMeta, type GoalieRow, type PlayerInfo, type RatingRow, type SkaterRow } from "../data";
import { niceDate, useConfidence } from "../format";
import { zFor, type Level } from "../lib/confidence";
import { awardBoards, REAL_SHOT, type AwardBoard } from "../lib/awards";
import { defaultMinToi } from "../lib/skaters";

const pct = (c: number) => (c < 0.005 ? "<1%" : c < 0.1 ? `${(c * 100).toFixed(1)}%` : `${Math.round(c * 100)}%`);
const goals = (v: number) => `${v < 0 ? "−" : "+"}${Math.abs(v).toFixed(1)}`;

function Board({ b, level }: { b: AwardBoard; level: number }) {
  const lead = b.rows[0];
  const z = zFor(level as Level);
  return (
    <div>
      <Title order={2}>{b.award.trophy}: {b.award.who.toLowerCase()}</Title>
      <Text size="sm" c="dimmed" className="prose" mb={6}>{b.award.blurb}</Text>
      {!lead ? <Text size="sm">Not enough rated players yet.</Text> : (
        <>
          <Text size="sm" mb={6}>
            {lead.chance >= 0.5 ? <><b>{lead.name}</b> is the model's pick, with a {pct(lead.chance)} chance of being the best.</>
              : <>No clear pick: the best chance is {lead.name}'s, {pct(lead.chance)}.</>}{" "}
            {b.contenders > 1 ? `${b.contenders} players have a real shot (${Math.round(REAL_SHOT * 100)}% or more); the model can't separate them yet.` : ""}
          </Text>
          <div role="list" className="award-list">
            {b.rows.slice(0, 8).map((r, i) => {
              const lo = r.value - z * r.se, hi = r.value + z * r.se;
              const cls = lo > 0 ? "good" : hi < 0 ? "bad" : "even";
              return (
                <div key={r.id} role="listitem" className="panel" style={{ padding: "6px 10px", marginBottom: 4 }}>
                  <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
                    <Text span size="xs" c="dimmed" w={16} className="num">{i + 1}</Text>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <Anchor component={Link} to={`/player/${r.id}`} fw={600} size="sm">{r.name}</Anchor>
                      {r.rookie ? <RookieTag /> : null}
                      <Text size="xs" c="dimmed" className="num"><TeamStripe code={r.team} />{r.team} · {r.pos} · {r.gp} GP</Text>
                    </div>
                    <div style={{ textAlign: "right" }}>
                      <Text fw={700} fz={18} ff="heading" className="num" lh={1.1}>{pct(r.chance)}</Text>
                      <Text size="xs" className={`num ${cls}`}>{goals(r.value)} ±{(z * r.se).toFixed(1)}</Text>
                    </div>
                  </div>
                  <div className="pbar-track" style={{ height: 4, marginTop: 4 }} aria-hidden>
                    <div className="pbar-fill even" style={{ width: `${Math.max(r.chance * 100, 1)}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
          <Text size="xs" c="dimmed" mt={2}>{b.field} players in the pool. Right column: {b.award.measure} this season, with its {level}% range.</Text>
        </>
      )}
    </div>
  );
}

export default function Awards() {
  const meta = useMeta();
  const level = useConfidence();
  const season = meta.data ? String(meta.data.current_season) : "";
  const data = useLoad(`awards-${season}`, async () => {
    if (!season) return null;
    const [skaters, goalies, ratings, info] = await Promise.all([
      loadCsv<SkaterRow>(`skaters_${season}.csv`), loadCsv<GoalieRow>(`goalies_${season}.csv`), loadCsv<RatingRow>("ratings.csv"), loadCsv<PlayerInfo>("player_info.csv"),
    ]);
    return { skaters, goalies, ratings: ratings.filter((r) => String(r.season) === season), info: new Map(info.map((p) => [p.player_id, p])) };
  });
  const games = meta.data?.seasons[season]?.games ?? 0;
  const boards = useMemo(() => (data.data && meta.data ? awardBoards({ ...data.data, season, minToi: defaultMinToi(games) }) : []), [data.data, meta.data, season, games]);
  if (meta.error || data.error) return <LoadError message={(meta.error ?? data.error)!} />;
  if (!meta.data || !data.data) return <Loading />;
  const played = Math.round((games / 1312) * 100);
  return (
    <Stack gap="md" maw={1000}>
      <div>
        <Title order={1}>Award watch</Title>
        <Text c="dimmed" size="sm" className="prose">
          Who the model would pick for each trophy so far in {seasonLabel(season)}, through {niceDate(meta.data.last_game)}, and how sure it is.
          This is the model's on-ice view, not a prediction of the vote: voters also weigh points, reputation and team success.
        </Text>
      </div>
      <Text size="sm" className="prose">
        <b>How the chances work.</b> Each player's value is a number of goals with a margin of error. We play the season out
        20,000 times, drawing every candidate's value from his own range, and count how often each one comes out on top.
        A high chance means the evidence points at him; a spread across many names means the ratings can't separate them.
        {played < 60 && <> About {played}% of the season has been played, so the ratings are still noisy and these lists will move.</>}
      </Text>
      <ConfidencePicker />
      {boards.map((b) => <Board key={b.award.key} b={b} level={level} />)}
      <Text size="xs" c="dimmed" className="prose">
        Skaters need about 8 minutes a game of ice time so far, goalies at least 5 games' worth. Players whose rating has no
        margin of error yet (mostly carried over from last season) are left out. The Hart and Calder pools include goalies,
        whose number is goals saved. Everything is the same data as <Anchor component={Link} to="/model#players" size="xs">pELO and the player ratings</Anchor>.
      </Text>
    </Stack>
  );
}
