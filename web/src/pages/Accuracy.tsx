import { Anchor, Group, Select, SimpleGrid, Stack, Table, Text, Title } from "@mantine/core";
import { useElementSize } from "@mantine/hooks";
import { useState } from "react";
import { Link } from "react-router";
import { loadCsv, seasonLabel, useLoad } from "../data";
import { niceDate } from "../format";
import { ConfidencePicker } from "../components/Guide";
import { LoadError, Loading } from "../components/States";
import { StatTile } from "../components/StatTile";
import { getLevel, z } from "../lib/confidence";
import { Th } from "../components/HeadTip";

interface Acc { season: number; Season: string; games: number; logloss: number; brier: number; pick_pct: number; home_win_pred: number; home_win_actual: number }
interface Cal { bin: string; n: number; predicted: number; actual: number }
interface Cp {
  season: number; checkpoint: string; as_of: string; franchise: number; Team: string; Abbrev: string; Conference: string;
  GP: number; PTS: number; in_spot: number | null; "Proj PTS": number; Playoffs: number; "Stanley Cup": number;
  picked: number; made_playoffs: number | null; won_cup: number | null; final_pts: number | null;
}
const CHECKPOINTS = ["Opening night", "Thanksgiving", "Christmas", "All-Star break", "Trade deadline"];
const pc = (v: number, d = 0) => `${(v * 100).toFixed(d)}%`;

export default function Accuracy() {
  const data = useLoad("accuracy", async () => {
    const [acc, cal, cp] = await Promise.all([
      loadCsv<Acc>("elo_accuracy.csv"), loadCsv<Cal>("elo_calibration.csv"), loadCsv<Cp>("elo_checkpoints.csv").catch(() => [] as Cp[]),
    ]);
    return { acc, cal, cp };
  });
  if (data.error) return <LoadError message={data.error} />;
  if (!data.data) return <Loading />;
  const { acc, cal, cp } = data.data;
  const done = acc.slice(0, -1);   // the last row is the season in progress
  const cur = acc[acc.length - 1];
  const g = done.reduce((s, r) => s + r.games, 0);
  const w = (k: "pick_pct" | "logloss") => done.reduce((s, r) => s + r[k] * r.games, 0) / g;

  return (
    <Stack gap="lg">
      <div className="prose">
        <Title order={1}>How accurate is the model?</Title>
        <Text c="dimmed" size="sm">
          Every game since 2005-06, predicted before it was played with only the games before it. The ratings are the
          site's model (v2: ELO with expected goals and, from 2025-26, the lineups that played).
        </Text>
      </div>
      <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="xs">
        <StatTile label="Favourite won" value={pc(w("pick_pct"), 1)} sub={`${done.length} seasons, ${g.toLocaleString()} games`}
          help="Share of games won by the team the model gave the better chance. Hockey is close to a coin flip game by game: even a perfect model would rarely get much past 60%." />
        <StatTile label="This season" value={pc(cur.pick_pct, 1)} sub={`${cur.games} games so far`}
          help="Same, for the season in progress." />
        <StatTile label="Log loss" value={w("logloss").toFixed(3)} sub="Coin flip: 0.693; lower is better"
          help="How surprised the model was by the results, on average: −log of the chance it gave the team that won. It rewards confident calls that come true and punishes confident misses, so it's the main score used to tune the model." />
        <StatTile label="Log loss, this season" value={cur.logloss.toFixed(3)} sub={`${cur.games} games`}
          help="Same, for the season in progress (a small sample early on)." />
      </SimpleGrid>

      <div>
        <Title order={2} mb={6}>Favourite won, by season</Title>
        <SeasonBars acc={acc} />
        <Text size="xs" c="dimmed" mt={4}>Each bar: share of that season's games won by the model's favourite. The line is 50%, a coin flip.</Text>
      </div>

      <div>
        <Title order={2} mb={6}>Do the chances mean what they say?</Title>
        <ConfidencePicker />
        <Calibration cal={cal} />
      </div>

      {cp.length > 0 && <Checkpoints cp={cp} />}
    </Stack>
  );
}

