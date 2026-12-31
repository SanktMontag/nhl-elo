import { Group, Text } from "@mantine/core";
import { useEffect, useState } from "react";
import { TeamChip } from "./TeamStripe";

/** A slim bar under the site header that names the player once his heading has scrolled out of sight.
 *  It takes no room in the page: the wrapper is zero-height and sticks, the bar hangs from it. */
export function StickyName({ watch, name, team, sub, pwhl }: { watch: HTMLElement | null; name: string; team?: string; sub: string; pwhl?: boolean }) {
  const [past, setPast] = useState(false);
  useEffect(() => {
    if (!watch) return;
    const check = () => setPast(watch.getBoundingClientRect().bottom < 52);   // 52 = the site header
    check();
    window.addEventListener("scroll", check, { passive: true });
    window.addEventListener("resize", check);
    return () => { window.removeEventListener("scroll", check); window.removeEventListener("resize", check); };
  }, [watch]);
  return (
    <div className="sticky-name" aria-hidden={!past}>
      {past && (
        <Group className="sticky-name-bar" gap="xs" wrap="nowrap"
          onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}>
          {team && <TeamChip pwhl={pwhl} code={team} />}
          <Text fw={700} truncate>{name}</Text>
          <Text size="xs" c="dimmed" truncate style={{ marginLeft: "auto", flexShrink: 0 }}>{sub}</Text>
        </Group>
      )}
    </div>
  );
}
