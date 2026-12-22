import { Anchor, Group, Select, SimpleGrid, Stack, Table, Text, Title } from "@mantine/core";
import { useElementSize } from "@mantine/hooks";
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { loadCsv, seasonLabel, useLoad } from "../data";
import { niceDate } from "../format";
import { LoadError, Loading } from "../components/States";
import { Answer } from "../components/Answer";
import { getLevel, z } from "../lib/confidence";
import { Th } from "../components/HeadTip";
import { pregame } from "../lib/overview";

interface Acc { season: number; Season: string; games: number; logloss: number; brier: number; pick_pct: number; home_win_pred: number; home_win_actual: number; pre_logloss?: number | null; pre_pick_pct?: number | null }
interface Cal { bin: string; n: number; predicted: number; actual: number }
interface Cp {
  season: number; checkpoint: string; as_of: string; franchise: number; Team: string; Abbrev: string; Conference: string;
  GP: number; PTS: number; in_spot: number | null; "Proj PTS": number; Playoffs: number; "Stanley Cup": number;
  picked: number; made_playoffs: number | null; won_cup: number | null; final_pts: number | null;
}
const CHECKPOINTS = ["Opening night", "Thanksgiving", "Christmas", "All-Star break", "Trade deadline"];
const SHORT: Record<string, string> = { "Opening night": "Opening", Thanksgiving: "Thanks.", Christmas: "Xmas", "All-Star break": "All-Star", "Trade deadline": "Deadline" };
const pc = (v: number, d = 0) => `${(v * 100).toFixed(d)}%`;

export default function Accuracy() {
  const data = useLoad("accuracy", async () => {
    const [acc, cal, cp, rec] = await Promise.all([
      loadCsv<Acc>("elo_accuracy.csv"), loadCsv<Cal>("elo_calibration.csv"), loadCsv<Cp>("elo_checkpoints.csv").catch(() => [] as Cp[]),
      loadCsv<Rec>("elo_pregame_record.csv").catch(() => [] as Rec[]),
    ]);
    return { acc, cal, cp, rec };
  });
  if (data.error) return <LoadError message={data.error} />;
  if (!data.data) return <Loading />;
  const { acc, cal, cp, rec } = data.data;
  const done = acc.slice(0, -1);   // the last row is the season in progress
  const cur = acc[acc.length - 1];
  const g = done.reduce((s, r) => s + r.games, 0);
  const w = (k: "pick" | "logloss") => done.reduce((s, r) => s + pregame(r)[k] * r.games, 0) / g;
  const now = pregame(cur), swing = z() * Math.sqrt((now.pick * (1 - now.pick)) / cur.games);

  return (
    <Stack gap="lg">
      <div className="prose">
        <Title order={1}>How accurate is the model?</Title>
        <Text c="dimmed" size="sm">Every game since 2005-06, replayed in order with ratings built only from earlier games. Since 2025-26 the chances also use each team's previous lineup. The model's settings were chosen on seasons from 2010-11 on, so scores for those years flatter it a little.</Text>
      </div>
      <Answer kicker={`${done.length} seasons · ${g.toLocaleString()} games`}
        title={`The favourite wins ${pc(w("pick"), 1)} of games; ${pc(now.pick, 1)} this season.`}
        sub={`${cur.games} games so far this season, so luck alone could move that ±${(swing * 100).toFixed(1)} points. Hockey is close to a coin flip game by game: even a perfect model rarely gets much past 60%. Log loss ${w("logloss").toFixed(3)}, this season ${now.logloss.toFixed(3)} (a coin flip scores 0.693; lower is better).`} />

      <PregameRecord rec={rec} />

      <LineupCompare acc={acc} />

      <div>
        <Answer small kicker="Favourite won, by season"
          title={`Every season between ${pc(Math.min(...done.map((r) => pregame(r).pick)), 0)} and ${pc(Math.max(...done.map((r) => pregame(r).pick)), 0)}.`} />
        <SeasonBars acc={acc} />
        <Text size="xs" c="dimmed" mt={4}>Bar: favourites' share of wins. Line: 50%, a coin flip. Last bar: this season so far.</Text>
      </div>

      <div>
        <Calibration cal={cal} />
      </div>

      {cp.length > 0 && <Checkpoints cp={cp} />}
    </Stack>
  );
}

