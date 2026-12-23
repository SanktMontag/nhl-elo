import { Anchor, Table, Text } from "@mantine/core";
import { Link } from "react-router";
import { loadCsv, useLoad, type GameRow } from "../data";
import type { TeamXgGame } from "../lib/teams";
import { TeamChip } from "./TeamStripe";
import { fmt, mmss, niceDate, pct } from "../format";
import { gameFiles, lastGames, splitByTeam, type Split } from "../lib/games";
import { Loading } from "./States";
import { Th } from "./HeadTip";
import { PLAYER_TIPS } from "../lib/glossary";

export interface Who { id: number; name: string; teams: string }

/** Every game of the given players this season, from their teams' game files (loaded lazily). */
export function useGames(season: string, who: Who[]) {
  const files = [...new Set(who.flatMap((w) => gameFiles(season, w.teams)))];
  const ids = new Set(who.map((w) => w.id));
  return useLoad(`games-${season}-${files.join()}-${[...ids].join()}`, async () => {
    const parts = await Promise.all(files.map((f) => loadCsv<GameRow>(f)));
    const byId = new Map<number, GameRow[]>();
    const seen = new Set<string>();
    for (const r of parts.flat()) {
      if (!ids.has(r.player_id)) continue;
      const k = `${r.player_id}-${r.game_id}`;
      if (seen.has(k)) continue;
      seen.add(k);
      if (!byId.has(r.player_id)) byId.set(r.player_id, []);
      byId.get(r.player_id)!.push(r);
    }
    return byId;
  });
}

/** Every row of the given teams' game files this season (for team ranks). */
export function useTeamGames(season: string, teams: string) {
  const files = gameFiles(season, teams);
  return useLoad(`team-games-${season}-${files.join()}`, async () => (await Promise.all(files.map((f) => loadCsv<GameRow>(f)))).flat());
}

const notYet = <Text size="sm" c="dimmed">Game-by-game numbers aren't published yet; they arrive with the next nightly update.</Text>;

function SplitRow({ s, label }: { s: Split; label?: React.ReactNode }) {
  return (
    <Table.Tr>
      {label !== undefined && <Table.Td>{label}</Table.Td>}
      <Table.Td><Anchor component={Link} to={`/teams/${s.team}`} size="sm">{s.team}</Anchor></Table.Td>
      <Table.Td className="num">{niceDate(s.first, false)} – {niceDate(s.last, false)}</Table.Td>
      <Table.Td ta="right" className="num">{s.gp}</Table.Td>
      <Table.Td ta="right" className="num">{mmss(s.gp ? s.toi / s.gp : null)}</Table.Td>
      <Table.Td ta="right" className="num">{s.g}</Table.Td>
      <Table.Td ta="right" className="num">{fmt(s.ixg, 1)}</Table.Td>
      <Table.Td ta="right" className="num">{fmt(s.xgf60)}</Table.Td>
      <Table.Td ta="right" className="num">{fmt(s.xga60)}</Table.Td>
      <Table.Td ta="right" className="num">{pct(s.xgfPct)}</Table.Td>
      <Table.Td ta="right" className="num">{pct(s.offPct)}</Table.Td>
      <Table.Td ta="right" className="num">{s.relPct == null ? "–" : `${s.relPct > 0 ? "+" : s.relPct < 0 ? "−" : ""}${Math.abs(100 * s.relPct).toFixed(1)}`}</Table.Td>
    </Table.Tr>
  );
}

const splitHead = (withPlayer: boolean) => (
  <Table.Thead>
    <Table.Tr>
      {withPlayer && <Table.Th>Player</Table.Th>}
      <Table.Th>Team</Table.Th><Table.Th>Dates</Table.Th><Th ta="right">GP</Th><Th ta="right">TOI/GP</Th>
      <Th ta="right">G</Th><Th ta="right">ixG</Th><Th ta="right">5v5 xGF/60</Th>
      <Th ta="right">5v5 xGA/60</Th><Th ta="right">5v5 xGF%</Th>
      <Table.Th ta="right">Team without him</Table.Th><Th ta="right">Rel</Th>
    </Table.Tr>
  </Table.Thead>
);

export const SPLIT_NOTE = "Split at each team change. Raw results with no margin: a few games with a new team is a very small sample, so read the gap between lines as a hint, not a verdict.";

