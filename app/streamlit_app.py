import sys
from pathlib import Path

import streamlit as st

# Resolve pages and the shared `data` module relative to this file, so the app
# also works when started through the repo-root streamlit.py (Streamlit Cloud).
APP_DIR = Path(__file__).resolve().parent
if str(APP_DIR) not in sys.path:
    sys.path.insert(0, str(APP_DIR))

st.set_page_config(page_title="NHL ELO", layout="wide")

# Streamlit Cloud pulls new code into a running app without restarting Python, so `data` can still be the module
# imported before the update (or another module named `data`). Load this directory's data.py afresh in that case.
import importlib  # noqa: E402

_data = sys.modules.get("data")
if _data is not None and (Path(getattr(_data, "__file__", None) or "") != APP_DIR / "data.py"
                          or not hasattr(_data, "model_picker")):
    del sys.modules["data"]
_data = importlib.import_module("data")
_data.model_picker()   # sidebar "Model" choice, shared by every page

pg = st.navigation([
    st.Page(APP_DIR / "pages" / "rankings.py", title="NHL ELO", icon=":material/line_axis:", default=True),
    st.Page(APP_DIR / "pages" / "outlook.py", title="Season Outlook", icon=":material/emoji_events:"),
    st.Page(APP_DIR / "pages" / "hindsight.py", title="Past Predictions", icon=":material/history:"),
    st.Page(APP_DIR / "pages" / "upcoming.py", title="Upcoming Games", icon=":material/event:"),
    st.Page(APP_DIR / "pages" / "teams.py", title="Franchise History", icon=":material/groups:"),
    st.Page(APP_DIR / "pages" / "about.py", title="What is ELO?", icon=":material/help:"),
])
pg.run()
