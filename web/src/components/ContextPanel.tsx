import { posLabel } from "../lib/position";
import { Accordion, Anchor, SegmentedControl, SimpleGrid, Stack, Table, Text } from "@mantine/core";
import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import { loadCsv, useLoad, type PlayerInfo } from "../data";
import { pct } from "../format";
import { contextPool, medianOf, PARTS, POOL_MIN, partsFor, rankIn, signed, xgPct, type ContextRow, type LinemateRow } from "../lib/context";
import { gamesWord, posGroup } from "../lib/skaters";
import { ordinal } from "../lib/skaters";
import { spreads } from "../lib/leagueShape";
import { Answer, Glyph, KeyLine } from "./Answer";
import { StatShape } from "./LeagueShape";

/** Loads the season's context and linemate files once (small: one row per skater-team). */
export function useContext(season: string) {
  return useLoad(`context-${season}`, async () => {
    const [ctx, lm, info] = await Promise.all([
      loadCsv<ContextRow>(`context_${season}.csv`), loadCsv<LinemateRow>(`linemates_${season}.csv`).catch(() => [] as LinemateRow[]),
      loadCsv<PlayerInfo>("player_info.csv"),
    ]);
    return { ctx, lm, names: new Map(info.map((p) => [p.player_id, p.name ?? String(p.player_id)])), pos: new Map(info.map((p) => [p.player_id, p.position ?? ""])) };
  });
}

/** One bar of the breakdown: signed, from a centre line, scaled to the biggest part shown. */
function PartBar({ label, v, max, cls = "even", help, typ }: { label: ReactNode; v: number; max: number; cls?: string; help: string; typ?: number | null }) {
  const half = Math.min(Math.abs(v) / max, 1) * 50;
  const tick = typ == null ? null : 50 + Math.max(-1, Math.min(1, typ / max)) * 50;
  return (
    <div className="ctx-row" title={help}>
      <Text fz={12} truncate component="div">{label}</Text>
      <div className="ctx-track" aria-hidden>
        <div className="ctx-mid" />
        <div className={`ctx-fill ${cls}`} style={v >= 0 ? { left: "50%", width: `${half}%` } : { left: `${50 - half}%`, width: `${half}%` }} />
        {tick != null && <div className="ctx-typ" style={{ left: `${tick}%` }} />}
      </div>
      <Text fz={12} className={`num ${cls === "even" ? "" : cls}`} ta="right">{signed(v)}</Text>
    </div>
  );
}

/** "100+ minutes (about 8 games for a regular)" when the typical 5v5 minutes per game is known. */
const poolMin = (evPerGame?: number) => `${POOL_MIN}+ 5v5 minutes${evPerGame ? ` (${gamesWord(POOL_MIN, evPerGame)} for a regular player)` : ""}`;

