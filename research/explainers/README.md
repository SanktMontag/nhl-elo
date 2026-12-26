# Explainer films

Draws the 14 short, silent videos on How the model works, the pinned-post intro (`intro.py`), and their Instagram versions. Run by hand; the nightly job doesn't touch them.

## Redraw with fresh numbers

```
pip install cairocffi numpy pandas          # also needs ffmpeg and node, and `npm ci` in web/
cp web/public/fonts/*.ttf ~/.fonts/ && fc-cache -f
python research/explainers/render.py                    # checks the numbers, draws covers only
python research/explainers/render.py --site --reels --cards --posts     # everything; a few minutes
```

- `--site` writes 720 x 900 light and dark files to `web/public/explainers/`. A full set adds about 15 MB to the repo, so redraw only the films that need it, e.g. `--site odds elo shape`.
- `--reels` writes 1080 x 1920 files to `build/` (not committed). Text stays clear of Instagram's top and bottom controls.
- `--posts` writes smaller 1080 x 1920 files to `web/public/explainers/reels/`, which /posts offers for Instagram; the other platforms get the 4:5 site file.
- `--cards` writes the post cards (1080 x 1350, and 1200 x 630 for Discord and link previews) to `web/public/explainers/cards/`. They show in the Explainers group on /posts, are never on the schedule, and the wide ones are the preview picture for `/model/<section>` links.
- After a site redraw, update the matching text in `web/src/lib/explainers.ts` ("What the video shows") and the captions in `web/src/lib/posts/explainerPosts.ts`: both repeat some numbers.

## How it works

- One file per film (`xg.py`, `elo.py`, ...): `draw(g, t)` paints the frame at second `t`. `lib.py` has the palette, helpers and opening covers.
- `facts.py` reads the nightly files. Player and team numbers, their colours and the "through" date all come from there.
- Films say things in words too ("clearly above average"). `check()` stops the redraw if the numbers no longer agree.
- `web/scripts/explainers-data.ts` gets the player breakdown and team shapes from the site's own code, so they match the cards.
- One still: `TALL=1 python elo.py still 12.5` writes it to `build/`.

## Fixed on purpose

- The example games: Flyers at Jets on Dec 8, 2026, Hofer's Nov 27 and Dec 2 starts, and Ottawa in Montréal on Dec 6. They need this season's shot files, so pick new ones next season.
- xG by spot (0.02, 0.07, 0.15), the hot-year test (1.47 to 1.12) and scenes marked as examples or illustrations.

## House rules

- Blue and red only when a range is clear; raw xGF% and Rel xGF% stay in ink.
- Don't use a star as the grey, "can't tell yet" example.
- The first frame has to say what the video is: Discord, X and iMessage show it as the preview.
