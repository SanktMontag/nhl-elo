import { ActionIcon, AppShell, Burger, Divider, Group, NavLink, Text, Tooltip, useComputedColorScheme, useMantineColorScheme } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { IconArrowsLeftRight, IconBook, IconScale, IconBrandBluesky, IconBrandInstagram, IconBrandReddit, IconBrandThreads, IconBrandX, IconCalendar, IconCrystalBall, IconTarget, IconChartBar, IconTrophy, IconInfoCircle, IconMoon, IconQuote, IconShield, IconSun, IconUsers } from "@tabler/icons-react";
import { Link, Route, Routes, useLocation } from "react-router";
import { Anchor } from "@mantine/core";
import { lazy, Suspense, useEffect } from "react";
import { useMeta } from "./data";
import { niceDate, useConfidence } from "./format";
import { Loading } from "./components/States";
import { useRouteTitle } from "./lib/usePageTitle";

const Overview = lazy(() => import("./pages/Overview"));
const Skaters = lazy(() => import("./pages/Skaters"));
const Goalies = lazy(() => import("./pages/Goalies"));
const Player = lazy(() => import("./pages/Player"));
const Teams = lazy(() => import("./pages/Teams"));
const Team = lazy(() => import("./pages/Team"));
const Compare = lazy(() => import("./pages/Compare"));
const Outlook = lazy(() => import("./pages/Outlook"));
const Games = lazy(() => import("./pages/Games"));
const Game = lazy(() => import("./pages/Game"));
const Accuracy = lazy(() => import("./pages/Accuracy"));
const SOCIAL = [
  { href: "https://x.com/greyareahockey", label: "X", icon: IconBrandX },
  { href: "https://bsky.app/profile/greyareahockey.com", label: "Bluesky", icon: IconBrandBluesky },
  { href: "https://www.instagram.com/greyareahockey", label: "Instagram", icon: IconBrandInstagram },
  { href: "https://www.threads.com/@greyareahockey", label: "Threads", icon: IconBrandThreads },
  { href: "https://www.reddit.com/user/greyareahockey", label: "Reddit", icon: IconBrandReddit },
];

/** Search engines get one address per page: greyareahockey.com plus the path (index.html carries the homepage's). */
function useCanonical(pathname: string) {
  useEffect(() => {
    const link = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (link) link.href = `https://greyareahockey.com${pathname === "/" ? "/" : pathname}`;
  }, [pathname]);
}

const About = lazy(() => import("./pages/About"));
const Model = lazy(() => import("./pages/Model"));
const CompareModels = lazy(() => import("./pages/CompareModels"));
const Credits = lazy(() => import("./pages/Credits"));
const Posts = lazy(() => import("./pages/Posts"));
const NotFound = lazy(() => import("./pages/NotFound"));

const NAV = [
  { to: "/", label: "Overview", icon: IconChartBar },
  { to: "/skaters", label: "Skaters", icon: IconUsers },
  { to: "/goalies", label: "Goalies", icon: IconShield },
  { to: "/teams", label: "Teams", icon: IconTrophy },
  { to: "/games", label: "Games", icon: IconCalendar },
  { to: "/outlook", label: "Season outlook", icon: IconCrystalBall },
  { to: "/compare", label: "Compare", icon: IconArrowsLeftRight },
  { to: "/about", label: "About the numbers", icon: IconInfoCircle },
  { to: "/accuracy", label: "Model accuracy", icon: IconTarget },
  { to: "/model", label: "How the model works", icon: IconBook },
  { to: "/compare-models", label: "How we compare", icon: IconScale },
  { to: "/credits", label: "Credits & sources", icon: IconQuote },
];

/** Titles by route (see useRouteTitle). Like the router, ignores letter case and a trailing slash. */
function pageName(pathname: string): string | undefined {
  const path = pathname.toLowerCase().replace(/\/+$/, "");
  if (!path) return undefined;
  const detail = /^\/(player|game|teams)\/[^/]+$/.exec(path);
  if (detail) return { player: "Player", game: "Game", teams: "Team" }[detail[1] as "player" | "game" | "teams"];
  if (path === "/posts") return "Posts";
  return NAV.find((n) => n.to === path)?.label ?? "Page not found";
}

/** The neutral-zone mark: two blue lines, the grey zone between them, the red centre line. */
function Mark() {
  return (
    <svg className="mark" width="32" height="20" viewBox="0 0 64 40" aria-hidden="true">
      <rect x="1.5" y="1.5" width="61" height="37" rx="9" fill="#262a2f" stroke="#e8ecef" strokeWidth="3" />
      <rect x="19" y="3" width="26" height="34" fill="#4a5159" />
      <rect x="14" y="3" width="5" height="34" fill="#5b8def" />
      <rect x="45" y="3" width="5" height="34" fill="#5b8def" />
      <rect x="31" y="3" width="2" height="34" fill="#e5484d" />
    </svg>
  );
}

