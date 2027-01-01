import { ActionIcon, AppShell, Burger, Divider, Group, NavLink, Popover, SegmentedControl, Text, Tooltip, UnstyledButton, useComputedColorScheme, useMantineColorScheme } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { IconArrowsLeftRight, IconBook, IconScale, IconBrandBluesky, IconBrandInstagram, IconBrandReddit, IconBrandThreads, IconBrandX, IconCalendar, IconCrystalBall, IconTarget, IconChartBar, IconTrophy, IconInfoCircle, IconMoon, IconQuote, IconShield, IconSun, IconUsers, IconUserStar } from "@tabler/icons-react";
import { Link, Route, Routes, useLocation, useNavigate } from "react-router";
import { Anchor } from "@mantine/core";
import { Suspense, useEffect } from "react";
import { useMeta } from "./data";
import { niceDate, useConfidence } from "./format";
import { LEVELS, setLevel, type Level } from "./lib/confidence";
import { Loading } from "./components/States";
import { PageBoundary } from "./components/PageBoundary";
import { homePath, LANDING_PATHS } from "./lib/landing";
import { lazyPage } from "./lib/lazyPage";
import { MODEL_SECTIONS } from "./lib/modelSections";
import { useRouteTitle } from "./lib/usePageTitle";
import { usePwhl } from "./lib/pwhl";

const Overview = lazyPage(() => import("./pages/Overview"));
const Skaters = lazyPage(() => import("./pages/Skaters"));
const Goalies = lazyPage(() => import("./pages/Goalies"));
const Player = lazyPage(() => import("./pages/Player"));
const Teams = lazyPage(() => import("./pages/Teams"));
const Team = lazyPage(() => import("./pages/Team"));
const Coaches = lazyPage(() => import("./pages/Coaches"));
const Coach = lazyPage(() => import("./pages/Coach"));
const Compare = lazyPage(() => import("./pages/Compare"));
const Outlook = lazyPage(() => import("./pages/Outlook"));
const Games = lazyPage(() => import("./pages/Games"));
const Game = lazyPage(() => import("./pages/Game"));
const Accuracy = lazyPage(() => import("./pages/Accuracy"));
const PwhlOverview = lazyPage(() => import("./pages/PwhlHome").then((m) => ({ default: m.PwhlOverview })));
const PwhlSkaters = lazyPage(() => import("./pages/PwhlSkaters").then((m) => ({ default: m.PwhlSkaters })));
const PwhlGoalies = lazyPage(() => import("./pages/PwhlGoalies").then((m) => ({ default: m.PwhlGoalies })));
const PwhlTeams = lazyPage(() => import("./pages/PwhlTeams").then((m) => ({ default: m.PwhlTeams })));
const PwhlGames = lazyPage(() => import("./pages/PwhlHome").then((m) => ({ default: m.PwhlGames })));
const PwhlAccuracy = lazyPage(() => import("./pages/Pwhl").then((m) => ({ default: m.PwhlAccuracy })));
const PwhlAbout = lazyPage(() => import("./pages/Pwhl").then((m) => ({ default: m.PwhlAbout })));
const PwhlModel = lazyPage(() => import("./pages/Pwhl").then((m) => ({ default: m.PwhlModel })));
const PwhlTeamPage = lazyPage(() => import("./pages/PwhlDetail").then((m) => ({ default: m.PwhlTeamPage })));
const PwhlPlayerPage = lazyPage(() => import("./pages/PwhlPlayer").then((m) => ({ default: m.PwhlPlayerPage })));
const PwhlGamePage = lazyPage(() => import("./pages/PwhlDetail").then((m) => ({ default: m.PwhlGamePage })));
const PwhlOutlook = lazyPage(() => import("./pages/PwhlOutlook").then((m) => ({ default: m.PwhlOutlook })));
const PwhlCompare = lazyPage(() => import("./pages/PwhlCompare").then((m) => ({ default: m.PwhlCompare })));
const PwhlCredits = lazyPage(() => import("./pages/PwhlDetail").then((m) => ({ default: m.PwhlCredits })));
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

const About = lazyPage(() => import("./pages/About"));
const Model = lazyPage(() => import("./pages/Model"));
const CompareModels = lazyPage(() => import("./pages/CompareModels"));
const Credits = lazyPage(() => import("./pages/Credits"));
const Posts = lazyPage(() => import("./pages/Posts"));
const NotFound = lazyPage(() => import("./pages/NotFound"));

