import { Button } from "@mantine/core";

/** Seasons a long history table shows before "Show all". */
export const RECENT = 5;

export function ShowAll({ all, set, total }: { all: boolean; set: (v: boolean) => void; total: number }) {
  if (total <= RECENT) return null;
  return (
    <Button variant="default" size="xs" mt={6} onClick={() => set(!all)}>
      {all ? `Show last ${RECENT} seasons` : `Show all ${total} seasons`}
    </Button>
  );
}
