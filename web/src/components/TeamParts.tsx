import { Button, Select, Stack, Table, Text } from "@mantine/core";
import { useState, type MouseEvent } from "react";
import { Answer, KeyLine } from "./Answer";
import { TeamChip } from "./TeamStripe";
import { getLevel } from "../lib/confidence";
import { PARTS, call, inUnit, partsHeadline, rating, signed, type PartKey, type TeamPartsView, type Unit } from "../lib/teamParts";

type Sort = "total" | PartKey;

/**
 * What's behind the ratings: a line per part with a dot per team, blue or red only when clear of average. The best and worst
 * are named; tapping near a dot names that team on every line instead. The full table opens below.
 */
export function TeamParts({ teams, unit, seasonGames }: { teams: TeamPartsView[]; unit: Unit; seasonGames: number }) {
  const [picked, setPicked] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const show = (v: number) => signed(inUnit(v, unit, seasonGames));
  // one scale for every line, so a wide line means the part separates teams more; room at the ends for the names
  const span = Math.max(0.3, ...teams.flatMap((t) => PARTS.map((p) => Math.abs(t.parts[p.key].v)))) * 1.25;
  const at = (v: number) => 50 + (v / span) * 50;
  const pick = (key: PartKey) => (e: MouseEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect(), x = ((e.clientX - box.left) / box.width) * 100;
    const near = [...teams].sort((a, b) => Math.abs(at(a.parts[key].v) - x) - Math.abs(at(b.parts[key].v) - x))[0];
    const far = Math.abs(at(near.parts[key].v) - x) / 100 * box.width > 24;
    setPicked((was) => (far || was === near.code ? null : near.code));
  };
  const mine = teams.find((t) => t.code === picked);
  return (
    <Stack gap={6}>
      <Answer kicker="What's behind the ratings" title={partsHeadline(teams)}
        sub={`Each dot is a team. Blue or red means clear of average (${getLevel()}% range). Tap a dot to follow that team.`} />
      <div className="tp">
        <div className="tp-row tp-head" aria-hidden><span /><span className="tp-ends"><span>Worse</span><span>Average</span><span>Better</span></span></div>
        {PARTS.map((p) => {
          const o = [...teams].sort((a, b) => b.parts[p.key].v - a.parts[p.key].v);
          const named = mine ? [mine] : o.length > 1 ? [o[0], o[o.length - 1]] : o;
          return (
            <div key={p.key} className="tp-row">
              <span className="tp-name">{p.name}</span>
              <div className="tp-track" onClick={pick(p.key)} role="img"
                aria-label={`${p.name}: best ${o[0].name} ${show(o[0].parts[p.key].v)}, worst ${o[o.length - 1].name} ${show(o[o.length - 1].parts[p.key].v)}. Every team is in the table below.`}>
                <span className="tp-zero" /><span className="tp-line" />
                {[...o].sort((a, b) => Number(call(a.parts[p.key]) !== "even") - Number(call(b.parts[p.key]) !== "even")).map((t) => (
                  <span key={t.code} className={`tp-dot ${call(t.parts[p.key])}${mine ? (t === mine ? " mine" : " rest") : ""}`} style={{ left: `${at(t.parts[p.key].v)}%` }} />
                ))}
                {named.map((t) => (
                  <span key={t.code} className={`tp-label num ${call(t.parts[p.key])}`} style={{ left: `${Math.min(90, Math.max(10, at(t.parts[p.key].v)))}%` }}>
                    {t.code} {show(t.parts[p.key].v)}
                  </span>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      <Button variant="default" size="xs" style={{ alignSelf: "flex-start" }} aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? "Hide the parts table" : "Every team, part by part"}
      </Button>
      {open && <PartsTable teams={teams} unit={unit} seasonGames={seasonGames} />}
    </Stack>
  );
}

function PartsTable({ teams, unit, seasonGames }: { teams: TeamPartsView[]; unit: Unit; seasonGames: number }) {
  const [by, setBy] = useState<Sort>("total");
  const value = (t: TeamPartsView) => (by === "total" ? t.elo : t.parts[by].v);
  const rows = [...teams].sort((a, b) => value(b) - value(a));
  return (
    <>
      <Select label="Sort by" size="xs" w={180} allowDeselect={false} value={by} onChange={(v) => setBy(v as Sort)}
        data={[{ value: "total", label: "Total" }, ...PARTS.map((p) => ({ value: p.key, label: p.name }))]} />
      <div className="tp-table">
        <Table withTableBorder verticalSpacing={4} horizontalSpacing={4} fz="sm">
          <Table.Thead><Table.Tr>
            <Table.Th>Team</Table.Th><Table.Th ta="right">{unit === "elo" ? "ELO" : "Total"}</Table.Th>
            {PARTS.map((p) => <Table.Th key={p.key} ta="right"><abbr title={p.name}>{p.short}</abbr></Table.Th>)}
          </Table.Tr></Table.Thead>
          <Table.Tbody>
            {rows.map((t) => (
              <Table.Tr key={t.code}>
                <Table.Td><TeamChip code={t.code} home to /></Table.Td>
                <Table.Td ta="right" className="num"><b>{rating(t.elo, unit, seasonGames)}</b></Table.Td>
                {PARTS.map((p) => {
                  const c = call(t.parts[p.key]);
                  return <Table.Td key={p.key} ta="right"><span className={`num tp-cell ${c}`}>{signed(inUnit(t.parts[p.key].v, unit, seasonGames))}</span></Table.Td>;
                })}
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </div>
      <KeyLine items={[
        ["Blue, red", `clear of average: the ${getLevel()}% range misses it`],
        ["Else", "everything else: what ELO sees that the other four don't, such as the current lineup and opponents. Some of it is luck, and it has no range, so no colour"],
      ]} />
      <Text size="xs" c="dimmed" className="prose">
        The five add up to the total, give or take rounding. The first four blend this season with last season and pull luck toward average.
      </Text>
    </>
  );
}