interface Rec { game_id: number; date: string; captured: string; home_chance: number; home_won: number }
const MIN_RECORD = 50;   // fewer saved games than this say nothing yet
/** The chances saved before each game, scored as they were: the one test here nothing learned later can touch. */
function PregameRecord({ rec }: { rec: Rec[] }) {
  const n = rec.length;
  if (n < MIN_RECORD) return null;
  const won = rec.filter((r) => (r.home_chance > 0.5) === (r.home_won === 1)).length / n;
  const ll = rec.map((r) => -Math.log(r.home_won ? r.home_chance : 1 - r.home_chance));
  const mean = ll.reduce((a, b) => a + b, 0) / n;
  const m = z() * Math.sqrt(ll.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1) / n), gap = Math.LN2 - mean;
  const verdict = gap > m ? "Better than a coin flip by more than luck gives" : gap < -m ? "Worse than a coin flip" : "Not clearly better than a coin flip yet";
  return (
    <Answer small kicker={`Saved before the game · since ${niceDate(rec[0].date)}`}
      title={`The favourite won ${pc(won, 1)} of ${n.toLocaleString()} games.`}
      sub={`Each chance was saved on game day or earlier and never changed. Luck alone could move that ±${(z() * Math.sqrt((won * (1 - won)) / n) * 100).toFixed(1)} points. Log loss ${mean.toFixed(3)}. ${verdict} (${getLevel()}% range).`} />
  );
}

/** Lineup seasons scored two ways: with each team's previous lineup, and with the one that played. */
function LineupCompare({ acc }: { acc: Acc[] }) {
  const rows = acc.filter((r) => typeof r.pre_pick_pct === "number" && typeof r.pre_logloss === "number");
  if (!rows.length) return null;
  const current = acc[acc.length - 1].season;
  const body = (pre: (r: Acc) => string, real: (r: Acc) => string) => rows.map((r) => (
    <Table.Tr key={r.season}>
      <Table.Td>{r.Season}{r.season === current ? " so far" : ""}</Table.Td>
      <Table.Td ta="right" className="num">{pre(r)}</Table.Td>
      <Table.Td ta="right" className="num">{real(r)}</Table.Td>
    </Table.Tr>
  ));
  const head = (label: string) => (
    <Table.Tr>
      <Table.Th>{label}</Table.Th><Table.Th ta="right">Previous lineup</Table.Th><Table.Th ta="right">Real lineup</Table.Th>
    </Table.Tr>
  );
  return (
    <div>
      {(() => {
        const last = rows[rows.length - 1], d = (last.pick_pct - last.pre_pick_pct!) * 100;
        return <Answer small kicker="Previous lineup or real lineup?"
          title={Math.abs(d) < 0.25 ? "Knowing the real lineup changes little." : `Knowing the real lineup: favourites won ${Math.abs(d).toFixed(1)} percentage points ${d > 0 ? "more" : "less"} often this season.`} />;
      })()}
      <Table fz="sm" verticalSpacing={4} withTableBorder>
        <Table.Thead>{head("Favourite won")}</Table.Thead>
        <Table.Tbody>{body((r) => pc(r.pre_pick_pct!, 1), (r) => pc(r.pick_pct, 1))}</Table.Tbody>
        <Table.Thead>{head("Log loss (lower is better)")}</Table.Thead>
        <Table.Tbody>{body((r) => r.pre_logloss!.toFixed(3), (r) => r.logloss.toFixed(3))}</Table.Tbody>
      </Table>
      <Text size="xs" c="dimmed" mt={4} className="prose">
        Previous: last game's skaters and goalie, no news. Real: who dressed. Same ratings; playoffs included. Replayed afterwards, unlike the saved chances above.
      </Text>
    </div>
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
          const x = padL + i * bw + 1, wd = Math.max(Math.min(bw - 2, 24), 2), y = Y(pregame(r).pick), base = Y(0.5);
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
          <Text fz={11} className="num">Favourite won {pc(pregame(h).pick, 1)}</Text>
          <Text fz={11} c="dimmed" className="num">{h.games} games · log loss {h.logloss.toFixed(3)}</Text>
        </div>
      )}
    </div>
  );
}

function Calibration({ cal }: { cal: Cal[] }) {
  const zz = z(), level = getLevel();
  const okN = cal.filter((r) => { const se = Math.sqrt((r.actual * (1 - r.actual)) / r.n); return r.predicted >= r.actual - zz * se && r.predicted <= r.actual + zz * se; }).length;
  return (
    <>
      <Answer small kicker="Do the chances mean what they say?"
        title={okN === cal.length ? `Yes: all ${cal.length} groups match.` : `${okN} of ${cal.length} groups match.`}
        sub="62% favourites should win about 62% of the time." />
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
        Range: how far the actual share could wander by luck. Matches: the prediction is inside it.
      </Text>
    </>
  );
}

