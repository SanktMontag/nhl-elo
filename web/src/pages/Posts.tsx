import { Anchor, Badge, Button, CopyButton, Group, SimpleGrid, Stack, Text, Textarea, Title } from "@mantine/core";
import { useEffect } from "react";
import { useLoad } from "../data";
import { niceDate } from "../format";
import { LoadError, Loading } from "../components/States";

interface PostItem { kind: string; title: string; due: boolean; why: string; image: string; width: number; height: number; caption: string; alt: string }
interface Manifest { built: string; through: string; post_day: string; items: PostItem[] }

/** Not linked from the menu: the day's post cards for review, with captions and alt text to copy. */
export default function Posts() {
  const data = useLoad("posts", () => fetch("/posts/posts.json").then((r) => {
    if (!r.ok) throw new Error("No posts have been built yet.");
    return r.text();
  }).then((t) => {
    if (t.trimStart().startsWith("<")) throw new Error("No posts have been built yet.");
    return JSON.parse(t) as Manifest;
  }));
  useEffect(() => {   // keep this page out of search results
    const m = document.createElement("meta");
    m.name = "robots"; m.content = "noindex, nofollow";
    document.head.appendChild(m);
    return () => { m.remove(); };
  }, []);
  if (data.error) return <LoadError message={data.error} />;
  if (!data.data) return <Loading />;
  const { items, through, post_day, built } = data.data;
  const sorted = [...items].sort((a, b) => Number(b.due) - Number(a.due));
  const v = encodeURIComponent(built);

  return (
    <Stack gap="lg">
      <div className="prose">
        <Title order={1}>Posts for review</Title>
        <Text size="sm" c="dimmed">
          Built from games through {niceDate(through)}, to go out {niceDate(post_day)}. Cards marked "Due today" are on
          the schedule for that day; the others are ready if you want them. Check each card, then download the image and copy
          the caption and alt text. This page isn't in the menu or search results.
        </Text>
      </div>
      <SimpleGrid cols={{ base: 1, lg: 2 }} spacing="lg">
        {sorted.map((p) => (
          <div key={p.kind} className="panel" style={{ padding: 12 }}>
            <Group justify="space-between" mb={8} wrap="nowrap">
              <Text fw={600} ff="heading" size="lg">{p.title}</Text>
              {p.due ? <Badge color="rink" variant="light">Due today</Badge> : <Badge color="gray" variant="light">{p.why}</Badge>}
            </Group>
            <Anchor href={`/posts/${p.image}?v=${v}`} target="_blank" rel="noopener noreferrer">
              <img src={`/posts/${p.image}?v=${v}`} alt={p.alt} width={p.width} height={p.height}
                style={{ width: "100%", height: "auto", display: "block", border: "1px solid var(--mantine-color-default-border)", borderRadius: 4 }} />
            </Anchor>
            <Text size="xs" c="dimmed" mt={4}>{p.width} × {p.height}</Text>
            <Textarea label="Caption" value={p.caption} readOnly autosize minRows={3} mt="sm" />
            <Textarea label="Alt text" value={p.alt} readOnly autosize minRows={2} mt="xs" />
            <Group gap="xs" mt="sm">
              <Button component="a" href={`/posts/${p.image}?v=${v}`} download={`greyarea-${p.kind}-${post_day}.png`} size="xs" variant="filled">Download image</Button>
              <CopyButton value={p.caption}>
                {({ copied, copy }) => <Button size="xs" variant="light" onClick={copy}>{copied ? "Caption copied" : "Copy caption"}</Button>}
              </CopyButton>
              <CopyButton value={p.alt}>
                {({ copied, copy }) => <Button size="xs" variant="light" onClick={copy}>{copied ? "Alt text copied" : "Copy alt text"}</Button>}
              </CopyButton>
            </Group>
          </div>
        ))}
      </SimpleGrid>
    </Stack>
  );
}
