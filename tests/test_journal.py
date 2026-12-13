import base64
import hashlib
import os
from pathlib import Path
import tempfile
import unittest
import threading
from unittest.mock import patch

from app.journal_store import request, Conflict
from app.server import cleanup_print_job, wait_for_pdf


class Storage(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        env = patch.dict(os.environ, QINGYE_DATA_DIR=folder.name)
        env.start()
        self.addCleanup(env.stop)
        self.meta = dict(id="my-book", title="山水", version=1, kind="book")
        self.pages = [dict(id=str(i), items=[{"value": "私密笔记"}]) for i in range(150)]
        self.order = [p["id"] for p in self.pages]

    def save(self, rev, changed):
        return request("save", dict(meta=self.meta, rev=rev, pages=changed, order=self.order))

    def read(self):
        return request("open", {"id": self.meta["id"]})

    def test_restart_order_delete_and_conflict(self):
        self.save(0, self.pages)
        self.order.reverse()
        self.order.pop()
        self.pages[4]["items"][0]["value"] = "再见"
        self.save(1,[self.pages[4]])
        self.assertEqual(self.read()["pages"], self.pages[:0:-1])
        with self.assertRaises(Conflict):
            self.save(1,[])
        self.assertEqual(self.read()["rev"],2)
        self.assertEqual(request("shelf",{})["entries"][0]["count"],149)
        preview = request("open", {"id": self.meta["id"], "preview": True})
        self.assertEqual(preview["pages"],[self.pages[-1]])

    def test_pdf_ready_after_launcher_exits(self):
        path = self.root / "test.pdf"
        partial = b"%PDF-1.7\n" + b"x"*100
        path.write_bytes(partial)
        self.assertIsNone(wait_for_pdf(path, 0))
        complete = partial + b"%%EOF\n"
        job = threading.Timer(.025, path.write_bytes, args=[complete])
        job.start()
        try:
            self.assertEqual(wait_for_pdf(path, 1), complete)
        finally:
            job.join()

    def test_pending_print_profile_release(self):
        import shutil
        root = self.root / "print"
        root.mkdir()
        remove = shutil.rmtree
        attempts = []

        def busy_once(path):
            attempts.append(path)
            if len(attempts) == 1:
                raise PermissionError("profile busy")
            remove(path)

        with patch("app.server.shutil.rmtree", side_effect=busy_once):
            cleanup_print_job(root)
        self.assertFalse(root.exists())
        self.assertEqual(attempts, [root, root])

    def test_atomic_rejection(self):
        self.save(0, self.pages)
        old = self.read()
        self.meta["title"] = "不应保存"
        self.order.append("missing")
        with self.assertRaises(ValueError):
            self.save(1,[])
        self.assertEqual(old,self.read())

    def test_stickers_separate_workspaces(self):
        payload = {"path":"笔记.md","items":[{"label":"树"}]}
        request("stickers-put",payload,self.root)
        self.assertEqual(request("stickers",payload,self.root)["items"],payload["items"])
        self.assertIsNone(request("stickers",payload,self.root/"elsewhere")["items"])

    def test_assets(self):
        data = b"asset"
        key = hashlib.sha256(data).hexdigest()
        url = "data:image/png;base64,"+base64.b64encode(data).decode()
        request("asset-put",dict(id=key,data=url))
        self.assertEqual(request("asset",dict(id=key))["data"],url)
        with self.assertRaises(ValueError):
            request("asset-put",dict(id=key,data=url+"abcd"))
