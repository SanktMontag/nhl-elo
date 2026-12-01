import { ActionIcon, Group } from "@mantine/core";
import { IconMinus, IconPlus, IconZoomReset } from "@tabler/icons-react";

/** Zoom in / out / reset buttons for a zoomable chart (the mouse and touch gestures do the same). */
export function ZoomControls({ onIn, onOut, onReset, zoomed }: { onIn: () => void; onOut: () => void; onReset: () => void; zoomed: boolean }) {
  return (
    <Group gap={4} wrap="nowrap">
      <ActionIcon variant="default" size="sm" aria-label="Zoom in" onClick={onIn}><IconPlus size={14} /></ActionIcon>
      <ActionIcon variant="default" size="sm" aria-label="Zoom out" onClick={onOut} disabled={!zoomed}><IconMinus size={14} /></ActionIcon>
      <ActionIcon variant="default" size="sm" aria-label="Reset zoom" onClick={onReset} disabled={!zoomed}><IconZoomReset size={14} /></ActionIcon>
    </Group>
  );
}
