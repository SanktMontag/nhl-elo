import { createTheme, type MantineColorsTuple } from "@mantine/core";

// Blue line: the accent, and "better than average" on rating scales. Red line (in app.css) is only "worse".
const rink: MantineColorsTuple = [
  "#EAF1FD", "#D3E1FA", "#A6C2F4", "#76A1EE", "#4E85E8", "#3573E4", "#1D5FD1", "#164CAB", "#103B86", "#0A2961",
];
// Dark mode surfaces: graphite, a neutral grey (deliberately not navy). Body is dark[7].
const dark: MantineColorsTuple = [
  "#E8ECEF", "#C3CAD0", "#9AA3AB", "#6F7880", "#4A5159", "#34393F", "#262A2F", "#1C1F23", "#16181B", "#0F1113",
];

export const theme = createTheme({
  primaryColor: "rink",
  primaryShade: { light: 6, dark: 4 },
  colors: { rink, dark },
  fontFamily: "Barlow, system-ui, sans-serif",
  headings: {
    fontFamily: "'Barlow Semi Condensed', Barlow, system-ui, sans-serif",
    fontWeight: "600",
    sizes: {
      h1: { fontSize: "1.75rem", lineHeight: "1.2" },
      h2: { fontSize: "1.25rem", lineHeight: "1.3" },
      h3: { fontSize: "1rem", lineHeight: "1.35" },
    },
  },
  fontSizes: { xs: "0.75rem", sm: "0.8125rem", md: "0.9375rem", lg: "1.0625rem", xl: "1.25rem" },
  defaultRadius: "sm",
  cursorType: "pointer",
});
