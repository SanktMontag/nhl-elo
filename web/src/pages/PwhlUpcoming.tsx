// A PWHL game that hasn't been played, built like the NHL preview page. There is no lineup news for the PWHL, so it shows who has
// been in net lately instead of who is likely to be, and the win chance is ELO and home ice only.
import { Anchor, Button, Group, SimpleGrid, Stack, Text, Title } from "@mantine/core";
import { IconArrowLeft } from "@tabler/icons-react";
import { useCallback, useState } from "react";
import { Link } from "react-router";
import { CardModal } from "../components/UpcomingGames";
import { Glyph, KeyLine, PartRows, ResultList } from "../components/Answer";
import { TeamChip, TeamStripe } from "../components/TeamStripe";
import { niceDate, pct } from "../format";
import { atLevel, getLevel, POST_LEVEL } from "../lib/confidence";
import { teamCall, type Pwhl } from "../lib/pwhl";
import { creators, inNet, matchup, record, upcomingId, type Upcoming } from "../lib/pwhlTeams";
import { favouriteWord } from "../lib/posts/preview";
import { PageTitle } from "../lib/usePageTitle";
import { GameKey, Note, pwhlNight } from "./Pwhl";

const pct0 = (p: number) => `${Math.round(p * 100)}%`;
const label = (s: string) => <Text size="xs" c="dimmed" fw={600} tt="uppercase" mt={8}>{s}</Text>;

function Side({ d, code, home }: { d: Pwhl; code: string; home?: boolean }) {
  const nets = inNet(d, code), top = creators(d, code), who = (id: number, name: string) => <Anchor component={Link} to={`/pwhl/player/${id}`} size="sm">{name}</Anchor>;
  return (
    <div className="panel" style={{ padding: "10px 12px" }}>
      <Group justify="space-between" align="baseline" wrap="nowrap">
        <Text fw={700} ff="heading" size="xl"><TeamChip pwhl to code={code} home={home} /></Text>
        <Text size="xs" c="dimmed" className="num">ELO {d.teams.find((t) => t.code === code)?.elo} · {record(d, code)}</Text>
      </Group>
      {label("In net lately")}
      {nets.length ? nets.map((n) => (
        <Group key={n.game.id} justify="space-between" wrap="nowrap" gap="xs"><Text size="sm">{who(n.id, n.name)}</Text>
          <Text size="xs" c="dimmed" className="num">{niceDate(n.game.date, false)} · {n.faced} faced</Text></Group>
      )) : <Text size="sm">No games yet.</Text>}
      {label("Most chances for their position (ixG/60)")}
      {top.length ? top.map((s) => (
        <Group key={s.id} justify="space-between" wrap="nowrap" gap="xs"><Text size="sm">{who(s.id, s.name)}</Text>
          <Text size="sm" className={`num ${s.c.v - s.c.avg > s.c.m ? "good" : "even"}`}>{s.c.v.toFixed(2)}</Text></Group>
      )) : <Text size="sm">Too few games yet.</Text>}
    </div>
  );
}

