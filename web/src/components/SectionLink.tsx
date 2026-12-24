import { ActionIcon, CopyButton, Tooltip } from "@mantine/core";
import { IconCheck, IconLink } from "@tabler/icons-react";

/** Copies the address of one section of the current page, so it can be sent to someone. */
export function SectionLink({ id, title }: { id: string; title: string }) {
  return (
    <CopyButton value={`${window.location.origin}${window.location.pathname}#${id}`}>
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
