"""Shared inputs for the desktop bundle and the static site."""
from pathlib import Path
import shutil

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "app" / "web"
SAMPLE = ROOT / "document" / "示例学习计划.md"
CONTENT = {
    "skins": ROOT / "app" / "resources" / "skins",
    "templates": ROOT / "app" / "resources" / "templates",
    "help": ROOT / "docs" / "help",
    "licenses": ROOT / "docs" / "licenses",
}


def copy_content(destination: Path) -> None:
    # The rest of document/ belongs to the user.
    (destination / "document").mkdir()
    shutil.copy2(SAMPLE, destination / "document" / SAMPLE.name)
    for name, source in CONTENT.items():
        shutil.copytree(source, destination / name)