/** Playoff teams called right (of 16) at each checkpoint: the simulation and the standings, averages and every season. */
function CalledChart({ cp, seasons }: { cp: Cp[]; seasons: number[] }) {
  const { ref, width } = useElementSize();
  const [hover, setHover] = useState<number | null>(null);
  const cols = CHECKPOINTS.map((c) => {
    const per = seasons.map((s) => ({ s, g: cp.filter((r) => r.season === s && r.checkpoint === c && r.made_playoffs != null) })).filter((x) => x.g.length);
    const sim = per.map(({ s, g }) => ({ s, v: g.filter((r) => r.made_playoffs === 1 && r.picked === 1).length }));
    const st = per.filter(({ g }) => g.every((r) => r.in_spot != null))
      .map(({ s, g }) => ({ s, v: g.filter((r) => r.made_playoffs === 1 && r.in_spot === 1).length }));
    const avg = (a: { v: number }[]) => (a.length ? a.reduce((t, x) => t + x.v, 0) / a.length : null);
    return { c, sim, st, simAvg: avg(sim), stAvg: avg(st) };
  });
  const W = Math.max(width, 300), H = 230, padL = 34, padR = 96, padT = 10, padB = 30;
  const lo = 8, hi = 16;
  const cw = (W - padL - padR) / cols.length;
  const X = (i: number) => padL + (i + 0.5) * cw;
  const Y = (v: number) => padT + (1 - (v - lo) / (hi - lo)) * (H - padT - padB);
  const line = (k: "simAvg" | "stAvg") => cols.map((c, i) => ({ i, v: c[k] })).filter((p) => p.v != null)
    .map((p, j) => `${j ? "L" : "M"}${X(p.i).toFixed(1)},${Y(p.v!).toFixed(1)}`).join("");
  const lastSim = cols[cols.length - 1].simAvg, lastSt = cols[cols.length - 1].stAvg;
  const h = hover != null ? cols[hover] : null;
  const jitter = (s: number) => ((s % 97) / 97 - 0.5) * Math.min(cw * 0.35, 26);
  return (
    <div ref={ref} className="panel" style={{ padding: 8, position: "relative" }}>
      <Group gap="md" px={4} mb={2}>
        <Group gap={6}><span className="legend-swatch" style={{ background: "var(--series-1)" }} /><Text size="xs">Simulation</Text></Group>
        <Group gap={6}><span className="legend-swatch" style={{ background: "var(--series-2)" }} /><Text size="xs">Standings that day</Text></Group>
        <Text size="xs" c="dimmed">Lines: averages · dots: each season</Text>
      </Group>
      <svg width="100%" viewBox={`0 0 ${W} ${H}`} role="img" style={{ display: "block" }} onPointerLeave={() => setHover(null)}
        aria-label={`Playoff teams called right of 16 at each checkpoint. Simulation averages ${cols.map((c) => c.simAvg?.toFixed(1) ?? "–").join(", ")}; standings ${cols.map((c) => c.stAvg?.toFixed(1) ?? "–").join(", ")}.`}>
        {[8, 10, 12, 14, 16].map((v) => (
          <g key={v}>
            <line x1={padL} x2={W - padR} y1={Y(v)} y2={Y(v)} stroke="var(--mantine-color-default-border)" strokeWidth={1} />
            <text x={padL - 6} y={Y(v) + 4} textAnchor="end" fontSize={11} fill="var(--mantine-color-dimmed)">{v}</text>
          </g>
        ))}
        {cols.map((c, i) => (
          <g key={c.c} onPointerEnter={() => setHover(i)}>
            <rect x={padL + i * cw} y={padT} width={cw} height={H - padT - padB} fill={hover === i ? "var(--mantine-color-default-hover)" : "transparent"} />
            {c.sim.map((d) => <circle key={`s${d.s}`} cx={X(i) - 6 + jitter(d.s)} cy={Y(d.v)} r={2.5} fill="var(--series-1)" opacity={0.35} />)}
            {c.st.map((d) => <circle key={`t${d.s}`} cx={X(i) + 6 + jitter(d.s)} cy={Y(d.v)} r={2.5} fill="var(--series-2)" opacity={0.35} />)}
            <text x={X(i)} y={H - 10} textAnchor="middle" fontSize={11} fill="var(--mantine-color-dimmed)">{cw < 90 ? SHORT[c.c] ?? c.c : c.c}</text>
          </g>
        ))}
        <path d={line("stAvg")} fill="none" stroke="var(--series-2)" strokeWidth={2} pointerEvents="none" />
        <path d={line("simAvg")} fill="none" stroke="var(--series-1)" strokeWidth={2} pointerEvents="none" />
        {cols.map((c, i) => (
          <g key={`m${c.c}`} pointerEvents="none">
            {c.stAvg != null && <circle cx={X(i)} cy={Y(c.stAvg)} r={4.5} fill="var(--series-2)" stroke="var(--mantine-color-body)" strokeWidth={2} />}
            {c.simAvg != null && <circle cx={X(i)} cy={Y(c.simAvg)} r={4.5} fill="var(--series-1)" stroke="var(--mantine-color-body)" strokeWidth={2} />}
          </g>
        ))}
        {lastSim != null && <text x={W - padR + 8} y={Y(lastSim) + (lastSt != null && Math.abs(Y(lastSim) - Y(lastSt)) < 14 ? -6 : 4)} fontSize={11} fill="var(--mantine-color-text)">Simulation {lastSim.toFixed(1)}</text>}
        {lastSt != null && <text x={W - padR + 8} y={Y(lastSt) + (lastSim != null && Math.abs(Y(lastSim) - Y(lastSt)) < 14 ? 10 : 4)} fontSize={11} fill="var(--mantine-color-text)">Standings {lastSt.toFixed(1)}</text>}
      </svg>
      {h && (
        <div className="chart-tip" style={{ left: `clamp(8px, ${(X(hover!) / W) * 100}% - 75px, calc(100% - 158px))` }}>
          <Text fz={12} fw={600}>{h.c}</Text>
          <Text fz={11} className="num">Simulation {h.simAvg?.toFixed(1) ?? "–"} of 16{h.sim.length ? ` (${Math.min(...h.sim.map((d) => d.v))}–${Math.max(...h.sim.map((d) => d.v))})` : ""}</Text>
          <Text fz={11} className="num">Standings {h.stAvg != null ? `${h.stAvg.toFixed(1)} of 16 (${Math.min(...h.st.map((d) => d.v))}–${Math.max(...h.st.map((d) => d.v))})` : "– (no games yet)"}</Text>
          <Text fz={11} c="dimmed">{h.sim.length} seasons</Text>
        </div>
      )}
    </div>
  );
}

