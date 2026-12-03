import { posLabel } from "../lib/position";
import { Anchor, Button, Group, SimpleGrid, Stack, Table, Text, Title } from "@mantine/core";
import { IconArrowLeft } from "@tabler/icons-react";
import { useMemo, useState } from "react";
import { Link } from "react-router";
import { LoadError, Loading } from "../components/States";
import { StatTile } from "../components/StatTile";
import { TeamStripe } from "../components/TeamStripe";
import { PreviewModal, useUpcomingPreviews } from "../components/UpcomingGames";
import { loadCsv, loadJson, useLoad, useMeta } from "../data";
import { niceDate, Signed, z } from "../format";
import { codeByName, type EloPrediction, type EloTeam, type TeamXgGame } from "../lib/teams";
import { favouriteWord, type Absence, type OutStatus, type PreviewTeam } from "../lib/posts/preview";

const STATUS: Record<OutStatus, string> = {
  injured: "Injured", "day-to-day": "Day-to-day", out: "Likely injured", "off roster": "Off roster", scratch: "Healthy scratch",
};
const pct0 = (p: number) => `${Math.round(p * 100)}%`;
const last = (name: string) => name.trim().split(/\s+/).slice(1).join(" ") || name;
/** One team's side of the preview: who's out, who's been called up, who's in net, and the lineup effect with its range. */
function TeamPanel({ t }: { t: PreviewTeam }) {
  const hurt = t.missing.filter((m) => m.status !== "scratch"), scratched = t.missing.filter((m) => m.status === "scratch");
  const row = (m: Absence) => (
    <div key={m.id}>
      <Text size="sm"><Anchor component={Link} to={`/player/${m.id}`} size="sm">{last(m.name)}</Anchor> <Text span c="dimmed" size="xs">{posLabel(m.pos)} · {STATUS[m.status]}</Text></Text>
    </div>
  );
  const label = (s: string) => <Text size="xs" c="dimmed" fw={600} tt="uppercase" mt={8}>{s}</Text>;
  return (
    <div className="panel" style={{ padding: "10px 12px" }}>
      <Group justify="space-between" align="baseline" wrap="nowrap">
        <Text fw={700} ff="heading" size="xl" style={{ whiteSpace: "nowrap" }}>
          <TeamStripe code={t.code} h={20} /><Anchor component={Link} to={`/teams/${t.code}`} c="inherit" underline="never">{t.code}</Anchor>
        </Text>
        <Text size="xs" c="dimmed" className="num">ELO {t.elo} · {t.record}</Text>
      </Group>
      {label("Out")}
      {hurt.length ? <Stack gap={4}>{hurt.map(row)}</Stack> : <Text size="sm">Nobody regular.</Text>}
      {scratched.length > 0 && <>{label("Healthy scratch")}<Stack gap={4}>{scratched.slice(0, 3).map(row)}</Stack></>}
      {label("Called up")}
      {t.fresh.length
        ? <Stack gap={4}>{t.fresh.map((f) => (
          <Text size="sm" key={f.id}><Anchor component={Link} to={`/player/${f.id}`} size="sm">{last(f.name)}</Anchor>{" "}
            <Text span c="dimmed" size="xs">{posLabel(f.pos)} · {f.gp} {f.gp === 1 ? "game" : "games"} this season</Text></Text>
        ))}</Stack>
        : <Text size="sm">Nobody.</Text>}
      {t.likely.length > 0 ? <>
        {label("Likely in net")}
        <Stack gap={2}>{t.likely.map((l) => (
          <Group key={l.name} justify="space-between" wrap="nowrap" gap="xs">
            <Text size="sm">{last(l.name)}</Text><Text size="sm" className="num">{Math.round(l.p * 100)}%</Text>
          </Group>
        ))}</Stack>
        {t.goalie && <Text size="xs" c="dimmed">Last game: {last(t.goalie.name)}</Text>}
      </> : <>
        {label("In net last game")}
        <Text size="sm">{t.goalie ? `${last(t.goalie.name)} (${t.goalie.gp} games this season)` : "Not known"}</Text>
      </>}
      {t.pieces.length > 0 && <>{label("Best and worst pELO in the lineup")}
        {t.pieces.map((p) => (
          <Group key={p.name} justify="space-between" wrap="nowrap" gap="xs">
            <Text size="sm">{last(p.name)} <Text span c="dimmed" size="xs">{posLabel(p.pos)}</Text></Text>
            <Signed v={p.pelo} digits={1} margin={p.se == null ? undefined : z() * p.se} />
          </Group>
        ))}</>}
    </div>
  );
}

