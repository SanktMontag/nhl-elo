"""Where the research pipeline reads and writes. Set ARCH_REPO (a checkout of the repo, default: the one this file sits in) and
ARCH_WORK (scratch space holding raw/, feat/, xg/; default /home/claude/work) to run it anywhere, e.g. in a GitHub Actions job."""
import os
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = Path(os.environ.get("ARCH_REPO", HERE.parents[2]))
WORK = Path(os.environ.get("ARCH_WORK", "/home/claude/work"))
