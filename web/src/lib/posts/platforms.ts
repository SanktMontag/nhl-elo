// Where a post goes decides its image shape and how its caption is written.
//
//   X, Bluesky, Threads, Instagram: 4:5 portrait (1080×1350) — the tallest single image these feeds show uncropped,
//                                    so it takes the most room on a phone.
//   Discord:                        16:9 landscape (1200×675) — embeds are sized by width, a tall image gets scaled down.
//
// Captions are built from parts: lines in priority order (the first `must` always stay), plus a link. Each platform
// keeps as many lines as fit its limit, in their original order.

import { hashtags } from "./tags.ts";

export type Platform = "x" | "bluesky" | "threads" | "instagram" | "discord";
export type Format = "portrait" | "landscape";

export const PLATFORMS: { value: Platform; label: string; limit: number; format: Format; note: string }[] = [
  { value: "x", label: "X", limit: 280, format: "portrait", note: "280 characters; no link (X charges far more for posts with one)" },
  { value: "bluesky", label: "Bluesky", limit: 300, format: "portrait", note: "300 characters" },
  { value: "threads", label: "Threads", limit: 500, format: "portrait", note: "500 characters" },
  { value: "instagram", label: "Instagram", limit: 2200, format: "portrait", note: "links in captions aren't clickable: point to the bio" },
  { value: "discord", label: "Discord", limit: 2000, format: "landscape", note: "markdown; the link is wrapped in < > so Discord doesn't add a preview" },
];
export const platformInfo = (p: Platform) => PLATFORMS.find((x) => x.value === p)!;

export interface CaptionParts {
  /** In the order they read; earlier lines win when space runs out. */
  lines: string[];
  /** How many leading lines are always kept (default 1). */
  must?: number;
  /** Site path or URL without the scheme, e.g. "greyareahockey.com/games". */
  link?: string;
  /** The team the post is about (its tag is used on every platform that takes one). */
  team?: string;
  /** Which league's tags to use (NHL when unset). */
  league?: "pwhl";
  /** Other teams in the post; X (up to two tags, lead first) and Instagram tag these. */
  teams?: string[];
  /**
   * A line the person adds by hand on /posts. It always stays (before the optional lines, and ahead of the tags),
   * so a platform drops data lines to make room for it, never the other way round. "lead" opens the caption,
   * "sign" closes it (before the tags). On Discord a lead-in goes under the bold first line.
   */
  hook?: { text: string; at: "lead" | "sign" };
}

/** X's weighted length: most Latin text and common punctuation counts 1, other characters 2, any URL 23. */
export function xLength(s: string): number {
  let n = 0;
  const urls = s.match(/(https?:\/\/)?[a-z0-9-]+(\.[a-z0-9-]+)*\.(com|org|net|io|hockey|dev)(\/\S*)?/gi) ?? [];
  let rest = s;
  for (const u of urls) { rest = rest.replace(u, ""); n += 23; }
  for (const ch of rest) {
    const c = ch.codePointAt(0)!;
    n += c <= 4351 || (c >= 8192 && c <= 8205) || (c >= 8208 && c <= 8223) || (c >= 8242 && c <= 8247) ? 1 : 2;
  }
  return n;
}

export const captionLength = (s: string, p: Platform) => (p === "x" ? xLength(s) : [...s].length);

function render(lines: string[], link: string | undefined, tags: string[], p: Platform): string {
  const tagLine = tags.join(" ");
  if (p === "discord") {
    const [head, ...rest] = lines;
    return [`**${head}**`, ...rest.map((l) => `- ${l}`), link ? `<https://${link}>` : ""].filter(Boolean).join("\n");
  }
  if (p === "instagram") return [...lines, "", link ? "Full numbers at greyareahockey.com (link in bio)." : "", tagLine].join("\n").trim();
  return [...lines, p === "x" ? "" : link ?? "", tagLine].filter(Boolean).join("\n");
}

export function formatCaption(parts: CaptionParts, p: Platform): string {
  const limit = platformInfo(p).limit;
  const base = parts.lines.filter(Boolean);
  const must = Math.min(parts.must ?? 1, base.length);
  const items = base.map((text, i) => ({ text, force: i < must }));
  const hook = parts.hook?.text.trim();
  if (hook) {
    const item = { text: hook, force: true };
    if (parts.hook!.at === "sign") items.push(item);
    else items.splice(p === "discord" ? Math.min(1, items.length) : 0, 0, item);
  }
  const keep = items.map((it) => it.force);
  const tags = hashtags(p, parts.team, parts.teams, parts.league);
  const draft = () => render(items.filter((_, j) => keep[j]).map((it) => it.text), parts.link, tags, p);
  // Tags take their room first (they are how a post is found), but never push out a line that must stay.
  while (tags.length && captionLength(draft(), p) > limit) tags.pop();
  items.forEach((it, i) => {
    if (it.force) return;
    keep[i] = true;
    if (captionLength(draft(), p) > limit) keep[i] = false;
  });
  return draft();
}

export const allCaptions = (parts: CaptionParts) =>
  Object.fromEntries(PLATFORMS.map((x) => [x.value, formatCaption(parts, x.value)])) as Record<Platform, string>;
