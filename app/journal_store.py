"""Private, per-user journal library. Metadata, changed sheets and revision commit together."""
from __future__ import annotations

import base64
import hashlib
import json
import os
import re
import sqlite3
import time
from contextlib import closing
from pathlib import Path

VERSION = 1
IDENTIFIER = re.compile(r"[A-Za-z0-9_-]{1,80}")
MAX_PAGES = 2000


class Conflict(ValueError):
    """A different window has already saved a newer revision."""


def data_dir() -> Path:
    override = os.environ.get("QINGYE_DATA_DIR")
    if override:
        return Path(override).expanduser()
    return Path(os.environ.get("LOCALAPPDATA") or Path.home() / ".local/share") / "QingyeJian"


def _connect():
    root = data_dir()
    root.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(root / "library.sqlite3", timeout=6)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys=ON")
    db.executescript("""
        CREATE TABLE IF NOT EXISTS books(
            id TEXT PRIMARY KEY, rev INTEGER NOT NULL, meta TEXT NOT NULL,
            sequence TEXT NOT NULL, modified INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS pages(
            book TEXT REFERENCES books(id) ON DELETE CASCADE,
            id TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY(book,id)
        );
        CREATE TABLE IF NOT EXISTS assets(id TEXT PRIMARY KEY, data TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS stickers(path TEXT PRIMARY KEY, body TEXT NOT NULL);
    """)
    return db


def _id(value):
    if not isinstance(value, str) or not IDENTIFIER.fullmatch(value):
        raise ValueError("无效的手账或页面编号")
    return value


def _json(data):
    return json.dumps(data, ensure_ascii=False, separators=(",", ":"), allow_nan=False)


def _save(db, payload):
    meta = payload["meta"]
    book = _id(meta["id"])
    order, changed = payload["order"], payload["pages"]
    if meta["version"] != VERSION or meta["kind"] not in ("book", "template"):
        raise ValueError("请使用支持此手账格式的版本")
    if not isinstance(meta["title"], str) or not 1 <= len(meta["title"].strip()) <= 120:
        raise ValueError("请填写手账名称，最多 120 字")
    if not isinstance(order, list) or not 1 <= len(order) <= MAX_PAGES:
        raise ValueError("每本手账支持 1 至 2000 页")
    ids = {_id(i) for i in order}
    if len(order) != len(ids) or not isinstance(changed, list):
        raise ValueError("页面顺序无效")
    before = db.execute("SELECT rev,sequence FROM books WHERE id=?", (book,)).fetchone()
    rev = before["rev"] if before else 0
    if rev != payload["rev"]:
        raise Conflict("另一窗口已保存新版本，请将当前内容另存为副本")
    previous = set(json.loads(before["sequence"])) if before else set()
    writes = {}
    for page in changed:
        key = _id(page["id"])
        if key not in ids or key in writes or not isinstance(page["items"], list):
            raise ValueError("页面内容与目录不符")
        writes[key] = _json(page)
    if ids - previous - writes.keys():
        raise ValueError("缺少新增页面")
    now = int(time.time() * 1000)
    db.execute("""INSERT INTO books VALUES (?,?,?,?,?)
                  ON CONFLICT(id) DO UPDATE SET rev=excluded.rev,meta=excluded.meta,
                  sequence=excluded.sequence,modified=excluded.modified""",
               (book, rev + 1, _json(meta), _json(order), now))
    db.executemany("DELETE FROM pages WHERE book=? AND id=?",
                   ((book, key) for key in previous - ids))
    db.executemany("INSERT OR REPLACE INTO pages VALUES (?,?,?)",
                   ((book, key, body) for key, body in writes.items()))
    return {"rev": rev + 1, "modified": now}


def _asset(db, payload):
    key, data = _id(payload["id"]), payload["data"]
    if not isinstance(data, str) or len(data) > 23_000_000:
        raise ValueError("照片过大")
    mime, encoded = data.split(",", 1)
    if mime not in {"data:image/jpeg;base64", "data:image/png;base64", "data:image/webp;base64"}:
        raise ValueError("仅支持 JPG、PNG、WebP 图片")
    if hashlib.sha256(base64.b64decode(encoded, validate=True)).hexdigest() != key:
        raise ValueError("图片校验失败")
    db.execute("INSERT OR IGNORE INTO assets VALUES (?,?)", (key, data))
    return {"id": key}


def request(action: str, payload: dict, workspace: Path | None = None) -> dict:
    if not isinstance(payload, dict):
        raise ValueError("无效的数据")
    with closing(_connect()) as db, db:
        if action in ("save", "asset-put", "stickers-put"):
            db.execute("BEGIN IMMEDIATE")
        else:
            db.execute("BEGIN")
        if action == "save":
            return _save(db, payload)
        if action == "shelf":
            rows = db.execute("SELECT * FROM books ORDER BY modified DESC")
            return {"entries": [{**json.loads(r["meta"]), "rev": r["rev"],
                                  "modified": r["modified"], "count": len(json.loads(r["sequence"]))}
                                 for r in rows]}
        if action == "open":
            book = _id(payload["id"])
            row = db.execute("SELECT * FROM books WHERE id=?", (book,)).fetchone()
            if not row:
                raise ValueError("找不到这本手账")
            order = json.loads(row["sequence"])
            if payload.get("preview"):
                first = db.execute("SELECT body FROM pages WHERE book=? AND id=?",
                                   (book, order[0])).fetchone()
                return {**json.loads(row["meta"]), "rev": row["rev"], "pages": [json.loads(first[0])]}
            pages = {r["id"]: json.loads(r["body"]) for r in db.execute(
                "SELECT id,body FROM pages WHERE book=?", (book,))}
            return {**json.loads(row["meta"]), "rev": row["rev"],
                    "pages": [pages[key] for key in order]}
        if action == "asset-put":
            return _asset(db, payload)
        if action == "asset":
            row = db.execute("SELECT data FROM assets WHERE id=?", (_id(payload["id"]),)).fetchone()
            if not row:
                raise ValueError("手账图片缺失")
            return {"data": row[0]}
        if action in ("stickers", "stickers-put") and workspace:
            doc = (workspace / payload["path"]).resolve()
            if not doc.is_relative_to(workspace.resolve()) or doc.suffix.lower() != ".md":
                raise ValueError("无效的文档位置")
            key = os.path.normcase(str(doc))
            if action == "stickers-put":
                if not isinstance(payload["items"], list):
                    raise ValueError("无效的贴纸")
                db.execute("INSERT OR REPLACE INTO stickers VALUES (?,?)", (key, _json(payload["items"])))
                return {"ok": True}
            row = db.execute("SELECT body FROM stickers WHERE path=?", (key,)).fetchone()
            return {"items": json.loads(row[0]) if row else None}
        raise ValueError("未知的手账操作")
