// All sheet geometry, including text sizes and ruling, is stored in millimetres.
// An item has either fixed content or two independent values: example and personal.
export const VERSION = 1;
export const sizes = { A4: [210, 297], A5: [148, 210], A6: [105, 148], B5: [176, 250], 双联: [296, 210] };
export const kinds = {
  text: "文字",
  date: "日期",
  check: "待办",
  photo: "照片",
  clock: "时盘",
  month: "月历",
  shape: "色块",
  seal: "印章",
  art: "插画",
  paper: "格线",
  ink: "笔迹",
  folio: "页码",
};
export const directions = {
  "horizontal-tb": "横排",
  "vertical-rl": "竖排 · 向左",
  "vertical-lr": "竖排 · 向右",
};
export const papers = { plain: "素纸", lines: "横线", columns: "竖线", grid: "方格", dots: "点阵" };
export const fonts = {
  song: '"Songti SC","SimSun","Noto Serif CJK SC",serif',
  kai: '"KaiTi","STKaiti","Kaiti SC","FangSong",serif',
  sans: '"Microsoft YaHei","PingFang SC",sans-serif',
  fang: '"FangSong","STFangsong",serif',
  roman: 'Georgia,"SimSun",serif',
};
export const uid = () => crypto.randomUUID();
export const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
export const round = (v) => Math.round(v * 10) / 10;
export const copy = (v) => structuredClone(v);
export function localDate(date = new Date()) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((x) => String(x).padStart(2, "0"))
    .join("-");
}
export function page(items = [], bg = "#fcf9ee") {
  return { id: uid(), bg, ruling: "plain", gap: 7, items };
}
export function book(title, pages = [page()], kind = "book") {
  return {
    id: uid(),
    rev: 0,
    version: VERSION,
    title,
    kind,
    w: 148,
    h: 210,
    pages,
    cover: "pine",
    archived: false,
  };
}
// A first page is an ordinary editable sheet. Nothing is saved just by looking at it.
export function firstJournal(date = localDate()) {
  const sheet = page([
    item("date", 14, 12, 88, 12, {
      label: "日期", value: date, auto: true, size: 5.8, color: "#466456",
    }),
    item("art", 106, 3, 30, 29, {
      label: "银杏叶", content: "leaf", angle: 9, opacity: 0.92,
    }),
    item("text", 14, 32, 120, 153, {
      label: "写下今天的事…", role: "journal", size: 5.3, gap: 9, ruling: "lines",
    }),
    item("folio", 59, 193, 30, 8, {
      size: 3.7, gap: 6, color: "#8c8d78", font: "roman", align: "center",
    }),
  ], "#fffdf5");
  return book("日常手账", [sheet]);
}

export function lastBook(entries) {
  return entries.find((entry) => entry.kind === "book" && !entry.archived);
}
export function writingPosition(doc) {
  return Math.max(0, doc.pages.findIndex((p) => p.id === doc.resumePage));
}

export function item(type, x, y, w, h, props = {}) {
  const fixed = ["seal", "art", "shape", "paper", "folio"].includes(type);
  return {
    id: uid(),
    type,
    label: kinds[type],
    x,
    y,
    w,
    h,
    angle: 0,
    opacity: 1,
    fixed,
    locked: false,
    print: true,
    font: "kai",
    size: 5.6,
    gap: 9,
    color: "#30483f",
    direction: "horizontal-tb",
    align: "left",
    ruling: "plain",
    spacing: 0,
    focusX: 50,
    focusY: 50,
    ...props,
  };
}

