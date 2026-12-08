import { Anchor, Badge, Group, Stack, Text, Title } from "@mantine/core";
import { Link, useParams } from "react-router";
import { LoadError, Loading } from "../components/States";
import { niceDate } from "../format";
import { useBlog, type Post } from "../lib/blog";
import { PageTitle } from "../lib/usePageTitle";
import NotFound from "./NotFound";

function Dateline({ post }: { post: Post }) {
  return (
    <Group gap="xs">
      {post.date && <Text size="sm" c="dimmed">{niceDate(post.date)}</Text>}
      {post.draft && <Badge variant="outline" color="gray">Draft</Badge>}
    </Group>
  );
}

export default function Blog() {
  const { data, error } = useBlog();
  if (error) return <LoadError message={error} />;
  if (!data) return <Loading />;
  return (
    <Stack gap="lg" className="prose">
      <Title order={1}>Blog</Title>
      {!data.length && <Text c="dimmed">No posts yet.</Text>}
      {data.map((p) => (
        <Stack key={p.slug} gap={4}>
          <Title order={2}><Anchor component={Link} to={`/blog/${p.slug}`} fz="inherit">{p.title}</Anchor></Title>
          <Dateline post={p} />
          <Text>{p.summary}</Text>
        </Stack>
      ))}
    </Stack>
  );
}

export function BlogPost() {
  const { slug } = useParams();
  const { data, error } = useBlog();
  if (error) return <LoadError message={error} />;
  if (!data) return <Loading />;
  const post = data.find((p) => p.slug === slug);
  if (!post) return <NotFound />;
  return (
    <article className="blog">
      <PageTitle name={post.title} />
      <Anchor component={Link} to="/blog" size="sm">All posts</Anchor>
      <Title order={1} my={6}>{post.title}</Title>
      <Dateline post={post} />
      {/* our own Markdown files from the repository, turned into HTML at build time */}
      <div dangerouslySetInnerHTML={{ __html: post.html }} />
    </article>
  );
}
