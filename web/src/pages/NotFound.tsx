import { Anchor, Stack, Text, Title } from "@mantine/core";
import { Link } from "react-router";

export default function NotFound() {
  return (
    <Stack gap="sm">
      <Title order={1}>Page not found</Title>
      <Text>Nothing lives at this address. <Anchor component={Link} to="/">Go to the overview</Anchor>.</Text>
    </Stack>
  );
}