function ThemeToggle() {
  const { setColorScheme } = useMantineColorScheme();
  const scheme = useComputedColorScheme("light", { getInitialValueInEffect: true });
  const next = scheme === "dark" ? "light" : "dark";
  return (
    <Tooltip label={`Switch to ${next} mode`}>
      <ActionIcon variant="subtle" color="gray.0" size="lg" aria-label={`Switch to ${next} mode`}
        onClick={() => setColorScheme(next)}>
        {scheme === "dark" ? <IconSun size={18} /> : <IconMoon size={18} />}
      </ActionIcon>
    </Tooltip>
  );
}

export default function App() {
  const [opened, { toggle, close }] = useDisclosure();
  const { pathname } = useLocation();
  useCanonical(pathname);
  useRouteTitle(pageName(pathname));
  const meta = useMeta();
  useConfidence();   // re-render every page when the reader changes the confidence level
  useEffect(close, [pathname]);   // a tap on a nav item closes the menu on phones

  return (
    <AppShell header={{ height: 52 }} navbar={{ width: 220, breakpoint: "sm", collapsed: { mobile: !opened } }}
      padding={{ base: "sm", sm: "lg" }}>
      <AppShell.Header className="topbar">
        <Group h="100%" px="md" justify="space-between" wrap="nowrap">
          <Group gap="sm" wrap="nowrap">
            <Burger opened={opened} onClick={toggle} hiddenFrom="sm" size="sm" color="#f2f5f9" aria-label="Menu" />
            <Link to="/" className="wordmark">
              <Mark />
              <span>Grey <span className="area">Area</span></span>
            </Link>
          </Group>
          <Group gap="md" wrap="nowrap">
            {meta.data && (
              <Text size="xs" c="gray.4" visibleFrom="xs">Games through {niceDate(meta.data.last_game)}</Text>
            )}
            <ThemeToggle />
          </Group>
        </Group>
      </AppShell.Header>

      <AppShell.Navbar p="xs">
        {NAV.slice(0, 7).map(({ to, label, icon: Icon }) => (
          <NavLink key={to} component={Link} to={to} label={label} leftSection={<Icon size={18} stroke={1.6} />}
            active={to === "/" ? pathname === "/" : pathname.startsWith(to)} />
        ))}
        <Divider my="xs" />
        {NAV.slice(7).map(({ to, label, icon: Icon }) => (
          <NavLink key={to} component={Link} to={to} label={label} leftSection={<Icon size={18} stroke={1.6} />}
            active={pathname.startsWith(to)} />
        ))}
        <Group gap={10} px="sm" mt="auto" pb={6}>
          {SOCIAL.map(({ href, label, icon: Icon }) => (
            <Anchor key={label} href={href} target="_blank" rel="noopener noreferrer" aria-label={`Grey Area on ${label}`} title={label} c="dimmed">
              <Icon size={18} stroke={1.6} />
            </Anchor>
          ))}
        </Group>
        <Text size="xs" c="dimmed" px="sm" pb="xs">
          Built with AI assistance from the author's original ELO model. <Anchor component={Link} to="/credits" size="xs">Details</Anchor>
          <br />Not affiliated with or endorsed by the NHL or its teams.
        </Text>
      </AppShell.Navbar>

      <AppShell.Main>
        <Suspense fallback={<Loading />}>
        <Routes>
          <Route path="/" element={<Overview />} />
          <Route path="/skaters" element={<Skaters />} />
          <Route path="/goalies" element={<Goalies />} />
          <Route path="/player/:id" element={<Player />} />
          <Route path="/teams" element={<Teams />} />
          <Route path="/teams/:code" element={<Team />} />
          <Route path="/compare" element={<Compare />} />
          <Route path="/outlook" element={<Outlook />} />
          <Route path="/games" element={<Games />} />
          <Route path="/game/:id" element={<Game />} />
          <Route path="/accuracy" element={<Accuracy />} />
          <Route path="/about" element={<About />} />
          <Route path="/model" element={<Model />} />
          <Route path="/compare-models" element={<CompareModels />} />
          <Route path="/credits" element={<Credits />} />
          <Route path="/posts" element={<Posts />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
        </Suspense>
        {/* The sidebar's copy of this line is behind the menu on phones; every page needs it on screen. */}
        <Text size="xs" c="dimmed" mt="xl" hiddenFrom="sm">Not affiliated with or endorsed by the NHL or its teams.</Text>
      </AppShell.Main>
    </AppShell>
  );
}
