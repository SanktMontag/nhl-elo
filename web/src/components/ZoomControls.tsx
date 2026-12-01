import { ActionIcon, Group, Text } from "@mantine/core";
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

/** The hint line and the buttons under a zoomable chart. */
export function ZoomBar({ zp, hint = "Scroll to zoom, drag to pan, double-click to reset (on a phone: pinch and drag)." }:
  { zp: { zoomed: boolean; zoom: (f: number) => void; reset: () => void }; hint?: string }) {
  return (
    <Group justify="space-between" align="flex-start" wrap="nowrap" gap="xs" mt={4}>
      <Text size="xs" c="dimmed">{hint}</Text>
      <ZoomControls zoomed={zp.zoomed} onIn={() => zp.zoom(0.5)} onOut={() => zp.zoom(2)} onReset={zp.reset} />
    </Group>
  );
}
