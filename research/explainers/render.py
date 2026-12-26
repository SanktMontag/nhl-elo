"""Draws the explainer films. See README.md.

    python research/explainers/render.py                 # check the numbers and draw every cover, no video
    python research/explainers/render.py --reels         # 1080 x 1920 for Instagram, into build/
    python research/explainers/render.py --site          # 720 x 900, light and dark, into web/public/explainers/
    python research/explainers/render.py --posts         # the 1080 x 1920 videos offered on /posts, into web/public/explainers/reels/
    python research/explainers/render.py --cards         # post cards and link previews, into web/public/explainers/cards/
    python research/explainers/render.py --site xg elo   # only these films
"""
import argparse, os, shutil, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
from facts import BUILD, DAY, ROOT

HERE = os.path.dirname(os.path.abspath(__file__))
SITE = ROOT / "web/public/explainers"
FILES = {"intro": "intro", "xg": "xg", "impact": "impact", "talent": "talent", "finishing": "finishing", "gsax": "gsax", "xgf": "xgf-pct", "rel": "rel-xgf-pct",
         "call": "calling-a-game", "breakdown": "player-breakdown", "elo": "elo", "pelo": "player-elo", "shape": "team-shape", "odds": "season-odds", "roles": "player-roles"}


def film(name, env, *args):
    r = subprocess.run([sys.executable, f"{name}.py", *args], cwd=HERE, env={**os.environ, **env}, capture_output=True, text=True)
    if r.returncode:
        return f"{name}: {r.stderr.strip().splitlines()[-1]}"


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("films", nargs="*", metavar="film", help=", ".join(FILES))
    a.add_argument("--reels", action="store_true")
    a.add_argument("--site", action="store_true")
    a.add_argument("--cards", action="store_true")
    a.add_argument("--posts", action="store_true")
    o = a.parse_args()
    names = o.films or list(FILES)
    if bad := set(names) - set(FILES):
        a.error(f"unknown film: {', '.join(bad)}")
    if not subprocess.run(["fc-list", "Barlow Semi Condensed"], capture_output=True, text=True).stdout:
        sys.exit("Install the fonts first: cp web/public/fonts/*.ttf ~/.fonts/ && fc-cache -f")
    BUILD.mkdir(exist_ok=True)
    subprocess.run(["node", "scripts/explainers-data.ts", str(BUILD / "data.json")], cwd=ROOT / "web", check=True)
    subprocess.run([sys.executable, "roles_data.py"], cwd=HERE, check=True)
    jobs = [(n, {"TALL": "1", "SITE": ""}, "still", "0") for n in names]        # every film's checks run before any video is drawn
    with ThreadPoolExecutor(os.cpu_count()) as ex:
        if bad := [e for e in ex.map(lambda j: film(*j), jobs) if e]:
            sys.exit("\n".join(bad))
        print(f"{len(names)} films match the numbers through {DAY}")
        jobs = [(n, {"TALL": "1", "SITE": ""}) for n in names if o.reels or o.posts] + [(n, {"TALL": "", "SITE": s}) for n in names if o.site for s in ("light", "dark")]
        if bad := [e for e in ex.map(lambda j: film(*j), jobs) if e]:
            sys.exit("\n".join(bad))
    if o.posts:   # the reels again, smaller: the app they are posted to compresses them anyway
        (SITE / "reels").mkdir(parents=True, exist_ok=True)
        for n in names:
            subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", BUILD / f"{n}_tall.mp4", "-c:v", "libx264", "-crf", "26", "-preset", "slow", "-pix_fmt", "yuv420p",
                            "-movflags", "+faststart", SITE / "reels" / f"{FILES[n]}.mp4"], check=True)
    if o.cards:
        if bad := [e for e in map(lambda n: film(n, {"TALL": "", "SITE": ""}, "card"), names) if e]:
            sys.exit("\n".join(bad))
        (SITE / "cards").mkdir(parents=True, exist_ok=True)
        for n in names:
            for shape in ("portrait", "landscape"):
                shutil.copy(BUILD / "cards" / f"{n}-{shape}.png", SITE / "cards" / f"{FILES[n]}-{shape}.png")
    for n in names if o.site else []:
        for s in ("light", "dark"):
            to = SITE / f"{FILES[n]}-{s}"
            shutil.copy(BUILD / f"{n}_{s}.mp4", f"{to}.mp4")
            subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", f"{to}.mp4", "-frames:v", "1", "-vf", "scale=432:-1", "-q:v", "5", f"{to}.jpg"], check=True)


if __name__ == "__main__":
    main()
