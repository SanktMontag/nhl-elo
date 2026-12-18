import { Anchor, Table, Text, Title, Tooltip } from "@mantine/core";
import { Link } from "react-router";
import { IconInfoCircle } from "@tabler/icons-react";
import { Fragment } from "react";
import { loadCsv, seasonLabel, useLoad, type PlayerInfo } from "../data";
import { ROLE_HOW, ROLE_TIPS } from "../lib/roles";
import { roleMix, zoneRanks, type RoleRow, type ZoneRow } from "../lib/roleMix";
import { HeadTip } from "./HeadTip";

const lastName = (n?: string) => (n ? n.trim().split(/\s+/).slice(1).join(" ") || n : "?");
const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
const pc = (x: number, d = 0) => `${(x * 100).toFixed(d)}%`;

function Mix({ title, mix, names }: { title: string; mix: ReturnType<typeof roleMix>; names: Map<number, string> }) {
  const top = Math.max(...mix.shares.map((x) => x.share), 0.01);   // bars are drawn against the largest share, so small roles stay readable
  return (
    <div>
      <Title order={4}>{title}</Title>
      <Table fz="sm" verticalSpacing={3} withRowBorders={false}>
        <Table.Tbody>
          {mix.shares.map((s) => (
            <Fragment key={s.role}>
              <Table.Tr>
                <Table.Td w="38%"><HeadTip label={s.role} tip={ROLE_TIPS[s.role]} /></Table.Td>
                <Table.Td>
                  <div style={{ background: "var(--mantine-color-gray-6, #888)", opacity: 0.55, height: 10, borderRadius: 2, width: `${Math.max((s.share / top) * 100, s.share > 0 ? 2 : 0)}%` }} />
                </Table.Td>
                <Table.Td ta="right" className="num" w={54}>{pc(s.share)}</Table.Td>
                <Table.Td ta="right" c="dimmed" w={30}>{s.n || ""}</Table.Td>
              </Table.Tr>
              {s.ids.length > 0 && (
                <Table.Tr>
                  <Table.Td colSpan={4} pt={0} pb={6} fz="xs" c="dimmed">
                    {s.ids.map((id, i) => (
                      <span key={id}>{i > 0 && ", "}<Anchor component={Link} to={`/player/${id}`} c="dimmed" fz="xs" title={names.get(id)}>{lastName(names.get(id))}</Anchor></span>
                    ))}
                  </Table.Td>
                </Table.Tr>
              )}
            </Fragment>
          ))}
        </Table.Tbody>
      </Table>
    </div>
  );
}

/** "Roster make-up and territory" on a team page: how the lineup's minutes split across best-fit roles, and where the team
 *  plays (zone time). Descriptive only: neither has been shown to predict results beyond a team's total talent. */
export function TeamRoster({ code, season }: { code: string; season: number }) {
  const roles = useLoad("player-roles-all", () => loadCsv<RoleRow>("player_roles.csv"));
  const info = useLoad("player-info", () => loadCsv<PlayerInfo>("player_info.csv"));
  const names = new Map((info.data ?? []).map((p) => [Number(p.player_id), p.name ?? ""]));
  const zones = useLoad("team-zone-time", () => loadCsv<ZoneRow>("team_zone_time.csv"));
  const f = roles.data ? roleMix(roles.data, code, season, "F") : null;
  const d = roles.data ? roleMix(roles.data, code, season, "D") : null;
  const z = zones.data ? zoneRanks(zones.data, code).slice(0, 4) : [];
  return (
    <>
      <Text size="sm" className="prose">
        How this lineup is built and where the team plays. It describes the team; it does not say a team built this way wins more.
        Roles are best-fit labels from a statistical grouping, so read the shares as a rough picture.{" "}
        <Tooltip label={ROLE_HOW} multiline w={300} withArrow openDelay={100} position="bottom" zIndex={300} events={{ hover: true, focus: true, touch: true }}>
          <span className="has-tip" tabIndex={0} role="img" aria-label="How roles are decided" style={{ display: "inline-flex", verticalAlign: "-2px", cursor: "help" }}><IconInfoCircle size={15} /></span>
        </Tooltip>
      </Text>
      {f && d && f.total > 0 && (
        <>
          <Title order={3}>Roles, {seasonLabel(season)} so far</Title>
          <Text size="xs" c="dimmed">Share of 5v5 ice time among regulars ({f.players} forwards, {d.players} defencemen); bars are scaled to the largest role; the number is how many players fill it, and the names under each role are in order of ice time.</Text>
          <Mix title="Forwards" mix={f} names={names} />
          <Mix title="Defence" mix={d} names={names} />
        </>
      )}
      {z.length > 0 && (
        <>
          <Title order={3}>Territory</Title>
          <Text size="xs" c="dimmed">Share of 5v5 time the puck is in each zone with the team's skaters on the ice (NHL EDGE tracking), weighted by minutes. Attempt share is the share of 5v5 shot attempts. Ranks are among the league: 1st means most offensive-zone time, least defensive-zone time. {seasonLabel(season)} is partial.</Text>
          <Table.ScrollContainer minWidth={340}>
            <Table fz="sm" verticalSpacing={4} withTableBorder striped>
              <Table.Thead><Table.Tr><Table.Th>Season</Table.Th><Table.Th ta="right">Off. zone</Table.Th><Table.Th ta="right">Def. zone</Table.Th><Table.Th ta="right">Attempt share</Table.Th></Table.Tr></Table.Thead>
              <Table.Tbody>
                {z.map((r) => (
                  <Table.Tr key={r.season}>
                    <Table.Td>{seasonLabel(r.season)}</Table.Td>
                    <Table.Td ta="right" className="num">{pc(r.oz, 1)} · {ordinal(r.ozRank)}</Table.Td>
                    <Table.Td ta="right" className="num">{pc(r.dz, 1)} · {ordinal(r.dzRank)}</Table.Td>
                    <Table.Td ta="right" className="num">{pc(r.cf, 1)}</Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
          <Text size="xs" c="dimmed">League-wide, zone time tracks shot-attempt share closely (about .8 across teams), so it is a clearer view of the same thing rather than a separate cause.</Text>
        </>
      )}
    </>
  );
}
