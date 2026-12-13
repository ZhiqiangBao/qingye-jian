#!/usr/bin/env python3
"""Serve the journal client, its local library and printable pages."""

from __future__ import annotations

import json
import mimetypes
import os
import re
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import threading
import time
import webbrowser
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from shutil import which
from urllib.parse import quote, unquote, urlparse

from app import journal_store


def is_frozen() -> bool:
    return bool(getattr(sys, "frozen", False))


def resolve_app_root() -> Path:
    """Writable app directory: next to the .exe when packaged, else this repo folder."""
    if is_frozen():
        return Path(sys.executable).resolve().parent
    return Path(__file__).resolve().parents[1]


def bundled_root() -> Path | None:
    """PyInstaller extract dir for read-only seeded assets (first-run copy)."""
    meipass = getattr(sys, "_MEIPASS", None)
    if meipass:
        return Path(meipass)
    return None


APP_ROOT = resolve_app_root()
WEB_ROOT = (bundled_root() or Path(__file__).resolve().parent) / "web"
HOST = "127.0.0.1"
PORT = 8765
# Auto-exit when the browser tab is gone (see /api/heartbeat + /api/client-gone).
CLIENT_IDLE_SEC = 60.0
CLIENT_GONE_GRACE_SEC = 3.0
STARTUP_GRACE_SEC = 15.0
_last_client_seen = time.monotonic()
_shutdown_deadline: float | None = None
_client_lock = threading.Lock()


