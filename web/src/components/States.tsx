import { Alert, Center, Loader } from "@mantine/core";

export function Loading() {
  return <Center h={200}><Loader size="sm" /></Center>;
}

export function LoadError({ message }: { message: string }) {
  return (
    <Alert color="red" variant="light" title="This data didn't load" maw={640}>
      {message} Reload the page to try again; if it keeps failing, the last nightly update may not have published it.
    </Alert>
  );
}
