import { Anchor, SimpleGrid, Stack, Table, Text, Title } from "@mantine/core";
import { Link } from "react-router";
import type { ReactNode } from "react";
import { FORWARD, loadCsv, seasonLabel, useLoad, useMeta, type RatingRow, type SkaterRow } from "../data";
import { fmt, niceDate, Signed } from "../format";
import { LoadError, Loading } from "../components/States";

const MIN_5V5 = 150;   // minutes before a 5v5 rating is listed among the leaders

function Leaders({ title, rows, value }: { title: string; rows: { id: number; name: string; team: string; v: number }[]; value: (v: number) => ReactNode }) {
  return (
    <div className="panel">
      <Text fw={600} ff="heading" px="sm" pt="xs">{title}</Text>
      <Table verticalSpacing={4} fz="sm">
        <Table.Tbody>
          {rows.map((r, i) => (
            <Table.Tr key={r.id}>
              <Table.Td w={28} c="dimmed" className="num">{i + 1}</Table.Td>
              <Table.Td><Anchor component={Link} to={`/player/${r.id}`} size="sm">{r.name}</Anchor></Table.Td>
              <Table.Td c="dimmed">{r.team}</Table.Td>
              <Table.Td ta="right">{value(r.v)}</Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </div>
  );
}

export default function Overview() {
  const meta = useMeta();
  const season = meta.data?.current_season;
  const data = useLoad(`overview-${season}`, async () => {
    if (!season) return null;
    const [r, sk] = await Promise.all([loadCsv<RatingRow>("ratings.csv"), loadCsv<SkaterRow>(`skaters_${season}.csv`)]);
    return { r, sk };
  });
  const gkInfo = useGoalieNames();

  if (meta.error) return <LoadError message={meta.error} />;
  if (!meta.data || !data.data) return data.error ? <LoadError message={data.error} /> : <Loading />;

  const { r, sk } = data.data;
  const info = new Map(sk.map((s) => [s.player_id, s]));
  const top = (pick: (x: RatingRow) => number | null, keep: (x: RatingRow) => boolean, n = 5) =>
    r.filter((x) => keep(x) && pick(x) != null && info.has(x.player_id))
      .sort((a, b) => pick(b)! - pick(a)!).slice(0, n)
      .map((x) => ({ id: x.player_id, name: info.get(x.player_id)!.name, team: info.get(x.player_id)!.team, v: pick(x)! }));
  const ev = (pos: (p: string) => boolean) => top((x) => x.ev_net, (x) => (x.ev_toi ?? 0) >= MIN_5V5 && pos(info.get(x.player_id)?.pos ?? ""));
  const cov = meta.data.seasons[String(season)];
  const gk = r.filter((x) => x.pos_group === "G" && (x.gk_xga ?? 0) >= 100).sort((a, b) => b.gk_saved_per100! - a.gk_saved_per100!).slice(0, 5);

  return (
    <Stack gap="lg">
      <div className="prose">
        <Title order={1}>{seasonLabel(season!)} so far</Title>
        <Text c="dimmed" size="sm">
          Player ratings include every game through {niceDate(meta.data.last_game)}: {cov.games} so far,
          {cov.games_with_shifts} of them with shift charts.
          Ratings are adjusted for teammates, opponents, score and zone starts, and updated every night.
        </Text>
      </div>
      <SimpleGrid cols={{ base: 1, md: 2, xl: 3 }} spacing="md">
        <Leaders title="Best 5v5 forwards (net xG/60)" rows={ev((p) => FORWARD.has(p))} value={(v) => <Signed v={v} />} />
        <Leaders title="Best 5v5 defence (net xG/60)" rows={ev((p) => p === "D")} value={(v) => <Signed v={v} />} />
        <Leaders title="Best finishers (goals per xG)" value={(v) => <span className="num">{fmt(v)}×</span>}
          rows={top((x) => x.fin, (x) => (x.fin_shots ?? 0) >= 300)} />
        <Leaders title="Best goalies (saved per 100 xG)" value={(v) => <Signed v={v} digits={1} />}
          rows={gk.map((x) => ({ id: x.player_id, name: gkInfo.get(x.player_id)?.name ?? String(x.player_id), team: gkInfo.get(x.player_id)?.team ?? "", v: x.gk_saved_per100! }))} />
      </SimpleGrid>
      <Text size="xs" c="dimmed" className="prose">
        Leaders need {MIN_5V5}+ 5v5 minutes this season, 300+ career shots (finishing) or 100+ expected goals faced (goalies).
        <Anchor component={Link} to="/about" size="xs"> How the numbers work</Anchor>.
      </Text>
    </Stack>
  );
}

function useGoalieNames() {
  const meta = useMeta();
  const season = meta.data?.current_season;
  const g = useLoad(`gnames-${season}`, () => loadCsv<{ player_id: number; name: string; team: string }>(`goalies_${season}.csv`));
  return new Map((g.data ?? []).map((x) => [x.player_id, x]));
}