def find_chromium_browser() -> Path | None:
    """Prefer Edge/Chrome for headless print-to-PDF (vector text + @page size)."""
    env = os.environ.get("QINGYE_BROWSER") or os.environ.get("CHROME_PATH")
    if env:
        p = Path(env)
        if p.is_file():
            return p
    candidates = [
        Path(r"C:\Program Files\Microsoft\Edge\Application\msedge.exe"),
        Path(r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"),
        Path(os.environ.get("PROGRAMFILES", r"C:\Program Files"))
        / "Google"
        / "Chrome"
        / "Application"
        / "chrome.exe",
        Path(os.environ.get("PROGRAMFILES(X86)", r"C:\Program Files (x86)"))
        / "Google"
        / "Chrome"
        / "Application"
        / "chrome.exe",
        Path(os.environ.get("LOCALAPPDATA", ""))
        / "Google"
        / "Chrome"
        / "Application"
        / "chrome.exe",
        Path("/usr/bin/google-chrome"),
        Path("/usr/bin/chromium"),
        Path("/usr/bin/chromium-browser"),
        Path("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"),
        Path("/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"),
    ]
    for path in candidates:
        if path.is_file():
            return path
    for name in ("msedge", "chrome", "google-chrome", "chromium", "chromium-browser"):
        found = which(name)
        if found:
            return Path(found)
    return None


def wait_for_pdf(path: Path, timeout: float) -> bytes | None:
    """Edge on Windows may return from its launcher before the renderer writes."""
    deadline = time.monotonic() + timeout
    while True:
        try:
            with path.open("rb") as output:
                if output.read(5) == b"%PDF-":
                    output.seek(-64, os.SEEK_END)
                    if b"%%EOF" in output.read():
                        output.seek(0)
                        return output.read()
        except OSError:
            pass  # Renderer still starting, writing or holding the file.
        if time.monotonic() >= deadline:
            return None
        time.sleep(.1)


def cleanup_print_job(root: Path) -> None:
    """Release this job's ephemeral profile after the Windows renderer unlocks it."""
    deadline = time.monotonic() + 3
    while root.exists():
        try:
            shutil.rmtree(root)
        except OSError as exc:
            if time.monotonic() >= deadline:
                log_line(f"Could not remove print profile {root.name}: {exc}")
                return
            time.sleep(.1)


def render_html_to_pdf(html: str) -> bytes:
    """Print a self-contained journal without writing files into the app folder."""
    if "data-qy-print" not in html[:160]:
        raise ValueError("请从手账打印预览生成 PDF")
    browser = find_chromium_browser()
    if browser is None:
        raise RuntimeError(
            "未找到 Edge/Chrome。请安装 Microsoft Edge，或设置环境变量 QINGYE_BROWSER 指向浏览器可执行文件。"
        )

    tmp_root = Path(tempfile.mkdtemp(prefix="qingye_pdf_"))
    html_path = tmp_root / "journal.html"
    pdf_path = tmp_root / "journal.pdf"
    profile_dir = tmp_root / "edge_profile"
    try:
        profile_dir.mkdir()
        html_path.write_text(re.sub(r"<script\b[\s\S]*?</script>", "", html, flags=re.IGNORECASE), encoding="utf-8")
        file_url = html_path.resolve().as_uri()
        last_err = ""
        for headless in ("--headless=new", "--headless"):
            pdf_path.unlink(missing_ok=True)
            cmd = [
                str(browser),
                headless,
                "--disable-gpu",
                "--disable-extensions",
                "--disable-background-networking",
                "--disable-sync",
                "--no-first-run",
                "--no-default-browser-check",
                "--no-pdf-header-footer",
                f"--user-data-dir={str(profile_dir)}",
                f"--print-to-pdf={str(pdf_path.resolve())}",
                "--virtual-time-budget=25000",
                file_url,
            ]
            kwargs: dict = {
                "capture_output": True,
                "timeout": 180,
            }
            if sys.platform == "win32":
                kwargs["creationflags"] = getattr(subprocess, "CREATE_NO_WINDOW", 0)
            try:
                proc = subprocess.run(cmd, **kwargs)
            except subprocess.TimeoutExpired as exc:
                last_err = f"超时: {exc}"
                continue

            data = wait_for_pdf(pdf_path, 15 if proc.returncode == 0 else 0)
            if data:
                log_line(f"render_html_to_pdf ok: {len(data)} bytes")
                return data

            stderr = (proc.stderr or b"").decode("utf-8", "replace").strip()
            stdout = (proc.stdout or b"").decode("utf-8", "replace").strip()
            last_err = (
                f"exit={proc.returncode}; "
                f"{stderr or stdout}"
            )[:900]

        raise RuntimeError(f"无头打印未生成 PDF。{last_err}")
    finally:
        cleanup_print_job(tmp_root)


def touch_client() -> None:
    """Browser still here — cancel any pending tab-close shutdown."""
    global _last_client_seen, _shutdown_deadline
    with _client_lock:
        _last_client_seen = time.monotonic()
        _shutdown_deadline = None


def note_client_gone() -> None:
    """Tab is closing; shut down soon unless a new page heartbeats in time (refresh)."""
    global _shutdown_deadline
    with _client_lock:
        _shutdown_deadline = time.monotonic() + CLIENT_GONE_GRACE_SEC


def force_exit_soon() -> None:
    """Ensure the frozen exe process actually dies after server.shutdown()."""

    def _exit() -> None:
        time.sleep(0.4)
        os._exit(0)

    threading.Thread(target=_exit, daemon=True).start()


def start_client_watchdog(server: ThreadingHTTPServer) -> None:
    def _loop() -> None:
        time.sleep(STARTUP_GRACE_SEC)
        while True:
            time.sleep(0.5)
            now = time.monotonic()
            with _client_lock:
                deadline = _shutdown_deadline
                last = _last_client_seen
            if deadline is not None and now >= deadline:
                log_line("Browser tab closed; shutting down.")
                try:
                    server.shutdown()
                except Exception:
                    pass
                force_exit_soon()
                return
            if now - last >= CLIENT_IDLE_SEC:
                log_line("No browser heartbeat; shutting down.")
                try:
                    server.shutdown()
                except Exception:
                    pass
                force_exit_soon()
                return

    threading.Thread(target=_loop, daemon=True, name="client-watchdog").start()


class Handler(BaseHTTPRequestHandler):
    server_version = "QingyeJian"

    def log_message(self, fmt: str, *args) -> None:
        print(f"[{self.log_date_time_string()}] {fmt % args}")

    def _send(self, code: int, body: bytes, content_type: str) -> None:
        self.send_response(code)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _send_json(self, code: int, payload: object) -> None:
        data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self._send(code, data, "application/json; charset=utf-8")

    def _read_body(self) -> bytes:
        length = int(self.headers.get("Content-Length") or 0)
        return self.rfile.read(length) if length > 0 else b""

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path
        touch_client()

        if path == "/api/heartbeat":
            self._send_json(200, {"ok": True})
            return

        rel = unquote(path.lstrip("/")) or "index.html"
        static_path = (WEB_ROOT / rel).resolve()
        if not static_path.is_relative_to(WEB_ROOT):
            self._send_json(403, {"error": "invalid asset path"})
            return
        if not static_path.is_file():
            self._send_json(404, {"error": "not found"})
            return
        ctype = {
            ".html": "text/html; charset=utf-8",
            ".js": "text/javascript; charset=utf-8",
            ".css": "text/css; charset=utf-8",
            ".json": "application/json; charset=utf-8",
            ".txt": "text/plain; charset=utf-8",
            ".svg": "image/svg+xml",
            ".png": "image/png",
            ".ico": "image/x-icon",
        }.get(static_path.suffix.lower()) or (
            mimetypes.guess_type(str(static_path))[0] or "application/octet-stream"
        )
        self._send(200, static_path.read_bytes(), ctype)

    def do_POST(self) -> None:
        parsed = urlparse(self.path)
        if parsed.path.startswith("/api/journal/"):
            touch_client()
            if (self.headers.get_content_type() != "application/json"
                    or self.headers.get("Sec-Fetch-Site") == "cross-site"):
                self._send_json(403, {"error": "请从本机青叶笺打开手账"})
                return
            try:
                if not 0 <= int(self.headers.get("Content-Length", "0")) <= 32_000_000:
                    raise ValueError("单次保存超过 32 MB，请分批操作")
                action = parsed.path.removeprefix("/api/journal/")
                data = journal_store.request(action, json.loads(self._read_body()))
            except journal_store.Conflict as exc:
                self._send_json(409, {"error": str(exc)})
            except (ValueError, TypeError, KeyError, RecursionError) as exc:
                self._send_json(400, {"error": str(exc)})
            except (sqlite3.Error, OSError) as exc:
                self._send_json(500, {"error": f"手账库读写失败，检查空间和权限后重试。{exc}"})
            else:
                self._send_json(200, data)
            return
        # Tab-close beacon may send empty/non-JSON body.
        if parsed.path in {"/api/heartbeat", "/api/client-gone"}:
            self._read_body()
            if parsed.path == "/api/heartbeat":
                touch_client()
                self._send_json(200, {"ok": True})
            else:
                note_client_gone()
                self._send_json(200, {"ok": True, "closing": True})
            return

        if parsed.path == "/api/export-pdf":
            touch_client()
            try:
                if self.headers.get_content_type() != "application/json":
                    raise ValueError("请在手账中导出 PDF")
                payload = json.loads(self._read_body())
                if not isinstance(payload, dict):
                    raise ValueError("导出参数无效")
            except ValueError as exc:
                self._send_json(400, {"error": str(exc)})
                return
            html = payload.get("html")
            if not isinstance(html, str) or "data-qy-print" not in html[:160]:
                self._send_json(400, {"error": "html 无效"})
                return
            if len(html) > 25_000_000:
                self._send_json(400, {"error": "导出内容过大"})
                return
            raw_name = str(payload.get("filename") or "青叶笺.pdf")
            safe_name = re.sub(r'[\\/:*?"<>|\r\n]+', "_", raw_name).strip() or "青叶笺.pdf"
            if not safe_name.lower().endswith(".pdf"):
                safe_name += ".pdf"
            try:
                pdf = render_html_to_pdf(html)
            except Exception as exc:
                self._send_json(500, {"error": str(exc)})
                return
            self.send_response(200)
            self.send_header("Content-Type", "application/pdf")
            self.send_header("Content-Length", str(len(pdf)))
            self.send_header(
                "Content-Disposition",
                f"attachment; filename=\"export.pdf\"; filename*=UTF-8''{quote(safe_name)}",
            )
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(pdf)
            return

        self._send_json(404, {"error": "not found"})

    def do_OPTIONS(self) -> None:
        self.send_response(204)
        self.send_header("Allow", "GET, POST, OPTIONS")
        self.end_headers()


def notify_user(message: str, title: str = "青叶笺", error: bool = False) -> None:
    """Show a Windows message box when packaged (no console). Dev mode still prints."""
    if not is_frozen():
        print(message)
        return
    if sys.platform != "win32":
        return
    try:
        import ctypes

        flags = 0x10 if error else 0x40  # MB_ICONERROR / MB_ICONINFORMATION
        ctypes.windll.user32.MessageBoxW(0, str(message), title, flags)
    except Exception:
        pass


def log_line(message: str) -> None:
    if is_frozen():
        try:
            log_path = APP_ROOT / "qingye-jian.log"
            with log_path.open("a", encoding="utf-8") as fh:
                fh.write(f"{datetime.now().isoformat(timespec='seconds')} {message}\n")
        except Exception:
            pass
        return
    print(message)


def main(argv: list[str] | None = None) -> None:
    args = list(sys.argv[1:] if argv is None else argv)
    # Packaged app always opens the browser; use --no-open to suppress.
    open_browser = ("--open" in args) or is_frozen()
    if "--no-open" in args:
        open_browser = False

    url = f"http://{HOST}:{PORT}/"

    try:
        server = ThreadingHTTPServer((HOST, PORT), Handler)
    except OSError as exc:
        log_line(f"Port {PORT} unavailable: {exc}")
        # Already running → just reopen the page, no scary error dialog.
        if open_browser:
            try:
                webbrowser.open_new(url)
            except Exception:
                pass
            raise SystemExit(0) from exc
        notify_user(
            f"无法启动服务（端口 {PORT} 不可用）。\n若程序已在运行，请直接打开浏览器访问：\n{url}",
            error=True,
        )
        raise SystemExit(1) from exc

    log_line(f"App folder: {APP_ROOT}")
    log_line(f"Open: {url}")

    if open_browser:
        try:
            webbrowser.open_new(url)
        except Exception as exc:
            notify_user(f"服务已启动，但未能自动打开浏览器。\n请手动访问：\n{url}\n\n{exc}", error=True)

    touch_client()
    start_client_watchdog(server)

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        log_line("Stopped.")
    finally:
        try:
            server.server_close()
        except Exception:
            pass
        log_line("Stopped.")


if __name__ == "__main__":
    main()

