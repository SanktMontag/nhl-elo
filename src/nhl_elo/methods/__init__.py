"""Rating methods. Each is selected by name and configured by config/methods/<name>.toml."""

from __future__ import annotations

from ..config import deep_merge, load_method_config
from .base import Game, GameUpdate, Method
from .v1 import V1
from .v2 import V2

REGISTRY: dict[str, type[Method]] = {
    "v1": V1,
    "v2": V2,
}
# Old names still accepted (shared links, scripts). v2 was developed as the sandbox "v2-dev".
ALIASES = {"v2-dev": "v2"}


def resolve(name: str) -> str:
    return ALIASES.get(name, name)


def get_method(name: str, overrides: dict | None = None) -> Method:
    name = resolve(name)
    if name not in REGISTRY:
        raise KeyError(f"Unknown method {name!r}; choose from {sorted(REGISTRY)}")
    cfg = load_method_config(name)
    if overrides:
        cfg = deep_merge(cfg, overrides)
    return REGISTRY[name](cfg)


__all__ = ["Game", "GameUpdate", "Method", "ALIASES", "REGISTRY", "get_method", "resolve"]
