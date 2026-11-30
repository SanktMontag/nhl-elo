import { Select } from "@mantine/core";
import { seasonLabel } from "../data";

export function SeasonPicker({ seasons, value, onChange }: { seasons: string[]; value: string; onChange: (s: string) => void }) {
  return (
    <Select aria-label="Season" w={120} allowDeselect={false} value={value} onChange={(v) => v && onChange(v)}
      data={[...seasons].reverse().map((s) => ({ value: s, label: seasonLabel(s) }))} />
  );
}
