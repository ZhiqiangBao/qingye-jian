"""Shared inputs for the desktop bundle and the static site."""
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "app" / "web"


def copy_content(destination: Path) -> None:
    for name in ("help", "licenses"):
        source = ROOT / "docs" / name
        shutil.copytree(source, destination / name)
