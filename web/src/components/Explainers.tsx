import { CloseButton, Text, UnstyledButton, useComputedColorScheme } from "@mantine/core";
import { IconPlayerPlayFilled } from "@tabler/icons-react";
import { useEffect, useRef, useState } from "react";
import { EXPLAINERS, type ExplainerKey } from "../lib/explainers";

/** Small cards for the short videos that go with a section. Nothing but the preview picture loads until one is opened. */
export function Explainers({ of }: { of: ExplainerKey[] }) {
  const [open, setOpen] = useState<ExplainerKey | null>(null);
  const player = useRef<HTMLElement>(null);
  useEffect(() => { if (open) player.current?.scrollIntoView({ block: "nearest" }); }, [open]);   // on a phone it opens below the fold
  const scheme = useComputedColorScheme("light");
  const src = (k: ExplainerKey) => `/explainers/${EXPLAINERS[k].file}-${scheme}`;
  const shown = open && EXPLAINERS[open];
  return (
    <div>
      <div className="explainers">
        {of.map((k) => {
          const v = EXPLAINERS[k];
          return (
            <UnstyledButton key={k} className="explainer panel" aria-expanded={open === k} onClick={() => setOpen(open === k ? null : k)}
              aria-label={`${open === k ? "Close" : "Watch"} video: ${v.title}, ${v.seconds} seconds, no sound`}>
              <span className="explainer-pic">
                <img src={`${src(k)}.jpg`} alt="" width={64} height={80} loading="lazy" />
                <IconPlayerPlayFilled size={22} aria-hidden />
              </span>
              <span>
                <Text component="span" fw={600} display="block">{v.title}</Text>
                <Text component="span" size="sm" c="dimmed" display="block">{v.hint}</Text>
                <Text component="span" size="xs" c="dimmed" display="block">{v.seconds} sec · no sound</Text>
              </span>
            </UnstyledButton>
          );
        })}
      </div>
      {open && shown && (
        <figure ref={player} className="explainer-player panel">
          <div className="explainer-bar"><Text fw={600}>{shown.title}</Text><CloseButton aria-label="Close video" onClick={() => setOpen(null)} /></div>
          <video key={src(open)} src={`${src(open)}.mp4`} poster={`${src(open)}.jpg`} width={720} height={900}
            controls autoPlay muted playsInline preload="metadata" aria-label={`${shown.title} ${shown.about}`} />
          <figcaption><details><summary>What the video shows</summary>{shown.about}</details></figcaption>
        </figure>
      )}
    </div>
  );
}
