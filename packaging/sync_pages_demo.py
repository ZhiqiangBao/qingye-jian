"""Build the static demo using the same client as the desktop bundle."""

from __future__ import annotations

import json
import shutil
from pathlib import Path

from assets import ROOT, WEB, copy_content

DOCS = ROOT / "build" / "pages"


def patch_index(src: Path) -> None:
    html = src.read_text(encoding="utf-8")
    html = html.replace("<html lang=\"zh-CN\">", '<html lang="zh-CN" data-demo="1" data-asset-base="./">', 1)
    html = html.replace(
        "<title>青叶笺 · 学习计划</title>",
        "<title>青叶笺 · 在线 Demo</title>",
        1,
    )
    if src.name == "markdown.html" and "demo-banner" not in html:
        html = html.replace(
            '<body data-theme="qingye">',
            '<body data-theme="qingye">\n'
            '  <div class="demo-banner" id="demoBanner" hidden>\n'
            "    正在打开在线 Demo…\n"
            "  </div>",
            1,
        )
    src.write_text(html, encoding="utf-8")


def main() -> None:
    if DOCS.exists():
        if DOCS.resolve() != ROOT / "build" / "pages":
            raise ValueError("Unexpected build path")
        shutil.rmtree(DOCS)
    shutil.copytree(WEB, DOCS)
    patch_index(DOCS / "index.html")
    patch_index(DOCS / "markdown.html")
    copy_content(DOCS)

    readme = DOCS / "README.md"
    readme.write_text(
        "# 青叶笺 · GitHub Pages Demo\n\n"
        "本目录由 `python packaging/sync_pages_demo.py` 生成。\n"
        "由 GitHub Actions 发布静态内容。\n",
        encoding="utf-8",
    )

    manifest = DOCS / "skins" / "manifest.json"
    if not manifest.is_file():
        raise SystemExit("skins/manifest.json missing")

    print(f"Synced Pages demo → {DOCS}")
    print(json.dumps({"files": sorted(p.name for p in DOCS.iterdir())}, ensure_ascii=False))


if __name__ == "__main__":
    main()
