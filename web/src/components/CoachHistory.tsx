import { Anchor, Button, Group, Table, Text, UnstyledButton } from "@mantine/core";
import { useState } from "react";
import { Link } from "react-router";
import { useConfidence } from "../format";
import { headline, moved, movedVerb, recordText, signedInt, surname, swing, tenure, type CoachStint } from "../lib/coaches";
import type { FGame } from "../lib/franchiseElo";
import { Answer } from "./Answer";
import { FranchiseEloChart, type SeasonRow } from "./FranchiseEloChart";
import { SwingBar } from "./SwingBar";

/** Franchise history by coach: the ELO chart with each coach's games, the picked coach's card, and every coach since 2009-10. */
export function CoachHistory({ games, rows, current, stints }: { games: FGame[]; rows: SeasonRow[]; current: number; stints: CoachStint[] }) {
  useConfidence();   // the band and the words follow the reader's level
  const [sel, setSel] = useState(stints.length - 1);
  const s = stints[Math.min(sel, stints.length - 1)];
  return (
    <div>
      <Answer small title={`${stints.length} ${stints.length === 1 ? "coach" : "coaches"} since ${stints[0].from_start ? "2009-10" : tenure(stints[0]).split(" to ")[0]}. ${headline(stints)}`} />
      <div style={{ height: 8 }} />
      <FranchiseEloChart games={games} rows={rows} current={current} coaches={{ stints, sel, onPick: setSel }} />
      <CoachCard s={s} />
      <Table fz="sm" verticalSpacing={5} withTableBorder mt="xs" maw={620} highlightOnHover>
        <Table.Thead><Table.Tr>
          <Table.Th>Coach</Table.Th><Table.Th ta="right">W–L–OTL</Table.Th><Table.Th ta="right">5v5 xG</Table.Th><Table.Th ta="right">ELO</Table.Th>
        </Table.Tr></Table.Thead>
        <Table.Tbody>
          {stints.map((x, i) => ({ x, i })).reverse().map(({ x, i }) => (
            <Table.Tr key={x.stint} onClick={() => setSel(i)} style={{ cursor: "pointer", background: i === sel ? "color-mix(in srgb, var(--mantine-color-text) 8%, transparent)" : undefined }}>
              <Table.Td>
                <UnstyledButton aria-pressed={i === sel} style={{ display: "block", font: "inherit", lineHeight: 1.3 }}>
                  <b>{x.coach}</b><Text component="span" display="block" size="xs" c="dimmed">{tenure(x)}</Text>
                </UnstyledButton>
              </Table.Td>
              <Table.Td ta="right" className="num">{recordText(x)}</Table.Td>
              <Table.Td ta="right" className="num">{(x.xg_pct * 100).toFixed(1)}%</Table.Td>
              <Table.Td ta="right" className="num"><b>{signedInt(x.gain)}</b></Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      <Text size="xs" c="dimmed" mt={6} className="prose">
        A coach's ELO includes his roster, goalies and luck, so this is history, not a coach rating. ELO counts playoff games and leaves out the
        off-season pull to 1500; since 2025-26 it also leaves out the lineup. Records are regular season, and stand-ins of 8 games or fewer count
        for the regular coach. Names start in 2009-10.
      </Text>
    </div>
  );
}

/** One coach's time with the team: record, 5v5 xG, and the ELO won or lost against the usual swing. */
function CoachCard({ s }: { s: CoachStint }) {
  return (
    <div className="panel" style={{ padding: "8px 10px", marginTop: 8, maxWidth: 620 }}>
      <Group justify="space-between" gap="xs" align="baseline"><Anchor component={Link} to={`/coach/${s.slug}`} fw={600}>{s.coach}</Anchor><Text size="xs" c="dimmed">{tenure(s)}</Text></Group>
      <Text size="sm">{recordText(s)} in the regular season. {(s.xg_pct * 100).toFixed(1)}% of the 5v5 xG.</Text>
      <StintSwing s={s} />
      <Button component={Link} to={`/coach/${s.slug}`} variant="default" size="xs" mt={8}>{`See ${s.coach}'s page`}</Button>
    </div>
  );
}

/** ELO won or lost under him against the usual swing over as many games, and the verdict in words. */
export function StintSwing({ s }: { s: CoachStint }) {
  const level = useConfidence(), [lo, hi] = swing(s, level), dir = moved(s, level);
  const span = Math.max(Math.abs(s.lo95), s.hi95, Math.abs(s.gain)) * 1.1;
  return (
    <div>
      <Group justify="space-between" gap="xs" align="baseline" mt={4}><Text size="sm">ELO won or lost in games</Text><Text fw={700} className="num">{signedInt(s.gain)}</Text></Group>
      <SwingBar v={s.gain} lo={lo} hi={hi} span={span} label={`${signedInt(s.gain)} ELO; usual swing ${signedInt(lo)} to ${signedInt(hi)}`} />
      <Text size="sm" fw={600} mt={4}>{dir ? `The ELO ${movedVerb(dir, level)} under ${surname(s.coach)}.` : "Can't tell: inside the usual swing."}</Text>
      <Text size="xs" c="dimmed">
        Grey band: where {level}% of stretches this long land, for any team under any coach. Over {s.gp.toLocaleString("en-US")} {s.gp === 1 ? "game" : "games"}, {signedInt(lo)} to {signedInt(hi)}.
      </Text>
    </div>
  );
}
