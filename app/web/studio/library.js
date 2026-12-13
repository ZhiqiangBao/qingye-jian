import { assetIds, copy, duplicate, validate } from "./model.js";

export const demo = globalThis.document?.documentElement.dataset.demo === "1";
let opening;
function database() {
  if (!opening)
    opening = new Promise((resolve, reject) => {
      const req = indexedDB.open("qingye-library", 1);
      req.onupgradeneeded = () => {
        for (const name of ["books", "pages", "assets"]) req.result.createObjectStore(name);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  return opening;
}
function read(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function browserRequest(action, { id, meta, order, pages, rev, data, preview }) {
  const db = await database();
  const assets = action.startsWith("asset");
  const tx = db.transaction(
    assets ? ["assets"] : ["books", "pages"],
    ["save", "asset-put"].includes(action) ? "readwrite" : "readonly"
  );
  const done = new Promise((resolve, reject) => {
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error || new Error("浏览器存储空间不足"));
  });
  done.catch(() => {}); // The individual request may reject before completion.
  if (assets) {
    const storage = tx.objectStore("assets");
    if (action === "asset-put") {
      storage.put(data, id);
      await done;
      return { id };
    }
    const value = await read(storage.get(id));
    if (!value) throw new Error("手账图片缺失");
    return { data: value };
  }
  const books = tx.objectStore("books"),
    sheets = tx.objectStore("pages");
  if (action === "shelf") {
    const list = await read(books.getAll());
    return {
      entries: list
        .sort((a, b) => b.modified - a.modified)
        .map(({ order, ...entry }) => ({ ...entry, count: order.length })),
    };
  }
  const old = await read(books.get(id || meta.id));
  if (action === "open") {
    if (!old) throw new Error("找不到这本手账");
    const { order, modified, ...doc } = old;
    const ids = preview ? order.slice(0, 1) : order;
    return { ...doc, pages: await Promise.all(ids.map((key) => read(sheets.get([id, key])))) };
  }
  if ((old?.rev || 0) !== rev) throw new Error("另一窗口已保存新版本，请将当前内容另存为副本");
  const modified = Date.now();
  books.put({ ...meta, order, rev: rev + 1, modified }, meta.id);
  const keep = new Set(order);
  for (const key of old?.order || []) if (!keep.has(key)) sheets.delete([meta.id, key]);
  for (const p of pages) sheets.put(p, [meta.id, p.id]);
  await done;
  return { rev: rev + 1, modified };
}

export async function request(action, body = {}) {
  if (demo) return browserRequest(action, body);
  const res = await fetch("/api/journal/" + action, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const result = await res.json();
  if (!res.ok) throw new Error(result.error || "本地手账库不可用");
  return result;
}
export const openBook = async (id, preview = false) => validate(await request("open", { id, preview }));
export const list = async () => (await request("shelf")).entries;
export function transaction(doc, dirty) {
  const { pages, rev, ...meta } = doc;
  const changed = pages.filter((p) => !rev || !dirty || dirty.has(p.id)).map(copy);
  if (changed.length) validate({ ...meta, pages: changed });
  return { rev, meta, order: pages.map((p) => p.id), pages: changed };
}
export async function saveNew(doc) {
  validate(doc);
  doc.rev = (await request("save", transaction(doc))).rev;
  return doc;
}

// A write in flight owns an immutable snapshot. Later edits become a second
// transaction. On failure nothing gets marked as saved, even across navigation.
export class Writer {
  constructor(doc, status, transport = request) {
    this.doc = doc;
    this.status = status;
    this.send = transport;
    this.dirty = new Set();
    this.pending = false;
  }
  get busy() {
    return this.pending || !!this.writing;
  }
  change(ids = []) {
    for (const id of ids) this.dirty.add(id);
    this.pending = true;
    this.status("pending");
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush().catch(() => {}), 320);
  }
  flush() {
    clearTimeout(this.timer);
    if (!this.busy) return Promise.resolve();
    if (!this.writing)
      this.writing = this.drain().finally(() => {
        this.writing = null;
      });
    return this.writing;
  }
  async drain() {
    while (this.pending) {
      this.pending = false;
      const changed = this.dirty;
      this.dirty = new Set();
      try {
        const batch = transaction(this.doc, changed);
        this.doc.rev = (await this.send("save", batch)).rev;
      } catch (err) {
        this.pending = true;
        for (const key of changed) this.dirty.add(key);
        clearTimeout(this.timer);
        this.status("error", err.message);
        throw err;
      }
    }
    this.status("saved");
  }
}
export function dataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}
async function hash(data) {
  const bytes = Uint8Array.from(atob(data.split(",")[1]), (c) => c.charCodeAt(0));
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, "0")).join("");
}
export async function addPhoto(file) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 16 * 1024 * 1024)
    throw new Error("请选择 16 MB 以内的 JPG、PNG 或 WebP 照片");
  const img = await createImageBitmap(file);
  img.close();
  const data = await dataURL(file),
    id = await hash(data);
  await request("asset-put", { id, data });
  return id;
}
const thumbnails = new Map();
export async function photo(id, full = false) {
  if (full) return (await request("asset", { id })).data;
  if (!thumbnails.has(id)) {
    const generate = async () => {
      const { data } = await request("asset", { id });
      const image = new Image();
      image.src = data;
      await image.decode();
      const ratio = Math.min(1, 1280 / Math.max(image.width, image.height));
      if (ratio === 1) return data;
      const c = document.createElement("canvas");
      c.width = image.width * ratio;
      c.height = image.height * ratio;
      c.getContext("2d").drawImage(image, 0, 0, c.width, c.height);
      return c.toDataURL("image/webp", 0.88);
    };
    if (thumbnails.size >= 16) thumbnails.delete(thumbnails.keys().next().value);
    thumbnails.set(
      id,
      generate().catch((err) => {
        thumbnails.delete(id);
        throw err;
      })
    );
  }
  return thumbnails.get(id);
}
export async function pack(doc) {
  const data = doc.kind === "template" ? duplicate(doc, doc.title, "template") : doc;
  const assets = {};
  for (const id of assetIds(data)) assets[id] = await photo(id, true);
  return JSON.stringify({ format: "qingye", document: data, assets });
}
export async function unpack(raw) {
  const payload = JSON.parse(raw);
  if (payload?.format !== "qingye") throw new Error("这不是青叶笺的手账包");
  const doc = validate(payload.document);
  const imported = duplicate(doc, doc.title);
  for (const id of assetIds(imported)) {
    const data = payload.assets?.[id];
    if (
      !/^data:image\/(jpeg|png|webp);base64,/.test(data) ||
      data.length > 23_000_000 ||
      (await hash(data)) !== id
    )
      throw new Error("图片缺失或损坏，导入已取消");
    await request("asset-put", { id, data });
  }
  return saveNew(imported);
}