function SeasonBars({ acc }: { acc: Acc[] }) {
  const { ref, width } = useElementSize();
  const [hover, setHover] = useState<number | null>(null);
  const W = Math.max(width, 280), H = 180, padL = 36, padR = 8, padT = 8, padB = 22;
  const lo = 0.5, hi = 0.65;
  const bw = (W - padL - padR) / acc.length;
  const Y = (v: number) => padT + (1 - (Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo)) * (H - padT - padB);
  const h = hover != null ? acc[hover] : null;
  return (
    <div ref={ref} className="panel" style={{ padding: 8, position: "relative" }}>
      <svg width="100%" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Share of games won by the favourite, by season" style={{ display: "block" }}
        onPointerLeave={() => setHover(null)}>
        {[0.5, 0.55, 0.6, 0.65].map((v) => (
          <g key={v}>
            <line x1={padL} x2={W - padR} y1={Y(v)} y2={Y(v)} stroke={v === 0.5 ? "var(--mantine-color-dimmed)" : "var(--mantine-color-default-border)"} strokeWidth={1} />
            <text x={padL - 6} y={Y(v) + 4} textAnchor="end" fontSize={11} fill="var(--mantine-color-dimmed)">{Math.round(v * 100)}%</text>
          </g>
        ))}
        {acc.map((r, i) => {
          const x = padL + i * bw + 1, wd = Math.max(Math.min(bw - 2, 24), 2), y = Y(r.pick_pct), base = Y(0.5);
          const rr = Math.min(4, base - y, wd / 2);
          const inProgress = i === acc.length - 1;
          return (
            <g key={r.season} onPointerEnter={() => setHover(i)}>
              <rect x={padL + i * bw} y={padT} width={bw} height={H - padT - padB} fill="transparent" />
              <path d={`M${x},${base} V${y + rr} Q${x},${y} ${x + rr},${y} H${x + wd - rr} Q${x + wd},${y} ${x + wd},${y + rr} V${base} Z`}
                fill="var(--mantine-color-text)" opacity={hover === i ? 0.85 : inProgress ? 0.3 : 0.55} />
              {((i % 4 === 0 && acc.length - 1 - i >= 2) || inProgress) && <text x={x + wd / 2} y={H - 6} fontSize={10} textAnchor="middle" fill="var(--mantine-color-dimmed)">{r.Season.slice(2)}</text>}
            </g>
          );
        })}
      </svg>
      {h && (
        <div className="chart-tip" style={{ left: `clamp(8px, ${((padL + (hover! + 0.5) * bw) / W) * 100}% - 70px, calc(100% - 158px))` }}>
          <Text fz={12} fw={600}>{h.Season}{hover === acc.length - 1 ? " (so far)" : ""}</Text>
          <Text fz={11} className="num">Favourite won {pc(h.pick_pct, 1)}</Text>
          <Text fz={11} c="dimmed" className="num">{h.games} games · log loss {h.logloss.toFixed(3)}</Text>
        </div>
      )}
    </div>
  );
}