const NAV = [
  { to: "/", label: "Overview", icon: IconChartBar },
  { to: "/skaters", label: "Skaters", icon: IconUsers },
  { to: "/goalies", label: "Goalies", icon: IconShield },
  { to: "/teams", label: "Teams", icon: IconTrophy },
  { to: "/coaches", label: "Coaches", icon: IconUserStar },
  { to: "/games", label: "Games", icon: IconCalendar },
  { to: "/outlook", label: "Season outlook", icon: IconCrystalBall },
  { to: "/compare", label: "Compare", icon: IconArrowsLeftRight },
  { to: "/about", label: "About the numbers", icon: IconInfoCircle },
  { to: "/accuracy", label: "Model accuracy", icon: IconTarget },
  { to: "/model", label: "How the model works", icon: IconBook },
  { to: "/compare-models", label: "How we compare", icon: IconScale },
  { to: "/credits", label: "Credits & sources", icon: IconQuote },
];

const LAST_MAIN = "/compare";   // the last item above the divider, on both sides

// The PWHL side mirrors the NHL menu, page for page, where it has the page.
const PWHL_PATHS = ["/", "/skaters", "/goalies", "/teams", "/games", "/outlook", "/compare", "/accuracy", "/about", "/model", "/credits"];
const PWHL_NAV = NAV.filter((n) => PWHL_PATHS.includes(n.to)).map((n) => ({ ...n, to: n.to === "/" ? "/pwhl" : `/pwhl${n.to}` }));
const isPwhl = (path: string) => /^\/pwhl(\/|$)/i.test(path);

/** Switch league and stay on the same page when the other side has it. */
function LeagueSwitch({ pathname }: { pathname: string }) {
  const go = useNavigate();
  const pwhl = isPwhl(pathname);
  const to = (league: string) => {
    const page = (pwhl ? pathname.slice(5) : pathname).replace(/\/+$/, "") || "/";
    const same = PWHL_PATHS.includes(page) ? page : "/";
    go(league === "pwhl" ? (same === "/" ? "/pwhl" : `/pwhl${same}`) : same);
  };
  return <SegmentedControl size="xs" aria-label="League" value={pwhl ? "pwhl" : "nhl"} onChange={to}
    data={[{ value: "nhl", label: "NHL" }, { value: "pwhl", label: "PWHL" }]} />;
}