/** How the expected lineup differs from what the model assumes, in ELO points: the biggest changes, then the rest. */
function EffectPanel({ t }: { t: PreviewTeam }) {
  const e = t.effect, moves = [...e.moves].sort((a, b) => Math.abs(b.d) - Math.abs(a.d)), top = moves.slice(0, 6);
  const rest = e.elo - top.reduce((s, m) => s + m.d, 0);
  const margin = e.se == null ? undefined : z() * e.se;
  return (
    <div className="panel" style={{ padding: "10px 12px" }}>
      <Text fw={700} ff="heading" size="lg"><TeamStripe code={t.code} h={18} />{t.code}</Text>
      <Table fz="sm" verticalSpacing={3}>
        <Table.Tbody>
          {top.length === 0 && <Table.Tr><Table.Td c="dimmed">No changes from the usual lineup.</Table.Td></Table.Tr>}
          {top.map((m) => <Table.Tr key={m.name}><Table.Td>{m.name}</Table.Td><Table.Td ta="right"><Signed v={m.d} digits={1} neutral /></Table.Td></Table.Tr>)}
          {moves.length > top.length && <Table.Tr><Table.Td c="dimmed">{moves.length - top.length} smaller changes</Table.Td><Table.Td ta="right" c="dimmed"><Signed v={rest} digits={1} neutral /></Table.Td></Table.Tr>}
          <Table.Tr style={{ fontWeight: 600 }}><Table.Td>Total</Table.Td>
            <Table.Td ta="right" style={{ whiteSpace: "nowrap" }}><Signed v={e.elo} digits={1} margin={margin} />{margin != null && <Text span size="xs" c="dimmed"> ±{margin.toFixed(1)}</Text>}</Table.Td></Table.Tr>
        </Table.Tbody>
      </Table>
    </div>
  );
}

/**
 * The page for a game that hasn't been played, built like the played-game page: the matchup as the title, four tiles, then
 * the detail sections. The headline number is the win chance from projected lineups; the model's own chance is beside it.
 */