export function ContextPanel({ id, name, teams, season, guide = true, evPerGame, answer = false }: { id: number; name: string; teams: string; season: string; guide?: boolean; evPerGame?: number;
  /** open with an answer headline (the player page) instead of the plain sentence */ answer?: boolean }) {
  const d = useContext(season);
  const order = String(teams).split("/").filter(Boolean);
  const [pick, setPick] = useState<string | null>(null);
  if (d.error) return <Text size="sm" c="dimmed">The deployment breakdown isn't published yet; it arrives with the next nightly update.</Text>;
  if (!d.data) return null;
  const mine = d.data.ctx.filter((r) => r.player_id === id);
  if (!mine.length) return <Text size="sm" c="dimmed">No 5v5 shifts with a shift chart for {name} yet.</Text>;
  const tabs = [...(mine.some((r) => r.team === "ALL") ? ["ALL"] : []), ...order.filter((t) => mine.some((r) => r.team === t))];
  const team = pick && tabs.includes(pick) ? pick : tabs[0];
  const r = mine.find((x) => x.team === team) ?? mine[0];
  const parts = partsFor(r);
  const split = parts.some((p) => p.key === "teammates_f");
  const max0 = Math.max(0.2, Math.abs(r.raw_net60), ...parts.map((p) => Math.abs(r[p.key] as number)));

  // percentiles for the descriptions: same position group, one row per skater (his whole season), 100+ 5v5 minutes
  const group = posGroup(d.data.pos.get(id) || "C");
  const pool = contextPool(d.data.ctx, d.data.pos, id);
  const pr = (k: "qot" | "qot_f" | "qot_d" | "qoc" | "oz_pct") => rankIn(pool.map((x) => x[k] as number), r[k] as number);
  const typ = Object.fromEntries([...parts.map((p) => p.key), "raw_net60"].map((k) => [k, medianOf(pool, k as keyof ContextRow)])) as Record<string, number | null>;
  const max = Math.max(max0, ...Object.values(typ).map((v) => Math.abs(v ?? 0)));
  const groupWord = group === "D" ? "defencemen" : "forwards";
  const mine_lm = d.data.lm.filter((m) => m.player_id === id && (team === "ALL" ? true : m.team === team)).sort((a, b) => b.toi_with - a.toi_with);
  // a forward's table shows his line (the two forwards he's with most) and his defence pair; a defenceman's his partner and the forwards in front of him
  const grouped = split && mine_lm.some((m) => m.mate_pos != null);
  const wide = team === "ALL" ? 1 : 0;
  const nF = (group === "F" ? 2 : 3) + wide, nD = group === "F" ? 2 : 1 + wide;
  const sections: { title: string; rows: LinemateRow[] }[] = grouped
    ? [{ title: "Forward linemates", rows: mine_lm.filter((m) => m.mate_pos === "F").slice(0, nF) },
       { title: group === "D" ? "Defence partner" : "Defence pair", rows: mine_lm.filter((m) => m.mate_pos === "D").slice(0, nD) }].filter((x) => x.rows.length)
    : [{ title: "", rows: mine_lm.slice(0, team === "ALL" ? 4 : 3) }];
  const mates = sections.flatMap((x) => x.rows);
  const posOf = (mateId: number) => posLabel(d.data!.pos.get(mateId));
  const cols = team === "ALL" ? 5 : 4;

  if (answer) {
    // the player page: four parts instead of seven, the percentiles as notes, linemates as short rows
    const sit = r.opponents + r.zone + r.score_home;
    const sum = (ks: (keyof ContextRow)[]) => ks.reduce((t, k) => (t == null || typ[k as string] == null ? null : t + typ[k as string]!), 0 as number | null);
    const typAll: Record<string, number | null> = { own: medianOf(pool, "own"), teammates: medianOf(pool, "teammates"), sit: sum(["opponents", "zone", "score_home"]), luck: medianOf(pool, "luck"), raw: typ.raw_net60 };
    const big = [["own", r.own], ["mates", r.teammates], ["sit", sit], ["luck", r.luck]].sort((a, b) => Math.abs(b[1] as number) - Math.abs(a[1] as number))[0];
    const phrase = big[0] === "own" ? (r.own >= 0 ? "Mostly his own play" : "His own play holds it down")
      : big[0] === "mates" ? (r.teammates >= 0 ? "Good linemates do much of the lifting" : "His linemates hold him back")
      : big[0] === "sit" ? (sit >= 0 ? "Easy minutes do much of the lifting" : "Hard minutes hold it down")
      : "Mostly unexplained so far, likely luck";
    const note = (t: string) => <span className="pr-note" style={{ display: "block" }}>{t}</span>;
    // who he shares the ice with, each against his position group; the three Impact averages share one scale
    type Around = "qot" | "qot_f" | "qot_d" | "qoc" | "oz_pct";
    const quality: [Around, string][] = [...(split && r.qot_f != null && r.qot_d != null
      ? [["qot_f", "Forwards"], ["qot_d", group === "D" ? "Partner" : "Defence"]] as [Around, string][] : [["qot", "Linemates"]] as [Around, string][]), ["qoc", "Opponents"]];
    const spreadOf = (ks: Around[]) => spreads(ks.map((k) => ({ key: k, vals: pool.map((x) => x[k]), v: r[k] })));
    const drawn = new Map([...spreadOf(quality.map(([k]) => k)), ...spreadOf(["oz_pct"])]);
    const around = [...quality, ["oz_pct", "O-zone starts"] as [Around, string]].filter(([k]) => r[k] != null && drawn.has(k));
    const rowsC: [ReactNode, number, number | null, string][] = [
      [<>His own play{note("5v5 Impact")}</>, r.own, typAll.own, PARTS[0].def],
      [<>Linemates{note("skaters on the ice with him")}</>, r.teammates, typAll.teammates, "The ratings of the skaters on the ice with him."],
      [<>Opponents and starts{note("zone, score and home ice too")}</>, sit, typAll.sit, "Opponents faced, zone starts, score and home ice."],
      [<>Not explained{note("mostly luck")}</>, r.luck, typAll.luck, PARTS[PARTS.length - 1].def],
    ];
    const maxC = Math.max(0.2, Math.abs(r.raw_net60), ...rowsC.flatMap(([, v, t]) => [Math.abs(v), Math.abs(t ?? 0)]), Math.abs(typAll.raw ?? 0));
    return (
      <Stack gap={8}>
        {tabs.length > 1 && <SegmentedControl size="xs" value={team} onChange={setPick} style={{ alignSelf: "flex-start" }}
          data={tabs.map((t) => ({ value: t, label: t === "ALL" ? "Whole season" : `With ${t}` }))} />}
        <Answer small title={phrase}
          sub={`Net ${signed(r.raw_net60)} xG per 60 with him on at 5v5 (${r.xgf60.toFixed(2)} for, ${r.xga60.toFixed(2)} against) over ${Math.round(r.toi_5v5)} minutes.`} />
        <div className="panel ctx-compact" style={{ padding: "8px 10px" }}>
          {rowsC.map(([label, v, t, help], i) => <PartBar key={i} label={label} v={v} max={maxC} help={help} typ={t} />)}
          <div className="ctx-sum"><PartBar label="Net per 60" v={r.raw_net60} max={maxC} help="xGF/60 − xGA/60 with him on the ice: the sum of the parts above." typ={typAll.raw} /></div>
        </div>
        {around.length > 0 && (
          <div className="panel" style={{ padding: "8px 10px" }}>
            <Text fz={13} fw={600} ff="heading" mb={6}>Who he plays with and against</Text>
            <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="md" verticalSpacing={10}>
              {around.map(([k, label]) => {
                const p = pr(k), value = k === "oz_pct" ? pct(r.oz_pct, 0) : signed(r[k]);
                return (
                  <div key={k} className="pbar" role="img" aria-label={`${label}: ${value}${p != null ? `, ${ordinal(p)} percentile of ${groupWord}` : ""}`}>
                    <div className="pbar-head"><Text fz={12} fw={500} lh={1.2} truncate>{label}</Text><Text fz={12} fw={600} lh={1.2} className="num">{p == null ? "–" : ordinal(p)}</Text></div>
                    <StatShape s={drawn.get(k)!} v={r[k] as number} margin={null} avg={k === "oz_pct" ? 0.5 : 0} cls="even" />
                    <Text fz={11} c="dimmed" lh={1.2} className="num">{value}{k === "oz_pct" ? " of starts" : " Impact"}</Text>
                  </div>
                );
              })}
            </SimpleGrid>
            <KeyLine items={[[<span className="ls-key"><i className="all" /></span>, `${pool.length} ${groupWord} (${POOL_MIN}+ 5v5 min); darker = the middle half`], [<span className="ls-key"><i className="avg" /></span>, "an average skater, or half the starts"], ["Opponents", "barely differ between players, so that rank says little"]]} />
          </div>
        )}
        {mates.length > 0 && (
          <div className="panel rows">
            <div className="player-axis"><b>Most common linemates</b> · minutes together · team's xG share together</div>
            {sections.flatMap((sec) => [
              ...(sec.title ? [<div key={`h-${sec.title}`} className="rows-group"><b>{sec.title}</b></div>] : []),
              ...sec.rows.map((m) => (
                <Link key={`${m.team}-${m.mate_id}`} to={`/player/${m.mate_id}`} className="row-link lm-row">
                  <span className="pr-name"><b>{d.data!.names.get(m.mate_id) ?? m.mate_id}</b>{posOf(m.mate_id) && <span className="pr-note">{posOf(m.mate_id)}{team === "ALL" ? ` · ${m.team}` : ""}</span>}</span>
                  <span className="num lm-min">{Math.round(m.toi_with)} min</span>
                  <b className="tr-share num even">{pct(xgPct(m.xgf_with, m.xga_with))}</b>
                </Link>
              )),
            ])}
          </div>
        )}
        <KeyLine items={[[<Glyph kind="tick" />, `a typical ${group === "D" ? "defenceman" : "forward"}`], ["Bars", "xG per 60 each part adds"]]} />
      </Stack>
    );
  }

  return (
    <Stack gap={8}>
      {tabs.length > 1 && <SegmentedControl size="xs" value={team} onChange={setPick} style={{ alignSelf: "flex-start" }}
        data={tabs.map((t) => ({ value: t, label: t === "ALL" ? "Whole season" : `With ${t}` }))} />}
      <Text size="sm">
        Raw 5v5 with him on the ice: <span className="num">{r.xgf60.toFixed(2)}</span> xG for and{" "}
        <span className="num">{r.xga60.toFixed(2)}</span> against per 60, a net of <b className="num">{signed(r.raw_net60)}</b> over{" "}
        <span className="num">{Math.round(r.toi_5v5)}</span> minutes{r.gp ? <> in <span className="num">{r.gp}</span> {r.gp === 1 ? "game" : "games"}</> : null}. Where that comes from:
      </Text>
      <div className="panel" style={{ padding: "8px 10px" }}>
        {parts.map((p) => (
          <PartBar key={p.key} label={p.label} v={r[p.key] as number} max={max} help={p.def} cls="even" typ={typ[p.key as string]} />
        ))}
        <div className="ctx-sum"><PartBar label="Raw on-ice net" v={r.raw_net60} max={max} help="xGF/60 − xGA/60 with him on the ice: the sum of the parts above." typ={typ.raw_net60} /></div>
      </div>
      <Text size="sm">
        {split && r.qot_f != null && r.qot_d != null ? (
          <>
            Forward linemates' average Impact <b className="num">{signed(r.qot_f)}</b>{pr("qot_f") != null && <> ({ordinal(pr("qot_f")!)} percentile of {groupWord})</>};
            {" "}{group === "D" ? "defence partner's" : "defence pair's"} <b className="num">{signed(r.qot_d)}</b>{pr("qot_d") != null && <> ({ordinal(pr("qot_d")!)})</>};
          </>
        ) : <>Linemates' average Impact <b className="num">{signed(r.qot)}</b>{pr("qot") != null && <> ({ordinal(pr("qot")!)} percentile of {groupWord})</>};</>}
        {" "}opponents' <b className="num">{signed(r.qoc)}</b>{pr("qoc") != null && <> ({ordinal(pr("qoc")!)})</>};
        {" "}{r.oz_pct == null ? "no zone starts" : <><b className="num">{pct(r.oz_pct, 0)}</b> of his zone starts in the offensive zone{pr("oz_pct") != null && <> ({ordinal(pr("oz_pct")!)})</>}</>}.
      </Text>
      {mates.length > 0 && (
        <Table.ScrollContainer minWidth={420}>
          <Table fz="sm" verticalSpacing={4} withTableBorder striped>
            <Table.Thead><Table.Tr>
              <Table.Th>Most common linemates</Table.Th>{team === "ALL" && <Table.Th>Team</Table.Th>}<Table.Th ta="right">Minutes together</Table.Th>
              <Table.Th ta="right">xG% together</Table.Th><Table.Th ta="right">His xG% without</Table.Th>
            </Table.Tr></Table.Thead>
            <Table.Tbody>
              {sections.flatMap((sec) => [
                ...(sec.title ? [<Table.Tr key={`h-${sec.title}`} className="ctx-sec"><Table.Td colSpan={cols} fz={12} fw={600} c="dimmed">{sec.title}</Table.Td></Table.Tr>] : []),
                ...sec.rows.map((m) => (
                  <Table.Tr key={`${m.team}-${m.mate_id}`}>
                    <Table.Td>
                      <Anchor component={Link} to={`/player/${m.mate_id}`} size="sm">{d.data!.names.get(m.mate_id) ?? m.mate_id}</Anchor>
                      {posOf(m.mate_id) && <Text span size="xs" c="dimmed"> {posOf(m.mate_id)}</Text>}
                    </Table.Td>
                    {team === "ALL" && <Table.Td>{m.team}</Table.Td>}
                    <Table.Td ta="right" className="num">{Math.round(m.toi_with)}</Table.Td>
                    <Table.Td ta="right" className="num">{pct(xgPct(m.xgf_with, m.xga_with))}</Table.Td>
                    <Table.Td ta="right" className="num">{m.toi_without >= 30 ? pct(xgPct(m.xgf_without, m.xga_without)) : "–"}</Table.Td>
                  </Table.Tr>
                )),
              ])}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      )}
      {guide && <ContextGuide group={groupWord} evPerGame={evPerGame} />}
    </Stack>
  );
}

/** How to read the breakdown and what each part means, in one expander. Compare shows one under both players. */
export function ContextGuide({ group = "players in his position group", evPerGame }: { group?: string; evPerGame?: number }) {
  const terms = [
    { term: "The bars", def: "How much each part added to his 5v5 net expected goals per 60 minutes (right of the centre line) or took away (left of it). The parts add up to the raw on-ice net." },
    { term: "The tick", def: `A typical value for ${group} with ${poolMin(evPerGame)}. Right of the tick is a better situation than a typical player's, left is worse. Ticks for linemates sit right of centre and for opponents left of it, because the players who get the most ice time are better than average.` },
    { term: "His own play", def: "His 5v5 Impact (offence + defence): the part of the result the model credits to him after everything below. Right of the tick: he's better than a typical player." },
    { term: "Forward linemates", def: "The ratings of the other forwards on the ice with him, added up over his shifts. Right of the tick: better forwards around him than a typical player gets. For a defenceman these are the forwards in front of him." },
    { term: "Defence pair", def: "The ratings of the defencemen on the ice with him, added up over his shifts (a forward's two defencemen, a defenceman's partner). Right of the tick: better defencemen than typical." },
    { term: "Opponents faced", def: "The ratings of the five skaters he faced. Left of the tick: tougher opponents than a typical player faces." },
    { term: "Zone starts", def: "Shifts that started with an offensive-zone faceoff add expected goals for; defensive-zone starts add against. Right of the tick: more offensive-zone starts than typical." },
    { term: "Score and home ice", def: "Teams that trail push and generate more; home teams do slightly better. Right of the tick: friendlier game situations than typical." },
    { term: "Not explained", def: "What's left over: swings in the chances created while he was out there and anything the model doesn't measure, often luck. These are expected goals, so goaltending isn't part of it. Over a few hundred minutes this can be the biggest part." },
    { term: "Linemates' / opponents' Impact", def: `Average 5v5 Impact of the forwards and of the defencemen he played with (shown separately) and of the skaters he played against, weighted by time together. Percentiles compare him with skaters of his position group who have ${poolMin(evPerGame)}.` },
    { term: "Offensive-zone starts", def: "Of his shifts that began with a faceoff in either end, the share in the offensive zone. Coaches give attacking players more of them." },
    { term: "Linemates table", def: "Forward linemates (a forward's two most common, a defenceman's three) and the defence pair (a forward's two, a defenceman's partner), each with position, minutes together, his team's expected-goal share with both on the ice, and his share without that linemate (shown once he has 30+ minutes apart). A few dozen minutes is a small sample." },
  ];
  return (
    <Accordion variant="contained" radius="sm">
      <Accordion.Item value="guide">
        <Accordion.Control><Text size="sm" fw={500}>How to read these bars, and what the parts mean</Text></Accordion.Control>
        <Accordion.Panel>
          <dl className="guide">
            {terms.map((t) => <div key={t.term}><dt>{t.term}</dt><dd>{t.def}</dd></div>)}
          </dl>
        </Accordion.Panel>
      </Accordion.Item>
    </Accordion>
  );
}