function Calibration({ cal }: { cal: Cal[] }) {
  const zz = z(), level = getLevel();
  return (
    <>
      <Table.ScrollContainer minWidth={480}>
        <Table striped fz="sm" verticalSpacing={4} withTableBorder mt={6}>
          <Table.Thead><Table.Tr>
            <Table.Th>Favourite's chance</Table.Th><Table.Th ta="right">Games</Table.Th><Table.Th ta="right">Predicted</Table.Th>
            <Table.Th ta="right">Actually won</Table.Th><Table.Th ta="right">{level}% range</Table.Th><Table.Th>Verdict</Table.Th>
          </Table.Tr></Table.Thead>
          <Table.Tbody>
            {cal.map((r) => {
              const se = Math.sqrt((r.actual * (1 - r.actual)) / r.n);
              const lo = r.actual - zz * se, hi = r.actual + zz * se;
              const ok = r.predicted >= lo && r.predicted <= hi;
              const label = r.bin.replace(/[(\]]/g, "").split(",").map((x) => pc(Number(x.trim()))).join("–");
              return (
                <Table.Tr key={r.bin}>
                  <Table.Td className="num">{label}</Table.Td>
                  <Table.Td ta="right" className="num">{r.n.toLocaleString()}</Table.Td>
                  <Table.Td ta="right" className="num">{pc(r.predicted, 1)}</Table.Td>
                  <Table.Td ta="right" className="num">{pc(r.actual, 1)}</Table.Td>
                  <Table.Td ta="right" className="num">{pc(Math.max(lo, 0), 1)}–{pc(Math.min(hi, 1), 1)}</Table.Td>
                  <Table.Td className={ok ? "even" : r.actual > r.predicted ? "good" : "bad"}>
                    {ok ? "Matches" : r.actual > r.predicted ? "Favourites did better" : "Favourites did worse"}
                  </Table.Td>
                </Table.Tr>
              );
            })}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      <Text size="xs" c="dimmed" mt={4} className="prose">
        Games grouped by the favourite's pre-game chance. If the chances are honest, a group of 62% favourites should win
        about 62% of the time. The range is how far the actual share could wander by luck given the number of games; "Matches"
        means the prediction is inside it.
      </Text>
    </>
  );
}

