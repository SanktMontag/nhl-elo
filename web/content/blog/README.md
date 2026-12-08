# Blog posts

One Markdown file per post; the file name is the address (`elo-basics.md` -> `/blog/elo-basics`).

    ---
    title: Post title
    summary: One line for the list page
    date: 2026-12-08
    draft: true
    ---

- **Edit:** on GitHub (pencil icon), or in Pages CMS (https://app.pagescms.org, settings in `.pages.yml`).
- **Preview drafts:** https://drafts.nhl-elo.pages.dev/blog, a couple of minutes after each save to `main`.
- **Publish:** set `draft: false` (a `date` is required). The live site updates a couple of minutes later.
- A post still containing `[YOUR NOTE` is never published to the live site, whatever `draft` says.
- Pictures go in `web/public/blog/` and are linked as `/blog/...`.
- This repository is public: drafts are not on the live site, but anyone can read the files and the preview.