const BINS: [number, number][] = [[0, 0.1], [0.1, 0.3], [0.3, 0.5], [0.5, 0.7], [0.7, 0.9], [0.9, 1.0001]];

/** Were the playoff chances honest? Teams grouped by their chance at each checkpoint, with how often they made it. */
function PlayoffCalibration({ cp }: { cp: Cp[] }) {
  const { ref, width } = useElementSize();
  const [hover, setHover] = useState<number | null>(null);
  const rows = cp.filter((r) => r.made_playoffs != null);
  const zz = z();
  const bins = BINS.map(([a, b]) => {
    const g = rows.filter((r) => r.Playoffs >= a && r.Playoffs < b);
    const n = g.length, pred = n ? g.reduce((t, r) => t + r.Playoffs, 0) / n : 0, act = n ? g.filter((r) => r.made_playoffs === 1).length / n : 0;
    const se = n ? Math.sqrt((pred * (1 - pred)) / n) : 0;    // how far the share could wander by luck if the chances are right
    return { a, b, n, pred, act, lo: Math.max(0, pred - zz * se), hi: Math.min(1, pred + zz * se) };
  }).filter((x) => x.n > 0);
  const S = Math.min(Math.max(width, 260), 420), pad = 34;
  const P = (v: number) => pad + v * (S - pad - 10);
  const Q = (v: number) => S - pad - v * (S - pad - 10);
  const h = hover != null ? bins[hover] : null;
  return (
    <div ref={ref} className="panel" style={{ padding: 8, position: "relative" }}>
      <svg width="100%" viewBox={`0 0 ${S} ${S}`} role="img" style={{ display: "block", maxWidth: 420 }} onPointerLeave={() => setHover(null)}
        aria-label={`Playoff chances against how often teams made it: ${bins.map((x) => `${pc(x.pred)} predicted, ${pc(x.act)} made it`).join("; ")}`}>
        {[0, 0.25, 0.5, 0.75, 1].map((v) => (
          <g key={v}>
            <line x1={P(0)} x2={P(1)} y1={Q(v)} y2={Q(v)} stroke="var(--mantine-color-default-border)" strokeWidth={1} />
            <text x={P(0) - 6} y={Q(v) + 4} textAnchor="end" fontSize={11} fill="var(--mantine-color-dimmed)">{pc(v)}</text>
            <text x={P(v)} y={S - 12} textAnchor="middle" fontSize={11} fill="var(--mantine-color-dimmed)">{pc(v)}</text>
          </g>
        ))}
        <line x1={P(0)} y1={Q(0)} x2={P(1)} y2={Q(1)} stroke="var(--mantine-color-dimmed)" strokeWidth={1} strokeDasharray="4 4" />
        {bins.map((x, i) => (
          <g key={x.a} onPointerEnter={() => setHover(i)}>
            <rect x={P(x.pred) - 14} y={Q(1)} width={28} height={Q(0) - Q(1)} fill="transparent" />
            <line x1={P(x.pred)} x2={P(x.pred)} y1={Q(x.lo)} y2={Q(x.hi)} stroke="var(--mantine-color-text)" strokeWidth={6} strokeLinecap="round" opacity={0.15} />
            <circle cx={P(x.pred)} cy={Q(x.act)} r={hover === i ? 6 : 5} fill="var(--mantine-color-text)" stroke="var(--mantine-color-body)" strokeWidth={2} />
          </g>
        ))}
      </svg>
      {h && (
        <div className="chart-tip" style={{ left: `clamp(8px, ${(P(h.pred) / S) * 100}% - 75px, calc(100% - 158px))` }}>
          <Text fz={12} fw={600}>Chance {pc(h.a)}–{pc(Math.min(h.b, 1))}</Text>
          <Text fz={11} className="num">Predicted {pc(h.pred, 1)} · made it {pc(h.act, 1)}</Text>
          <Text fz={11} c="dimmed" className="num">{h.n} team-checkpoints · luck range {pc(h.lo)}–{pc(h.hi)}</Text>
        </div>
      )}
      <Text size="xs" c="dimmed" mt={4} px={4}>
        Across: the playoff chance the simulation gave a team. Up: how often teams with that chance made it. Dots on the dashed
        line mean the chances meant what they said; the grey bar is how far they could land from it by luck ({getLevel()}% range).
      </Text>
    </div>
  );
}

