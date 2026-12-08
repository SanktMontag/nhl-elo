// Turns web/content/blog/*.md into public/data/blog.json. Drafts are left out unless BLOG_DRAFTS=1 (previews),
// so their text never ships with the live site. A broken post is skipped with a warning: it must not stop the
// nightly deploy.
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { marked } from "marked";
import { parse } from "yaml";

// Raw HTML in a post is shown as text, never run, and script links are dropped.
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
marked.use({
  renderer: { html: ({ text }) => esc(text) },
  walkTokens: (t) => { if ((t.type === "link" || t.type === "image") && /^\s*(javascript|data|vbscript):/i.test(t.href)) t.href = "#"; },
});

const web = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(web, "content", "blog");
const drafts = process.env.BLOG_DRAFTS === "1";
const posts = [];
for (const file of existsSync(src) ? readdirSync(src) : []) {
  if (!file.endsWith(".md") || file === "README.md") continue;
  try {
    const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(readFileSync(join(src, file), "utf8"));
    if (!m) throw new Error("no front matter");
    const head = parse(m[1]) ?? {};
    const body = String(head.body ?? m[2]);
    const given = head.date instanceof Date ? head.date.toISOString().slice(0, 10) : String(head.date ?? "").slice(0, 10);
    // a real YYYY-MM-DD day, or no date at all (which keeps the post a draft)
    const day = new Date(`${given}T12:00:00Z`);
    const date = !Number.isNaN(day.getTime()) && day.toISOString().slice(0, 10) === given ? given : "";
    const unfinished = body.includes("[YOUR NOTE");
    const draft = head.draft !== false || unfinished || !date;   // only an explicit `draft: false` publishes
    if (head.draft === false && draft) console.warn(`blog: ${file} not published (needs a date and no [YOUR NOTE])`);
    if (draft && !drafts) continue;
    const slug = file.slice(0, -3).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    if (posts.some((x) => x.slug === slug)) throw new Error(`another post already uses /blog/${slug}`);
    // wide tables scroll inside their own box instead of widening the page
    const html = marked.parse(body).replace(/<table>/g, '<div class="blog-table"><table>').replace(/<\/table>/g, "</table></div>");
    posts.push({ slug, title: String(head.title ?? slug), summary: String(head.summary ?? ""), date, draft, html });
  } catch (e) {
    console.warn(`blog: skipped ${file}: ${e.message}`);
  }
}
posts.sort((a, b) => b.date.localeCompare(a.date));
writeFileSync(join(web, "public", "data", "blog.json"), JSON.stringify(posts));
console.log(`blog: ${posts.length} posts${drafts ? " (drafts included)" : ""}`);