export default function UpcomingGame({ pred }: { pred: EloPrediction }) {
  const meta = useMeta();
  const season = meta.data?.current_season;
  const data = useLoad(`upcoming-game-${pred.game_id}`, async () => {
    const s = loadJson<{ current_season: number }>("meta.json").then((m) => m.current_season);
    const [teams, preds, xg] = await Promise.all([
      loadCsv<EloTeam>("elo_ratings.csv"), loadCsv<EloPrediction>("elo_predictions.csv"),
      s.then((x) => loadCsv<TeamXgGame>(`team_xg_${x}.csv`).catch(() => [] as TeamXgGame[])),
    ]);
    return { teams, preds, xg };
  });
  const upcoming = useMemo(() => [pred], [pred]);
  const code = useMemo(() => (data.data ? codeByName(data.data.teams) : new Map<string, string>()), [data.data]);
  const c = useMemo(() => (n: string) => code.get(n) ?? n, [code]);
  const { previews, loading, failed } = useUpcomingPreviews({
    upcoming, preds: data.data?.preds ?? [], teams: data.data?.teams ?? [], xgRows: data.data?.xg ?? [], season: season ?? 0, c,
  });
  const [open, setOpen] = useState(false);

  if (meta.error || data.error) return <LoadError message={(meta.error ?? data.error)!} />;
  if (!meta.data || !data.data) return <Loading />;
  const A = c(pred.Away), H = c(pred.Home);
  const g = previews.get(pred.game_id) ?? null;
  const ac = g ? 1 - g.adjHome : pred["Away Win %"] / 100, hc = 1 - ac;
  const fav = ac > hc ? A : H, favP = Math.max(ac, hc);
  const modelA = pred["Away Win %"] / 100;
  const play = (t: PreviewTeam | undefined) => t?.play;
  const share = (t: PreviewTeam | undefined) => (play(t)?.xg.share != null ? `${(play(t)!.xg.share! * 100).toFixed(1)}%` : "–");
  const verdictWord = (t: PreviewTeam | undefined) => (!play(t) ? "" : play(t)!.verdict === "even" ? "grey area" : play(t)!.verdict === "good" ? "clearly above 50%" : "clearly below 50%");

  return (
    <Stack gap="md">
      <Anchor component={Link} to="/games" size="sm"><Group gap={4}><IconArrowLeft size={14} />Games</Group></Anchor>
      <div>
        <Title order={1}>
          <TeamStripe code={A} h={26} /><Anchor component={Link} to={`/teams/${A}`} inherit c="inherit">{A}</Anchor>{" "}
          <Text span c="dimmed" fz="lg">at</Text>{" "}
          <TeamStripe code={H} h={26} /><Anchor component={Link} to={`/teams/${H}`} inherit c="inherit">{H}</Anchor>
        </Title>
        <Text c="dimmed" size="sm">{pred.Away} at {pred.Home} · {niceDate(pred.Date)} · not played yet</Text>
      </div>

      <div className="panel" style={{ padding: "12px 14px" }}>
        <Group justify="space-between" align="flex-end" wrap="nowrap">
          {[{ code: A, p: ac, end: false }, { code: H, p: hc, end: true }].map((s) => (
            <div key={s.code} style={{ display: "flex", flexDirection: s.end ? "row-reverse" : "row", gap: 10, alignItems: "stretch", textAlign: s.end ? "right" : "left" }}>
              <TeamStripe code={s.code} h={76} w={9} />
              <div>
                <Text size="xs" c="dimmed" fw={600}>{s.code} · {s.end ? "HOME" : "AWAY"}</Text>
                <Text className="num" ff="heading" fw={700} lh={1} style={{ fontSize: "clamp(2.6rem, 1.4rem + 6vw, 4.5rem)", color: s.p >= 0.5 ? "var(--mantine-color-text)" : "var(--mantine-color-dimmed)" }}>{pct0(s.p)}</Text>
              </div>
            </div>
          ))}
        </Group>
        <div style={{ display: "flex", gap: 4, marginTop: 8 }} aria-hidden>
          <div style={{ flex: ac, height: 22, borderRadius: 6, background: ac >= hc ? "var(--mantine-color-text)" : "var(--mantine-color-default-border)" }} />
          <div style={{ flex: hc, height: 22, borderRadius: 6, background: hc > ac ? "var(--mantine-color-text)" : "var(--mantine-color-default-border)" }} />
        </div>
        <Text size="sm" mt={8}>
          {Math.abs(favP - 0.5) < 0.05 ? "Close to a coin flip." : `${fav} is ${favouriteWord(favP)}.`}{" "}
          <Text span c="dimmed" size="sm">
            {g ? `Projected lineups, a rough estimate. Before lineup news the model had ${A} ${pct0(modelA)}, ${H} ${pct0(1 - modelA)}.`
              : loading ? "Loading lineup news…" : failed ? "Lineup news isn't available right now, so this is the model's own chance." : "No lineup news for this game, so this is the model's own chance."}
          </Text>
        </Text>
      </div>

      <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="xs">
        <StatTile label="Win chance" value={`${pct0(ac)}–${pct0(hc)}`} sub={`${A}–${H}, ${g ? "projected lineups" : "model"}`}
          note={g ? `Before lineup news ${pct0(modelA)}–${pct0(1 - modelA)}` : undefined}
          help="The chance each team wins, overtime and shootout wins included. The first figure uses projected lineups where we have them: last game's lineup, minus players out, plus call-ups at replacement level. It is a rough estimate; lineups aren't confirmed." />
        <StatTile label="ELO" value={`${pred["Away ELO"]}–${pred["Home ELO"]}`} sub={`${A}–${H} ratings`} note={g ? `${g.away.record} · ${g.home.record}` : undefined}
          help="Each team's rating before the game (1500 is average). The win chance adds home ice and lineup strength to the gap between them. Records are wins–losses–overtime losses." />
        <StatTile label="5v5 xG share" value={`${share(g?.away)} – ${share(g?.home)}`} sub={`${A}–${H}, this season`} note={g ? `${verdictWord(g.away)} · ${verdictWord(g.home)}` : undefined}
          help="Each team's share of the expected goals at 5-on-5 this season. Over 50% means it has been getting the better of the chances. 'Grey area' means we can't yet tell it apart from 50%; 'clearly' means the range at your confidence level clears 50%." />
        <StatTile label="Lineup vs model" value={g ? <><Signed v={g.away.effect.elo} digits={0} neutral /> / <Signed v={g.home.effect.elo} digits={0} neutral /></> : "–"}
          sub={`${A} / ${H}, ELO points`}
          help="How much stronger (+) or weaker (−) tonight's expected lineup is than the one the model already assumes: last game's lineup minus players the ESPN injury list shows out. So it only counts what the model can't see: call-ups, and players out that ESPN doesn't list. Ranges are below." />
      </SimpleGrid>

      {g && (
        <>
          <div>
            <Title order={2} mb={6}>Who's in and out</Title>
            <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm"><TeamPanel t={g.away} /><TeamPanel t={g.home} /></SimpleGrid>
            <Text size="xs" c="dimmed" mt={4}>
              Out: a regular from the team's recent games who isn't on the game sheet or the roster, or who the unofficial ESPN injury list shows as hurt. Healthy scratches come from the last game sheet. Called up: a player new to the lineup, valued at his own rating, or at replacement level if he has no rating yet.
            </Text>
          </div>
          <div>
            <Title order={2} mb={6}>How the lineup effect adds up</Title>
            <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm"><EffectPanel t={g.away} /><EffectPanel t={g.home} /></SimpleGrid>
            <Text size="xs" c="dimmed" mt={4}>
              Each line is a player's pELO (ELO points per game) times whether he is in tonight's lineup but not the model's (+) or the reverse (−). Blue or red only when the range at your confidence level excludes 0. The projected chance adds the gap between the two totals to the model's own chance (1 goal per game of lineup strength is about 139 ELO points). The model's own chance already removes injured players and weights goalies by who is likely to start.
            </Text>
          </div>
          <Group>
            <Button variant="default" size="xs" onClick={() => setOpen(true)}>Share image</Button>
            <Text size="xs" c="dimmed">The same card as on the Overview and Games pages, as a picture to download.</Text>
          </Group>
          <PreviewModal game={open ? g : null} onClose={() => setOpen(false)} />
        </>
      )}
    </Stack>
  );
}