/** Titles by route (see useRouteTitle). Like the router, ignores letter case and a trailing slash. */
function pageName(pathname: string): string | undefined {
  const path = pathname.toLowerCase().replace(/\/+$/, "");
  if (!path) return undefined;
  const women = /^\/pwhl\/(player|game|teams)\/[^/]+$/.exec(path);
  if (women) return `PWHL ${{ player: "Player", game: "Game", teams: "Team" }[women[1] as "player" | "game" | "teams"]}`;
  if (isPwhl(path)) return `PWHL ${PWHL_NAV.find((n) => n.to === path)?.label ?? "Page not found"}`;
  const detail = /^\/(player|game|teams|coach)\/[^/]+$/.exec(path);
  if (detail) return { player: "Player", game: "Game", teams: "Team", coach: "Coach" }[detail[1] as "player" | "game" | "teams" | "coach"];
  if (path === "/posts") return "Posts";
  if (path.startsWith("/model/")) return MODEL_SECTIONS.find((s) => path === `/model/${s.id}`)?.title ?? "How the model works";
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

/** How often a truly average player would still show blue or red by chance, at each level. */
const FALSE_ALARM: Record<Level, string> = { 50: "1 in 2", 68: "about 1 in 3", 80: "1 in 5", 90: "1 in 10", 95: "1 in 20" };

/** The confidence level for every range and colour on the site, always in the top bar like the light/dark switch. */
function ConfidenceButton() {
  const level = useConfidence();
  return (
    <Popover width={250} position="bottom-end" withArrow shadow="md">
      <Popover.Target>
        <UnstyledButton className="conf-button" aria-label={`Ranges and colours at ${level}% confidence: change`}>{level}%</UnstyledButton>
      </Popover.Target>
      <Popover.Dropdown>
        <Text size="sm" fw={600}>Ranges and colours</Text>
        <Text size="xs" c="dimmed" mb={8}>How sure we need to be before something is blue or red. Applies to every page.</Text>
        <SegmentedControl fullWidth size="xs" value={String(level)} onChange={(v) => setLevel(Number(v) as Level)} color="dark"
          data={LEVELS.map((l) => ({ value: String(l), label: `${l}%` }))} aria-label="Confidence level" />
        <Text size="xs" mt={8}>At {level}%, an average player still shows blue or red by chance {FALSE_ALARM[level]} times. 90% is the default.</Text>
      </Popover.Dropdown>
    </Popover>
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
  const pathname = homePath(useLocation().pathname);   // /x, /ig… are the home page under another address
  useCanonical(pathname);
  useRouteTitle(pageName(pathname));
  const meta = useMeta();
  const women = usePwhl();   // no data file, no switch: the PWHL side stays out of sight
  const pwhl = isPwhl(pathname);
  const nav = pwhl ? PWHL_NAV : NAV;
  const main = nav.findIndex((n) => n.to.endsWith(LAST_MAIN)) + 1;
  const through = pwhl ? women.data?.through : meta.data?.last_game;
  const disclaimer = pwhl ? "Unofficial. Not affiliated with or endorsed by the PWHL or its teams." : "Not affiliated with or endorsed by the NHL or its teams.";
  useConfidence();   // re-render every page when the reader changes the confidence level
  useEffect(close, [pathname]);   // a tap on a nav item closes the menu on phones

  return (
    <AppShell header={{ height: 52 }} navbar={{ width: 220, breakpoint: "sm", collapsed: { mobile: !opened } }}
      padding={{ base: "sm", sm: "lg" }}>
      <AppShell.Header className="topbar">
        <Group h="100%" px="md" justify="space-between" wrap="nowrap" className="topbar-row">
          <Group gap="sm" wrap="nowrap" className="topbar-left">
            <Burger opened={opened} onClick={toggle} hiddenFrom="sm" size="sm" color="#f2f5f9" aria-label="Menu" />
            <Link to={pwhl ? "/pwhl" : "/"} className="wordmark">
              <Mark />
              <span>Grey <span className="area">Area</span></span>
            </Link>
          </Group>
          <Group gap="md" wrap="nowrap" className="topbar-right">
            {through && (
              <Text size="xs" c="gray.4" visibleFrom="sm">Games through {niceDate(through)}</Text>
            )}
            {women.data && <LeagueSwitch pathname={pathname} />}
            <ConfidenceButton />
            <ThemeToggle />
          </Group>
        </Group>
      </AppShell.Header>

      <AppShell.Navbar p="xs">
        {nav.slice(0, main).map(({ to, label, icon: Icon }) => (
          <NavLink key={to} component={Link} to={to} label={label} leftSection={<Icon size={18} stroke={1.6} />}
            active={to === "/" || to === "/pwhl" ? pathname === to : pathname.startsWith(to) || (to === "/coaches" && pathname.startsWith("/coach/"))} />
        ))}
        <Divider my="xs" />
        {nav.slice(main).map(({ to, label, icon: Icon }) => (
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
          Blue or red when it's clear. Grey when it isn't. <Anchor component={Link} to="/about" size="xs">How we show numbers</Anchor>
          <br />Built with AI assistance from the author's original ELO model. <Anchor component={Link} to="/credits" size="xs">Details</Anchor>
          <br />{disclaimer}
        </Text>
      </AppShell.Navbar>

      <AppShell.Main>
        <PageBoundary pathname={pathname}><Suspense fallback={<Loading />}>
        <Routes>
          <Route path="/" element={<Overview />} />
          {LANDING_PATHS.map((p) => <Route key={p} path={p} element={<Overview />} />)}
          <Route path="/skaters" element={<Skaters />} />
          <Route path="/goalies" element={<Goalies />} />
          <Route path="/player/:id" element={<Player />} />
          <Route path="/teams" element={<Teams />} />
          <Route path="/teams/:code" element={<Team />} />
          <Route path="/coaches" element={<Coaches />} />
          <Route path="/coach/:slug" element={<Coach />} />
          <Route path="/compare" element={<Compare />} />
          <Route path="/outlook" element={<Outlook />} />
          <Route path="/games" element={<Games />} />
          <Route path="/game/:id" element={<Game />} />
          <Route path="/accuracy" element={<Accuracy />} />
          <Route path="/about" element={<About />} />
          <Route path="/model/:section?" element={<Model />} />
          <Route path="/compare-models" element={<CompareModels />} />
          <Route path="/credits" element={<Credits />} />
          <Route path="/posts" element={<Posts />} />
          <Route path="/pwhl" element={<PwhlOverview />} />
          <Route path="/pwhl/skaters" element={<PwhlSkaters />} />
          <Route path="/pwhl/goalies" element={<PwhlGoalies />} />
          <Route path="/pwhl/teams" element={<PwhlTeams />} />
          <Route path="/pwhl/games" element={<PwhlGames />} />
          <Route path="/pwhl/accuracy" element={<PwhlAccuracy />} />
          <Route path="/pwhl/about" element={<PwhlAbout />} />
          <Route path="/pwhl/model" element={<PwhlModel />} />
          <Route path="/pwhl/teams/:code" element={<PwhlTeamPage />} />
          <Route path="/pwhl/player/:id" element={<PwhlPlayerPage />} />
          <Route path="/pwhl/game/:id" element={<PwhlGamePage />} />
          <Route path="/pwhl/outlook" element={<PwhlOutlook />} />
          <Route path="/pwhl/compare" element={<PwhlCompare />} />
          <Route path="/pwhl/credits" element={<PwhlCredits />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
        </Suspense></PageBoundary>
        {/* The sidebar's copy of this line is behind the menu on phones; every page needs it on screen. */}
        <Text size="xs" c="dimmed" mt="xl" hiddenFrom="sm">{disclaimer}</Text>
      </AppShell.Main>
    </AppShell>
  );
}