function Checkpoints({ cp }: { cp: Cp[] }) {
  const navigate = useNavigate();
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
      {(() => {
        const x = summary.find((q) => q.c === "Christmas");
        return <Answer small kicker="Past playoff predictions"
          title={x?.sim != null ? `By Christmas the simulation calls ${x.sim.toFixed(1)} of 16 playoff teams; the standings ${x.stand?.toFixed(1) ?? "–"}.` : "Playoff calls, re-run on past seasons"}
          sub={<>Seasons since 2013-14 (not 2019-21) re-simulated at five dates from games played by then, as the <Anchor component={Link} to="/outlook" size="sm">season outlook</Anchor> would have. Simulation: the 8 best chances per conference. Standings: teams in a spot that day, by points percentage.</>} />;
      })()}
      <Group gap="xs" mb="sm" align="center">
        <Text size="sm">One team, every season:</Text>
        <Select size="xs" w={220} searchable placeholder="Pick a team" aria-label="Team" value={null}
          data={[...new Map(cp.filter((r) => r.season === Math.max(...cp.map((x) => x.season))).map((r) => [r.Abbrev, r.Team])).entries()]
            .sort((a, b) => a[1].localeCompare(b[1])).map(([value, label]) => ({ value, label }))}
          onChange={(v) => v && navigate(`/teams/${v}#predictions`)} />
      </Group>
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

      <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md" mt="md">
        <div>
          <Title order={3} mb={4}>Called right, through the season</Title>
          <CalledChart cp={cp} seasons={seasons} />
        </div>
        <div>
          <Title order={3} mb={4}>Were the playoff chances honest?</Title>
          <PlayoffCalibration cp={cp} />
        </div>
      </SimpleGrid>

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
            <Table.Th>Team</Table.Th><Table.Th ta="right">Record then</Table.Th><Th>In a spot</Th><Table.Th ta="right">Projected</Table.Th>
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