function Checkpoints({ cp }: { cp: Cp[] }) {
  const done = cp.filter((r) => r.made_playoffs != null);
  const seasons = [...new Set(done.map((r) => r.season))].sort();
  const summary = CHECKPOINTS.map((c) => {
    const per = seasons.map((s) => done.filter((r) => r.season === s && r.checkpoint === c)).filter((g) => g.length);
    const sim = per.map((g) => g.filter((r) => r.made_playoffs === 1 && r.picked === 1).length);
    const stand = per.filter((g) => g.every((r) => r.in_spot != null)).map((g) => g.filter((r) => r.made_playoffs === 1 && r.in_spot === 1).length);
    const avg = (a: number[]) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
    return { c, sim: avg(sim), stand: avg(stand), n: per.length };
  });
  const allSeasons = [...new Set(cp.map((r) => r.season))].sort().reverse();
  const [season, setSeason] = useState(String(seasons[seasons.length - 1] ?? allSeasons[0]));
  const avail = CHECKPOINTS.filter((c) => cp.some((r) => String(r.season) === season && r.checkpoint === c));
  const [check, setCheck] = useState("Thanksgiving");
  const cpk = avail.includes(check) ? check : avail[0];
  const rows = cp.filter((r) => String(r.season) === season && r.checkpoint === cpk).sort((a, b) => b.Playoffs - a.Playoffs);
  const complete = rows.length > 0 && rows.every((r) => r.made_playoffs != null);
  const right = rows.filter((r) => r.made_playoffs === 1 && r.picked === 1).length;
  const champ = rows.find((r) => r.won_cup === 1);

  return (
    <div>
      <Title order={2} mb={4}>Past playoff predictions</Title>
      <Text size="sm" c="dimmed" className="prose" mb={6}>
        Each past season since 2013-14 (the wild-card era; 2019-20 and 2020-21 left out) was re-simulated at five points using
        only the games played before that day, as the <Anchor component={Link} to="/outlook" size="sm">season outlook</Anchor> would
        have shown it then. The simulation's call is the 8 teams per conference with the best playoff chances; the standings'
        call is the teams in a playoff spot that day.
      </Text>
      <Table.ScrollContainer minWidth={460}>
        <Table striped fz="sm" verticalSpacing={4} withTableBorder>
          <Table.Thead><Table.Tr>
            <Table.Th>Playoff teams called right, of 16</Table.Th>
            {summary.map((s) => <Table.Th key={s.c} ta="right">{s.c}</Table.Th>)}
          </Table.Tr></Table.Thead>
          <Table.Tbody>
            <Table.Tr><Table.Td>Simulation</Table.Td>{summary.map((s) => <Table.Td key={s.c} ta="right" className="num">{s.sim?.toFixed(1) ?? "–"}</Table.Td>)}</Table.Tr>
            <Table.Tr><Table.Td>Standings that day</Table.Td>{summary.map((s) => <Table.Td key={s.c} ta="right" className="num">{s.stand?.toFixed(1) ?? "–"}</Table.Td>)}</Table.Tr>
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      <Text size="xs" c="dimmed" mt={4}>Averages over {seasons.length} finished seasons. On opening night nobody has played, so there are no standings to compare with.</Text>

      <Group gap="sm" mt="md" mb={6} wrap="wrap">
        <Select aria-label="Season" size="xs" w={170} allowDeselect={false} value={season} onChange={(v) => v && setSeason(v)}
          data={allSeasons.map((s) => ({ value: String(s), label: seasonLabel(s) + (seasons.includes(s) ? "" : " (in progress)") }))} />
        <Select aria-label="When" size="xs" w={240} allowDeselect={false} value={cpk} onChange={(v) => v && setCheck(v)}
          data={avail.map((c) => ({ value: c, label: `${c} (${niceDate(cp.find((r) => String(r.season) === season && r.checkpoint === c)?.as_of, false)})` }))} />
      </Group>
      {complete ? (
        <Text size="sm" mb={6}>
          Called right: <b>{right} of 16</b>.{champ && <> Eventual champion: <b>{champ.Team}</b>, given a {pc(champ["Stanley Cup"], 1)} Cup chance then
          (#{rows.filter((r) => r["Stanley Cup"] > champ["Stanley Cup"]).length + 1} in the league).</>}
        </Text>
      ) : <Text size="sm" c="dimmed" mb={6}>This season isn't finished; results fill in once the Cup is awarded.</Text>}
      <Table.ScrollContainer minWidth={620}>
        <Table striped fz="sm" verticalSpacing={4} withTableBorder>
          <Table.Thead><Table.Tr>
            <Table.Th>Team</Table.Th><Table.Th ta="right">Record then</Table.Th><Table.Th>In a spot</Table.Th><Table.Th ta="right">Projected</Table.Th>
            <Th ta="right">Playoff chance</Th><Table.Th>Made it</Table.Th><Table.Th>Call</Table.Th><Table.Th ta="right">Final pts</Table.Th><Th ta="right">Cup chance</Th>
          </Table.Tr></Table.Thead>
          <Table.Tbody>
            {rows.map((r) => (
              <Table.Tr key={r.franchise}>
                <Table.Td>{r.Team}</Table.Td>
                <Table.Td ta="right" className="num">{r.GP} GP, {r.PTS} pts</Table.Td>
                <Table.Td>{r.in_spot == null ? "" : r.in_spot ? "Yes" : "No"}</Table.Td>
                <Table.Td ta="right" className="num">{Math.round(r["Proj PTS"])}</Table.Td>
                <Table.Td ta="right" className="num">{pc(r.Playoffs)}</Table.Td>
                <Table.Td>{r.made_playoffs == null ? "" : r.made_playoffs ? "Yes" : "No"}</Table.Td>
                <Table.Td className={r.made_playoffs == null ? "" : r.picked === r.made_playoffs ? "" : "bad"}>
                  {r.made_playoffs == null ? "" : r.picked === r.made_playoffs ? "Right" : "Wrong"}</Table.Td>
                <Table.Td ta="right" className="num">{r.final_pts ?? ""}</Table.Td>
                <Table.Td ta="right" className="num">{pc(r["Stanley Cup"], 1)}</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
    </div>
  );
}