export function PwhlUpcoming({ d, g }: { d: Pwhl; g: Upcoming }) {
  const [open, setOpen] = useState(false);
  const draw = useCallback(() => import("../lib/posts/pwhlPosts").then((m) => atLevel(POST_LEVEL, () => m.pwhlCard(d, { kind: "preview", g }))), [d, g]);
  const ac = 1 - g.home_chance, hc = g.home_chance, fav = ac > hc ? g.away : g.home, favP = Math.max(ac, hc);
  const team = (c: string) => d.teams.find((t) => t.code === c)!, level = getLevel();
  const share = (c: string) => { const t = team(c), v = teamCall(t); return t.share == null || d.xg_season !== d.current_season ? "too few games" : `${pct(t.share)} (${v === "even" ? "grey area" : v === "good" ? "clearly above 50%" : "clearly below 50%"})`; };
  const met = d.games.filter((x) => [x.home, x.away].includes(g.home) && [x.home, x.away].includes(g.away));
  return (
    <Stack gap="md">
      <Anchor component={Link} to="/pwhl/games" size="sm"><Group gap={4}><IconArrowLeft size={14} />Games</Group></Anchor>
      <div>
        <PageTitle name={`${g.away} at ${g.home}, ${niceDate(g.date)}`} />
        <Title order={1}><TeamChip pwhl to code={g.away} />{" "}<Text span c="dimmed" fz="lg">at</Text>{" "}<TeamChip pwhl to home code={g.home} /></Title>
        <Text c="dimmed" size="sm">{team(g.away).name} at {team(g.home).name} · {niceDate(g.date)} · not played yet</Text>
      </div>
      <div className="panel" style={{ padding: "12px 14px" }}>
        <Group justify="space-between" align="flex-end" wrap="nowrap">
          {[{ code: g.away, p: ac, end: false }, { code: g.home, p: hc, end: true }].map((s) => (
            <div key={s.code} style={{ display: "flex", flexDirection: s.end ? "row-reverse" : "row", gap: 10, alignItems: "stretch", textAlign: s.end ? "right" : "left" }}>
              <TeamStripe pwhl code={s.code} h={76} w={9} />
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
        <Text size="sm" mt={8}>{Math.abs(favP - 0.5) < 0.05 ? "Close to a coin flip." : `${fav} is ${favouriteWord(favP)}.`}{" "}
          <Text span c="dimmed" size="sm">From ELO and home ice only. There is no PWHL lineup news we can read, so injuries and the starting goalies aren't counted.</Text></Text>
      </div>
      <Text size="sm" c="dimmed" className="num prose" style={{ whiteSpace: "normal" }}>
        <b style={{ color: "var(--mantine-color-text)" }}>ELO</b> {team(g.away).elo}–{team(g.home).elo} · <b style={{ color: "var(--mantine-color-text)" }}>Records</b> {record(d, g.away)}, {record(d, g.home)} · <b style={{ color: "var(--mantine-color-text)" }}>xG share</b> {share(g.away)}, {share(g.home)}
      </Text>
      <div>
        <Title order={2} mb={6}>This season, per game</Title>
        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
          {[g.away, g.home].map((c) => (
            <PartRows key={c} groups={[{ label: team(c).name, unit: "against the league average", rows: matchup(d, c).map((r) => ({ label: r.label, v: r.v, m: r.m, avg: r.league, better: r.better, ownScale: true, fmt: (x: number) => Math.max(0, x).toFixed(1), note: `league ${r.league.toFixed(1)}` })) }]} />
          ))}
        </SimpleGrid>
        <KeyLine items={[[<Glyph kind="range" />, `per game, ${level}% range; centre line = league average`]]} />
      </div>
      <div>
        <Title order={2} mb={6}>Goalies and chance creators</Title>
        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm"><Side d={d} code={g.away} /><Side d={d} code={g.home} home /></SimpleGrid>
        <Text size="xs" c="dimmed" mt={4}>In net lately is who played, not a guess at who starts. ixG/60 is blue only when clearly above average for her position.</Text>
      </div>
      {met.length > 0 && <div><Title order={2} mb={6}>Already met this season</Title><ResultList pwhl games={met.map(pwhlNight)} /><GameKey /></div>}
      <Group>
        <Button variant="default" size="xs" onClick={() => setOpen(true)}>Share image</Button>
        <Text size="xs" c="dimmed">This preview as a picture.</Text>
      </Group>
      <CardModal draw={open ? draw : null} onClose={() => setOpen(false)} title={`${g.away} at ${g.home}`} file={`greyarea-pwhl-preview-${upcomingId(g)}`}
        alt={`PWHL game preview: ${team(g.away).name} at ${team(g.home).name}, with win chances from ELO and home ice`} />
      <Note />
    </Stack>
  );
}
