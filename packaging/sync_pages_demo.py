"""Build the static demo using the same client as the desktop bundle."""

from __future__ import annotations

import json
import shutil
from pathlib import Path

from assets import ROOT, WEB, copy_content

DOCS = ROOT / "build" / "pages"


def patch_index(src: Path) -> None:
    html = src.read_text(encoding="utf-8")
    marker = '<html lang="zh-CN">'
    if marker not in html:
        raise ValueError("Could not identify journal entry page")
    html = html.replace(marker, '<html lang="zh-CN" data-demo="1">', 1)
    src.write_text(html, encoding="utf-8")


def main() -> None:
    if DOCS.exists():
        if DOCS.resolve() != ROOT / "build" / "pages":
            raise ValueError("Unexpected build path")
        shutil.rmtree(DOCS)
    shutil.copytree(WEB, DOCS)
    patch_index(DOCS / "index.html")
    copy_content(DOCS)

    readme = DOCS / "README.md"
    readme.write_text(
        "# 青叶笺 · GitHub Pages Demo\n\n"
        "本目录由 `python packaging/sync_pages_demo.py` 生成。\n"
        "由 GitHub Actions 发布静态内容。\n",
        encoding="utf-8",
    )

    if not (DOCS / "studio" / "main.js").is_file():
        raise SystemExit("studio/main.js missing")

    print(f"Synced Pages demo → {DOCS}")
    print(json.dumps({"files": sorted(p.name for p in DOCS.iterdir())}, ensure_ascii=False))


if __name__ == "__main__":
    main()
