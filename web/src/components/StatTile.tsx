import { Popover, Text, UnstyledButton } from "@mantine/core";
import { IconInfoCircle } from "@tabler/icons-react";

/** A compact number tile (same look as the rating tiles): label + ⓘ definition, value, one line under it. */
export function StatTile({ label, help, value, sub, cls = "", note }: {
  label: string; help: string; value: React.ReactNode; sub?: React.ReactNode; cls?: string; note?: React.ReactNode;
}) {
  return (
    <div className="panel tile">
      <div className="tile-head">
        <Text size="xs" c="dimmed">{label}</Text>
        <Popover width={260} position="bottom-end" withArrow shadow="sm">
          <Popover.Target>
            <UnstyledButton aria-label={`What ${label} means`} className="help"><IconInfoCircle size={14} /></UnstyledButton>
          </Popover.Target>
          <Popover.Dropdown><Text size="sm">{help}</Text></Popover.Dropdown>
        </Popover>
      </div>
      <Text className={`num ${cls}`} fw={600} ff="heading" fz={22} lh={1.15}>{value}</Text>
      {sub && <Text fz={11} lh={1.25} className={cls}>{sub}</Text>}
      {note && <Text fz={11} c="dimmed" lh={1.25}>{note}</Text>}
    </div>
  );
}
