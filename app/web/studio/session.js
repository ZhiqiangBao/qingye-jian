import { copy } from "./model.js";
import { Writer } from "./library.js";

// History snapshots are page-scoped for typing, drawing and layout changes.
// Reordering snapshots the array; individual sheets are copied only on edit.
export class Session {
  constructor(doc, status, editable = true) {
    this.doc = doc;
    this.writer = editable ? new Writer(doc, status) : null;
    this.index = 0;
    this.undo = [];
    this.redo = [];
    this.selected = [];
  }
  get page() {
    return this.doc.pages[this.index];
  }
  get active() {
    return this.page.items.find((n) => n.id === this.selected[0]);
  }
  snapshot(kind) {
    const { index, doc } = this;
    if (kind === "all") return { kind, index, doc: copy(doc) };
    if (kind === "order") return { kind, index, pages: doc.pages.slice() };
    return { kind, index, page: copy(this.page) };
  }
  record(kind = "page", merge) {
    const last = this.undo.at(-1);
    const now = performance.now();
    if (!merge || last?.merge !== merge || now - last.time > 1100 || last.index !== this.index) {
      this.undo.push({ ...this.snapshot(kind), merge, time: now });
      if (this.undo.length > 60) this.undo.shift();
    } else last.time = now;
    this.redo.length = 0;
  }
  changed(kind = "page") {
    if (!this.writer) throw new Error("样张只读");
    if (this.doc.kind === "book") this.doc.resumePage = this.page.id;
    this.writer.change(kind === "page" ? [this.page.id] : this.doc.pages.map((p) => p.id));
  }
  restore(back = true) {
    const stack = back ? this.undo : this.redo;
    const next = stack.pop();
    if (!next) return;
    const previous = this.index;
    if (next.kind === "page") this.index = next.index;
    const inverse = this.snapshot(next.kind);
    if (next.kind !== "page") inverse.index = previous;
    (back ? this.redo : this.undo).push(inverse);
    this.index = next.index;
    if (next.kind === "all") Object.assign(this.doc, { w: next.doc.w, h: next.doc.h, pages: next.doc.pages });
    else if (next.kind === "order") {
      const live = new Map(this.doc.pages.map((p) => [p.id, p]));
      this.doc.pages = next.pages.map((p) => live.get(p.id) || p);
    } else this.doc.pages[this.index] = next.page;
    this.selected = [];
    this.changed(next.kind);
  }
}