/** By-team lines for one or more players (the before / after of a trade). */
export function TeamSplits({ season, who }: { season: string; who: Who[] }) {
  const games = useGames(season, who);
  if (games.error) return notYet;
  if (!games.data) return <Loading />;
  const many = who.length > 1;
  return (
    <>
      <Table.ScrollContainer minWidth={760}>
        <Table striped fz="sm" verticalSpacing={4} withTableBorder>
          {splitHead(many)}
          <Table.Tbody>
            {who.flatMap((w) => splitByTeam(games.data!.get(w.id) ?? []).map((s) => (
              <SplitRow key={`${w.id}-${s.team}`} s={s} label={many ? w.name : undefined} />
            )))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      <Text size="xs" c="dimmed" className="prose">
        {SPLIT_NOTE} On-ice columns use games with an NHL shift chart. Team without him: his team's 5v5 xG share in the
        same games while he was on the bench; Rel is his share minus that, in points. A low xGF% on a team that's just as
        low without him says more about the team than about him.
      </Text>
    </>
  );
}

/** Who was home, as `game_id:team` keys, for the chips (solid = home). `failed`: the file didn't load, so nobody is known. */
export function useHomeSides(season: string): { home: Set<string>; failed: boolean } {
  const d = useLoad(`home-sides-${season}`, async () => {
    const rows = await loadCsv<TeamXgGame>(`team_xg_${season}.csv`);
    return new Set(rows.filter((r) => r.home).map((r) => `${r.game_id}:${r.team}`));
  });
  return { home: d.data ?? new Set<string>(), failed: d.error != null };
}

export const HOME_UNKNOWN = "Couldn't load who was home, so every chip shows the road style.";

/** One player's last games, newest first. */
export function GameLog({ season, who, n = 10 }: { season: string; who: Who; n?: number }) {
  const games = useGames(season, [who]);
  const { home, failed } = useHomeSides(season);
  if (games.error) return notYet;
  if (!games.data) return <Loading />;
  const rows = lastGames(games.data.get(who.id) ?? [], n);
  if (!rows.length) return <Text size="sm" c="dimmed">No games this season.</Text>;
  return (
    <>
    {failed && <Text size="xs" c="dimmed">{HOME_UNKNOWN}</Text>}
    <Table.ScrollContainer minWidth={520}>
      <Table striped fz="sm" verticalSpacing={4} withTableBorder>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Date</Table.Th><Table.Th>Team</Table.Th><Table.Th>Opp</Table.Th>
            <Th ta="right">G</Th><Th ta="right" tips={PLAYER_TIPS}>A</Th><Th ta="right" tips={PLAYER_TIPS}>PTS</Th><Th ta="right">TOI</Th><Th ta="right">Shots</Th><Th ta="right">ixG</Th>
            <Th ta="right">5v5 xGF</Th><Th ta="right">5v5 xGA</Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {rows.map((r) => (
            <Table.Tr key={r.game_id}>
              <Table.Td className="num">{niceDate(r.date, false)}</Table.Td>
              <Table.Td><TeamChip code={r.team} home={home.has(`${r.game_id}:${r.team}`)} to /></Table.Td>
              <Table.Td><TeamChip code={r.opp} home={home.has(`${r.game_id}:${r.opp}`)} to /></Table.Td>
              <Table.Td ta="right" className="num">{r.g ?? 0}</Table.Td>
              <Table.Td ta="right" className="num">{r.a ?? "–"}</Table.Td>
              <Table.Td ta="right" className="num">{r.a == null ? "–" : (r.g ?? 0) + r.a}</Table.Td>
              <Table.Td ta="right" className="num">{mmss(r.toi)}</Table.Td>
              <Table.Td ta="right" className="num">{r.isog ?? 0}</Table.Td>
              <Table.Td ta="right" className="num">{fmt(r.ixg)}</Table.Td>
              <Table.Td ta="right" className="num">{r.has_shifts ? fmt(r.oi_xgf_5v5) : "–"}</Table.Td>
              <Table.Td ta="right" className="num">{r.has_shifts ? fmt(r.oi_xga_5v5) : "–"}</Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </Table.ScrollContainer>
    </>
  );
}
