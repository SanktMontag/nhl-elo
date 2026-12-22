import { Alert, Button, Stack, Text } from "@mantine/core";
import { Component, type ReactNode } from "react";

/** Keeps the header and menu up when a page fails to load or crashes; moving to another page tries again. */
export class PageBoundary extends Component<{ pathname: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidUpdate(prev: { pathname: string }) {
    if (this.state.failed && prev.pathname !== this.props.pathname) this.setState({ failed: false });
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <Alert color="gray" variant="light" title="This page didn't load" maw={640}>
        <Stack gap="sm" align="flex-start">
          <Text size="sm">The site may have just been updated, or your connection dropped. Reloading usually fixes it.</Text>
          <Button variant="default" size="xs" onClick={() => window.location.reload()}>Reload</Button>
        </Stack>
      </Alert>
    );
  }
}