export function displayed(node, view, date = localDate()) {
  if (node.fixed) return node.content;
  if (view === "blank") return undefined;
  if (view === "dated")
    return node.type === "date" ? date : node.type === "month" ? { month: date.slice(0, 7) } : undefined;
  if (view === "sample") return node.sample;
  return node.value;
}
export function newPage(source, clear = true, date = localDate()) {
  const p = copy(source);
  p.id = uid();
  for (const n of p.items) {
    n.id = uid();
    if (clear) {
      delete n.value;
      if (!n.fixed && n.type === "date" && n.auto) n.value = date;
      if (!n.fixed && n.type === "month") n.value = { month: date.slice(0, 7), days: {} };
    }
  }
  if (clear) p.items = p.items.filter((n) => n.type !== "ink" || n.fixed);
  return p;
}
export function duplicate(doc, title, kind = doc.kind, clear = false) {
  const next = {
    ...doc,
    title,
    id: uid(),
    rev: 0,
    kind,
    archived: false,
    pages: doc.pages.map((p) => newPage(p, clear)),
  };
  delete next.resumePage;
  if (kind === "template") {
    for (const p of next.pages) {
      // Freehand notes are private. Only a stroke drawn in a template is decoration.
      p.items = p.items.filter((n) => n.type !== "ink" || n.fixed);
      for (const n of p.items) delete n.value;
    }
  }
  return next;
}
// Never retain a live link to the source. Older entries keep their own layout.
export function pagesFromTemplate(doc, template) {
  if (template.kind !== "template") throw new Error("请选择一份模板");
  if (doc.pages.length + template.pages.length > 2000) throw new Error("加入模板后超过 2000 页");
  const next = duplicate(template, doc.title, doc.kind, true);
  if (next.w !== doc.w || next.h !== doc.h) changeSize(next, doc.w, doc.h);
  return next.pages;
}
export function changeSize(doc, w, h) {
  const sx = w / doc.w,
    sy = h / doc.h,
    scale = Math.min(sx, sy);
  for (const p of doc.pages) {
    for (const n of p.items) {
      n.x = round(n.x * sx);
      n.y = round(n.y * sy);
      n.w = Math.max(1, round(n.w * sx));
      n.h = Math.max(1, round(n.h * sy));
      n.size = Math.max(1, round(n.size * scale));
      n.gap = Math.max(1, round(n.gap * scale));
    }
  }
  doc.w = w;
  doc.h = h;
}
export function monthGrid(month, monday = true) {
  const [y, m] = month.split("-").map(Number);
  const first = new Date(y, m - 1, 1);
  const count = new Date(y, m, 0).getDate();
  return { start: (first.getDay() + (monday ? 6 : 0)) % 7, count };
}
export function assetIds(doc) {
  const ids = new Set();
  for (const p of doc.pages)
    for (const n of p.items) {
      if (n.type !== "photo") continue;
      for (const v of [n.content, n.sample, n.value]) if (v && v !== "leaf") ids.add(v);
    }
  return [...ids];
}
const idOK = (s) => typeof s === "string" && /^[\w-]{1,80}$/.test(s);
const colorOK = (s) => typeof s === "string" && /^#[\da-f]{6}$/i.test(s);
const between = (x, a, b) => Number.isFinite(x) && x >= a && x <= b;
export function validate(doc) {
  const fail = () => {
    throw new Error("手账数据不完整，或格式版本不受支持");
  };
  if (
    doc?.version !== VERSION ||
    !["template", "book"].includes(doc.kind) ||
    !idOK(doc.id) ||
    typeof doc.title !== "string" ||
    !doc.title.trim() ||
    doc.title.length > 120 ||
    !between(doc.w, 50, 600) ||
    !between(doc.h, 50, 600) ||
    !Array.isArray(doc.pages) ||
    !between(doc.pages.length, 1, 2000)
  )
    fail();
  const ids = new Set();
  for (const p of doc.pages) {
    if (
      !idOK(p.id) ||
      ids.has(p.id) ||
      !colorOK(p.bg) ||
      !Object.hasOwn(papers, p.ruling) ||
      !between(p.gap, 1, 60) ||
      !Array.isArray(p.items) ||
      p.items.length > 2000
    )
      fail();
    ids.add(p.id);
    for (const n of p.items) {
      if (
        !idOK(n.id) ||
        ids.has(n.id) ||
        !Object.hasOwn(kinds, n.type) ||
        typeof n.label !== "string" ||
        !colorOK(n.color) ||
        !Object.hasOwn(directions, n.direction) ||
        !Object.hasOwn(papers, n.ruling) ||
        !Object.hasOwn(fonts, n.font) ||
        !between(n.size, 0.1, 600) ||
        !between(n.gap, 0.1, 600) ||
        !between(n.angle, -360, 360) ||
        !between(n.x, -600, 600) ||
        !between(n.y, -600, 600) ||
        !between(n.opacity, 0, 1) ||
        !between(n.w, 0.1, 1200) ||
        !between(n.h, 0.1, 1200)
      )
        fail();
      ids.add(n.id);
      for (const v of [n.value, n.sample, n.content]) {
        if (v == null) continue;
        if (n.type === "ink" && (typeof v !== "string" || !/^[\d., -]+$/.test(v))) fail();
        if (n.type === "photo" && v !== "leaf" && !/^[a-f0-9]{64}$/.test(v)) fail();
        if (
          n.type === "clock" &&
          (!Array.isArray(v) ||
            v.length > 96 ||
            v.some((e) => !between(e.start, 0, 23.99) || !between(e.end, 0, 24) || typeof e.name !== "string"))
        )
          fail();
        if (n.type === "month" && !/^\d{4}-(0[1-9]|1[012])$/.test(v.month)) fail();
      }
    }
  }
  return doc;
}
