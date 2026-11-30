import type { ReactNode } from "react";
import { Anchor, Group, SimpleGrid, Stack, Table, Text, Title } from "@mantine/core";
import { IconArrowLeft } from "@tabler/icons-react";
import { Link, useParams } from "react-router";
import { loadCsv, seasonLabel, useLoad, useMeta, type GoalieRow, type PlayerInfo, type RatingRow, type SkaterRow } from "../data";
import { fmt, mmss, niceDate, pct, Signed } from "../format";
import { LoadError, Loading } from "../components/States";

function age(birth: string | null, on: string): string {
  if (!birth) return "–";
  const b = new Date(birth), d = new Date(on);
  let a = d.getFullYear() - b.getFullYear();
  if (d < new Date(d.getFullYear(), b.getMonth(), b.getDate())) a -= 1;
  return String(a);
}

/** "31 PP min", or a warning when there are too few minutes for the rating to mean much (it's then mostly last season's). */
function minutes(m: number | null, kind: string): string | undefined {
  if (m == null) return `no ${kind} time this season`;
  return m < 10 ? `under 10 ${kind} min this season` : `${Math.round(m)} ${kind} min`;
}

function Stat({ label, value, note }: { label: string; value: ReactNode; note?: string }) {
  return (
    <div className="panel" style={{ padding: "8px 12px" }}>
      <Text size="xs" c="dimmed">{label}</Text>
      <Text fw={600} ff="heading" size="xl">{value}</Text>
      {note && <Text size="xs" c="dimmed">{note}</Text>}
    </div>
  );
}

