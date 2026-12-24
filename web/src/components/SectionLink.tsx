import { ActionIcon, CopyButton, Tooltip } from "@mantine/core";
import { IconCheck, IconLink } from "@tabler/icons-react";

/** Copies the address of one section (a path such as /model/finishing, which apps preview and never cut short), to send to someone. */
export function SectionLink({ to, title }: { to: string; title: string }) {
  return (
    <CopyButton value={`${window.location.origin}${to}`}>
      {({ copied, copy }) => (
        <Tooltip label={copied ? "Link copied" : "Copy link"} withArrow opened={copied || undefined}>
          <ActionIcon variant="subtle" color="gray" size="lg" className="section-link" onClick={copy}
            aria-label={copied ? "Link copied" : `Copy link to ${title}`}>
            {copied ? <IconCheck size={18} /> : <IconLink size={18} />}
          </ActionIcon>
        </Tooltip>
      )}
    </CopyButton>
  );
}