export default function Player() {
  const id = Number(useParams().id);
  const meta = useMeta();
  const seasons = meta.data ? Object.keys(meta.data.seasons) : [];
  const data = useLoad(`player-${id}-${seasons.join()}`, async () => {
    if (!seasons.length) return null;
    const [info, ratings, ...tables] = await Promise.all([
      loadCsv<PlayerInfo>("player_info.csv"), loadCsv<RatingRow>("ratings.csv"),
      ...seasons.flatMap((s) => [loadCsv<SkaterRow>(`skaters_${s}.csv`), loadCsv<GoalieRow>(`goalies_${s}.csv`)]),
    ]);
    const rows = seasons.map((s, i) => {
      const sk = (tables[2 * i] as SkaterRow[]).find((r) => r.player_id === id);
      const gk = (tables[2 * i + 1] as GoalieRow[]).find((r) => r.player_id === id);
      return { season: s, sk, gk };
    }).filter((x) => x.sk || x.gk);
    return {
      info: (info as PlayerInfo[]).find((p) => p.player_id === id) ?? null,
      rating: (ratings as RatingRow[]).find((r) => r.player_id === id) ?? null,
      rows,
    };
  });

  if (meta.error || data.error) return <LoadError message={(meta.error ?? data.error)!} />;
  if (!meta.data || !data.data) return <Loading />;
  const { info, rating, rows } = data.data;
  const latest = rows[rows.length - 1];
  const name = info?.name ?? latest?.sk?.name ?? latest?.gk?.name;
  if (!name) return <Stack><Title order={1}>Player not found</Title><Text>There's no player {id} in the data. <Anchor component={Link} to="/skaters">Browse skaters</Anchor>.</Text></Stack>;
  const goalie = (info?.position ?? latest?.sk?.pos ?? latest?.gk?.pos) === "G";
  const team = latest?.sk?.team ?? latest?.gk?.team;

  return (
    <Stack gap="lg">
      <Anchor component={Link} to={goalie ? "/goalies" : "/skaters"} size="sm">
        <Group gap={4}><IconArrowLeft size={14} />{goalie ? "Goalies" : "Skaters"}</Group>
      </Anchor>
      <div>
        <Title order={1}>{name}</Title>
        <Text c="dimmed" size="sm">
          {[team, info?.position, info?.shoots && `shoots ${info.shoots}`, info?.birth_date && `age ${age(info.birth_date, meta.data.as_of)}`]
            .filter(Boolean).join(", ")}
        </Text>
      </div>

      {rating && !goalie && (
        <>
          <Title order={2}>Ratings, {seasonLabel(rating.season)} (through {niceDate(meta.data.last_game, false)})</Title>
          <SimpleGrid cols={{ base: 2, sm: 3, lg: 6 }} spacing="sm">
            <Stat label="5v5 net xG/60" value={<Signed v={rating.ev_net} />} note={rating.ev_net_se != null ? `± ${fmt(rating.ev_net_se)}` : rating.ev_source === "prior" ? "from last season" : undefined} />
            <Stat label="5v5 offence" value={<Signed v={rating.ev_off} />} note={rating.ev_off_se != null ? `± ${fmt(rating.ev_off_se)}` : undefined} />
            <Stat label="5v5 defence" value={<Signed v={rating.ev_def} />} note={rating.ev_def_se != null ? `± ${fmt(rating.ev_def_se)}` : undefined} />
            <Stat label="Power play xGF/60" value={<Signed v={rating.pp} />} note={minutes(rating.pp_toi, "PP")} />
            <Stat label="Penalty kill xGA/60" value={<Signed v={rating.pk} />} note={minutes(rating.pk_toi, "PK")} />
            <Stat label="Finishing" value={rating.fin != null ? `${fmt(rating.fin)}×` : "–"} note={rating.fin_shots ? `${rating.fin_shots} shots since 2021-22` : undefined} />
          </SimpleGrid>
          <Text size="xs" c="dimmed" className="prose">Positive is better than an average skater; ± is one standard error. Finishing is goals per expected goal (1.00 = average).</Text>
        </>
      )}
      {rating && goalie && (
        <SimpleGrid cols={{ base: 2, sm: 3 }} spacing="sm" maw={640}>
          <Stat label="Saved per 100 xG (talent)" value={<Signed v={rating.gk_saved_per100} digits={1} />} note={rating.gk_q_sd != null ? `± ${fmt(rating.gk_q_sd * 100, 1)}` : undefined} />
          <Stat label="xG faced since 2021-22" value={fmt(rating.gk_xga, 0)} />
          <Stat label="Goals allowed" value={fmt(rating.gk_ga, 0)} />
        </SimpleGrid>
      )}

      <Title order={2}>By season</Title>
      <Table.ScrollContainer minWidth={560}>
        <Table striped fz="sm" verticalSpacing={4} withTableBorder>
          <Table.Thead>
            {goalie ? (
              <Table.Tr><Table.Th>Season</Table.Th><Table.Th>Team</Table.Th><Table.Th ta="right">GP</Table.Th><Table.Th ta="right">GA</Table.Th><Table.Th ta="right">xGA</Table.Th><Table.Th ta="right">GSAx</Table.Th><Table.Th ta="right">Sv%</Table.Th></Table.Tr>
            ) : (
              <Table.Tr><Table.Th>Season</Table.Th><Table.Th>Team</Table.Th><Table.Th ta="right">GP</Table.Th><Table.Th ta="right">TOI/GP</Table.Th><Table.Th ta="right">G</Table.Th><Table.Th ta="right">ixG</Table.Th><Table.Th ta="right">5v5 xGF%</Table.Th><Table.Th ta="right">Rel xGF%</Table.Th></Table.Tr>
            )}
          </Table.Thead>
          <Table.Tbody>
            {[...rows].reverse().map(({ season, sk, gk }) => goalie && gk ? (
              <Table.Tr key={season}><Table.Td>{seasonLabel(season)}</Table.Td><Table.Td>{gk.teams}</Table.Td><Table.Td ta="right">{gk.gp}</Table.Td><Table.Td ta="right">{gk.ga}</Table.Td><Table.Td ta="right" className="num">{fmt(gk.xga_faced, 1)}</Table.Td><Table.Td ta="right"><Signed v={gk.gsax} digits={1} /></Table.Td><Table.Td ta="right" className="num">{pct(gk.sv_pct_unblocked)}</Table.Td></Table.Tr>
            ) : sk ? (
              <Table.Tr key={season}><Table.Td>{seasonLabel(season)}</Table.Td><Table.Td>{sk.teams}</Table.Td><Table.Td ta="right">{sk.gp}</Table.Td><Table.Td ta="right" className="num">{mmss(sk.toi / sk.gp)}</Table.Td><Table.Td ta="right">{sk.g}</Table.Td><Table.Td ta="right" className="num">{fmt(sk.ixg, 1)}</Table.Td><Table.Td ta="right" className="num">{pct(sk.oi_xgf_pct_5v5)}</Table.Td><Table.Td ta="right"><Signed v={sk.rel_xgf_pct_5v5} scale={100} digits={1} /></Table.Td></Table.Tr>
            ) : null)}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      <Text size="xs" c="dimmed">Percentiles and a rating-over-time chart are coming to this page next.</Text>
    </Stack>
  );
}
