import {
  book,
  firstJournal,
  lastBook,
  writingPosition,
  page,
  item,
  duplicate,
  newPage,
  copy,
  changeSize,
  localDate,
  clamp,
  displayed,
  pagesFromTemplate,
} from "./model.js";
import { presets } from "./templates.js";
import { list, openBook, saveNew, pack, unpack, demo } from "./library.js";
import { Session } from "./session.js";
import { Designer } from "./design.js";
import { el, paper, overflowing } from "./paper.js";
import { dimensions, sizeName, editField, printOptions } from "./forms.js";
import { download, sheets, physical, exportPDF } from "./output.js";
import { flowPages } from "./flow.js";
import { $, button, ib, row, modal, ask, input, select, label, safe, report, note } from "./ui.js";

const stage = $("#stage"),
  left = $("#left"),
  right = $("#right"),
  board = $("#board");
const tools = $("#tools"),
  foot = $("#foot"),
  head = $("#heading"),
  actions = $("#commands");
let s,
  design,
  lastVisit,
  entries = [],
  mode = "gallery",
  previousMode,
  archived = false,
  view = "sample";
let spread = false,
  zoom = 0,
  focus = false,
  print,
  queue,
  printAt = 0,
  saveState = "saved";
const set = (parent, ...children) => parent.replaceChildren(...children);
const ready = () => s?.writer?.flush();
const isTemplate = () => s.doc.kind === "template";
const presetsOnly = () => s.doc.id.startsWith("preset-");
const columns = () =>
  mode === "design" ||
  mode === "print" ||
  !spread ||
  innerWidth < 770 ||
  s.doc.w > s.doc.h ||
  s.doc.pages.length === 1
    ? 1
    : 2;
const anchor = () => Math.floor(s.index / columns()) * columns();
const closeSides = () => document.body.classList.remove("inspect-open", "nav-open", "hide-inspector");

function saveStatus(state, error) {
  saveState = state;
  const line = $("#saved");
  if (line) {
    line.textContent = { saved: s?.doc.rev ? "已保存" : "自动保存", pending: "保存中…", error: "未保存" }[state];
    line.classList.toggle("danger", state === "error");
  }
  const alert = $("#alert");
  alert.hidden = state !== "error";
  if (error)
    set(
      alert,
      el("span", null, error),
      button("save", "重试"),
      button("rescue", "另存副本"),
      button("backup", "导出备份")
    );
}
function activate(doc, next, index = writingPosition(doc)) {
  s = new Session(doc, saveStatus, next !== "gallery");
  s.index = Math.min(index, doc.pages.length - 1);
  spread = next === "gallery";
  design = new Designer(s, render, edit);
  saveStatus("saved");
  switchMode(next);
}
function rememberVisit() {
  if (s && !isTemplate() && s.doc.rev && !s.doc.archived)
    lastVisit = { book: s.doc.id, page: s.page.id };
}
function switchMode(next) {
  mode = next;
  view = s && (isTemplate() || mode === "gallery") ? "sample" : "mine";
  focus = false;
  zoom = 0;
  closeSides();
  if (s) s.selected = [];
  if (design) design.pen = false;
  render();
  if (next === "fill") focusWriting();
}
function focusWriting() {
  const field = stage.children[s.index - anchor()]?.querySelector("textarea.writing");
  if (!field || isTemplate()) return;
  field.focus({ preventScroll: true });
  field.setSelectionRange(field.value.length, field.value.length);
}
async function write() {
  if (s && !isTemplate()) {
    if (mode !== "fill") switchMode("fill");
    else focusWriting();
    return;
  }
  await ready();
  await refresh();
  const recent = entries.find((e) => e.id === lastVisit?.book && e.kind === "book" && !e.archived) || lastBook(entries);
  const doc = recent ? await openBook(recent.id) : firstJournal();
  const index = doc.id === lastVisit?.book ? doc.pages.findIndex((p) => p.id === lastVisit.page) : -1;
  activate(doc, "fill", index < 0 ? writingPosition(doc) : index);
}
async function refresh() {
  entries = await list();
}
async function gallery(id = presets[0].id) {
  await ready();
  rememberVisit();
  await refresh();
  const doc = presets.find((t) => t.id === id) || (await openBook(id));
  activate(doc, "gallery");
}
async function shelf() {
  await ready();
  rememberVisit();
  await refresh();
  s = null;
  switchMode("shelf");
}
async function open(id) {
  await ready();
  const doc = await openBook(id);
  activate(doc, doc.kind === "template" ? "design" : "fill");
}
async function create(doc, next) {
  await ready();
  await saveNew(doc);
  activate(doc, next);
}
function newDocument(kind) {
  const title = input(kind === "template" ? "未命名模板" : "我的手账");
  title.required = true;
  title.maxLength = 100;
  const size = dimensions({ w: 148, h: 210 });
  const start = select(
    { plain: "空白纸", lines: "横线纸", grid: "方格纸", dots: "点阵纸", columns: "竖栏纸" },
    "plain"
  );
  const first = select({ write: "直接书写", free: "空白设计页" }, "write");
  const fields = [label("名称", title), ...size.elements, label("底纸", start)];
  if (kind === "book") fields.push(label("起始版式", first));
  modal(
    kind === "template" ? "设计新模板" : "新建手账",
    fields,
    async () => {
      const doc = book(title.value.trim(), [page()], kind);
      [doc.w, doc.h] = size.read();
      doc.pages[0].ruling = start.value;
      const write = kind === "book" && first.value === "write";
      if (write) {
        const vertical = start.value === "columns";
        const w = vertical ? Math.floor((doc.w - 20) / 7) * 7 : doc.w - 24;
        const h = vertical ? doc.h - 24 : Math.floor((doc.h - 20) / 7) * 7;
        doc.pages[0].items.push(
          item("text", vertical ? doc.w - 14 - w : 12, vertical ? 12 : 14, w, h, {
            label: "从这里开始写",
            role: "journal",
            gap: 7,
            size: 4.9,
            direction: vertical ? "vertical-rl" : "horizontal-tb",
          })
        );
      }
      await create(doc, write ? "fill" : "design");
    },
    kind === "template" ? "开始设计" : "创建手账"
  );
}
async function useTemplate() {
  const source = s.doc;
  await ready();
  await refresh();
  if (source !== s?.doc) return;
  const titles = new Set(entries.filter((e) => e.kind === "book").map((e) => e.title));
  const base = source.title.slice(0, 110);
  let title = base;
  for (let i = 2; titles.has(title); i++) title = base + " · " + i;
  await create(duplicate(source, title, "book", true), "fill");
}
function saveTemplate() {
  const name = input(s.doc.title.slice(0, 114) + " · 版式");
  name.maxLength = 120;
  name.required = true;
  const message = "私人的填写、照片和手写笔迹会移除。固定文字、版式和模板示例会保留，请在分享前检查。";
  modal(
    "另存为我的模板",
    [label("名称", name), el("p", "hint", message)],
    async () => {
      await create(duplicate(s.doc, name.value.trim(), "template", true), "design");
    },
    "创建模板"
  );
}
function change(fn, kind = "page") {
  s.record(kind);
  fn();
  s.changed(kind);
  render();
}
function go(index) {
  if (mode === "print") printAt = clamp(index, 0, queue.length - 1);
  else {
    s.index = clamp(index, 0, s.doc.pages.length - 1);
    s.selected = [];
  }
  document.body.classList.remove("nav-open");
  render();
  if (mode === "fill") focusWriting();
}
function insertPage(how) {
  if (s.doc.pages.length >= 2000) return note("单本手账最多可收录 2000 页");
  const next = how === "blank" ? page() : newPage(s.page, how !== "copy");
  change(() => {
    s.doc.pages.splice(++s.index, 0, next);
    s.selected = [];
    if (how === "blank") mode = "design";
  }, "order");
  if (mode === "fill") focusWriting();
}
async function chooseInsert() {
  await refresh();
  const choices = [...presets, ...entries.filter((e) => e.kind === "template" && !e.archived)];
  const source = select(Object.fromEntries(choices.map((t) => [t.id, t.title])), choices[0].id);
  const position = select({ end: "手账末尾", current: "当前页之后" }, "end");
  const info = el("p", "hint");
  source.onchange = () => {
    const t = choices.find((v) => v.id === source.value);
    const count = t.pages?.length || t.count;
    info.textContent =
      `共 ${count} 页。` +
      (t.w === s.doc.w && t.h === s.doc.h
        ? "原模板和已有页面都会保留。"
        : "纸张尺寸不同，新页会随本册尺寸缩放。请检查文字和图形。");
  };
  source.onchange();
  modal(
    "从模板添加内页",
    [label("选择模板", source), label("插入位置", position), info],
    async () => {
      const tpl = presets.find((t) => t.id === source.value) || (await openBook(source.value));
      const inserted = pagesFromTemplate(s.doc, tpl);
      change(() => {
        s.index = position.value === "end" ? s.doc.pages.length : s.index + 1;
        s.doc.pages.splice(s.index, 0, ...inserted);
        s.selected = [];
      }, "order");
    },
    "插入"
  );
}
function pageMenu() {
  const d = modal("管理第 " + (s.index + 1) + " 页", []);
  const form = d.querySelector("form");
  const add = (name, run, icon, cls) =>
    form.append(
      button(
        () => {
          d.close();
          run();
        },
        name,
        icon,
        cls
      )
    );
  add("新增同版空页", () => insertPage("same"), "plus");
  add("从模板添加内页", safe(chooseInsert), "pages");
  add("复制本页及内容", () => insertPage("copy"), "copy");
  add("插入空白设计页", () => insertPage("blank"), "one");
  if (s.doc.pages.length > 1) {
    const index = input(s.index + 1, "number", 1, s.doc.pages.length, 1);
    form.append(
      row(
        label("移至第几页", index),
        button(() => {
          if (!index.reportValidity() || !index.value) return;
          d.close();
          change(() => {
            const [p] = s.doc.pages.splice(s.index, 1);
            s.index = +index.value - 1;
            s.doc.pages.splice(s.index, 0, p);
          }, "order");
        }, "移动")
      )
    );
    add(
      "删除本页",
      () =>
        ask(
          "删除当前页",
          "可以通过撤销恢复本次删除。",
          () => {
            change(() => {
              s.doc.pages.splice(s.index, 1);
              s.index = Math.min(s.index, s.doc.pages.length - 1);
              s.selected = [];
            }, "order");
          },
          "删除"
        ),
      "trash",
      "danger"
    );
  }
}
function bookName() {
  const field = input(s.doc.title);
  field.required = true;
  field.maxLength = 120;
  modal(
    "重命名",
    [label("名称", field)],
    () => {
      if (!field.value.trim()) throw new Error("名称不能为空");
      s.doc.title = field.value.trim();
      s.writer.change();
      render();
    },
    "保存"
  );
}
function resizeBook() {
  const size = dimensions(s.doc);
  modal(
    "调整整本尺寸",
    [...size.elements, el("p", "hint", "元素位置和尺寸将随纸张缩放。改变长宽比后请检查文字换行。")],
    () => {
      change(() => changeSize(s.doc, ...size.read()), "all");
    },
    "应用到整本"
  );
}
async function archive(id, active) {
  const doc = await openBook(id);
  doc.archived = active;
  await saveNew(doc);
  await refresh();
  render();
}
function bookCard(entry) {
  const c = el("article", "book-card");
  const choose = () => open(entry.id);
  const card = button(safe(choose), entry.title, null, "cover");
  card.dataset.skin = entry.cover;
  card.replaceChildren(
    el("small", null, "青 叶 笺"),
    el("strong", null, entry.title),
    el("span", null, entry.count + " 页")
  );
  const info = el("div", "book-desc");
  info.append(
    el("h3", null, entry.title),
    el("small", null, new Date(entry.modified).toLocaleDateString("zh-CN"))
  );
  c.append(
    card,
    row(
      info,
      ib(
        safe(() => archive(entry.id, !archived)),
        archived ? "恢复" : "归档",
        "archive"
      )
    )
  );
  return c;
}
function showShelf() {
  const shelf = $("#shelf");
  const list = entries.filter((e) => e.kind === "book" && !!e.archived === archived);
  const search = input("", "search");
  search.placeholder = "查找手账";
  const grid = el("div", "books");
  const paint = () => {
    const rows = list.filter((e) => e.title.toLowerCase().includes(search.value.toLowerCase()));
    set(grid, ...rows.map(bookCard));
    if (!rows.length) {
      const empty = el("section", "empty");
      empty.append(
        el("h2", null, search.value ? "没有匹配的手账" : archived ? "还没有已归档手账" : "从一页纸开始"),
        el(
          "p",
          "hint",
          search.value
            ? "换个名字试试。"
            : archived
              ? "归档后可以随时恢复。"
              : "可以挑选一份模板，也可以自己设计一页纸。"
        )
      );
      if (!archived && !search.value)
        empty.append(button("write", "直接写手账", "ink", "primary"), button("gallery", "挑选模板", "pages"));
      grid.append(empty);
    }
  };
  search.oninput = paint;
  const header = row(
    el("h1", null, archived ? "已归档" : "我的手账"),
    search,
    button(
      () => {
        archived = !archived;
        showShelf();
      },
      archived ? "返回书架" : "归档",
      "archive"
    )
  );
  set(shelf, header, grid);
  paint();
  set(
    actions,
    button("import", "导入", "upload"),
    button("markdown", "旧版笔记"),
    button("new", "新建手账", "plus", "primary")
  );
}
const templateCache = new Map();
function miniature(slot, doc) {
  const ratio = Math.min(40 / doc.w, 57 / doc.h);
  const box = el("span", "preview-wrap");
  box.style.width = doc.w * ratio + "px";
  box.style.height = doc.h * ratio + "px";
  const leaf = paper(doc, doc.pages[0], { view: "sample" });
  leaf.style.transform = "scale(" + (ratio * 25.4) / 96 + ")";
  box.append(leaf);
  set(slot, box);
}
const observed = new IntersectionObserver((records) => {
  for (const { target, isIntersecting } of records) {
    if (!isIntersecting) continue;
    observed.unobserve(target);
    const { key, rev } = target.dataset;
    openBook(key, true)
      .then((doc) => {
        if (templateCache.size > 48) templateCache.delete(templateCache.keys().next().value);
        templateCache.set(key, { rev, doc });
        if (target.isConnected) miniature(target, doc);
      })
      .catch(() => {
        target.title = "预览加载失败，点击重试打开";
      });
  }
});
function galleryList() {
  observed.disconnect();
  const custom = entries.filter((e) => e.kind === "template" && !e.archived);
  const nav = el("div", "nav-scroll");
  const all = [...presets, ...custom];
  const search = input("", "search");
  search.placeholder = "搜索模板";
  const paint = () => {
    nav.replaceChildren();
    for (const entry of all) {
      if (!entry.title.includes(search.value)) continue;
      if (entry === custom[0]) nav.append(el("h4", null, "我的模板"));
      const t = button(
        safe(() => gallery(entry.id)),
        entry.title,
        null,
        "template-tab"
      );
      const badge = el("span", "mini");
      badge.dataset.skin = entry.cover;
      badge.setAttribute("aria-hidden", "true");
      const cache = templateCache.get(entry.id);
      if (entry.pages || entry.id === s.doc.id) miniature(badge, entry.pages ? entry : s.doc);
      else if (cache?.rev === String(entry.rev)) miniature(badge, cache.doc);
      else {
        badge.dataset.key = entry.id;
        badge.dataset.rev = entry.rev;
        badge.append(el("span", "template-placeholder"));
        observed.observe(badge);
      }
      t.prepend(badge);
      t.classList.toggle("picked", entry.id === s.doc.id);
      nav.append(t);
    }
    if (!nav.childElementCount) nav.append(el("p", "hint", "没有匹配的模板"));
  };
  search.oninput = paint;
  const header = row(el("h3", null, "模板馆"), ib("import", "导入手账或模板", "upload"));
  set(left, header);
  if (all.length > 6) left.append(search);
  left.append(nav, button("new-template", "设计新模板", "plus", "soft"));
  paint();
  nav.querySelector(".picked")?.scrollIntoView({ block: "nearest" });
}
function paperControls() {
  const body = s.page.items.find((n) => n.type === "text" && !n.fixed &&
    (n.role === "journal" || (s.page.items.length === 1 && n.label === "从这里开始写")));
  if (!body) return;
  const vertical = body.direction !== "horizontal-tb";
  const direction = el("div", "seg direction");
  for (const [key, text] of [["horizontal-tb", "横写"], ["vertical-rl", "竖写"]]) {
    const b = button(() => {
      if (body.direction !== key) {
        change(() => {
          body.direction = key;
          for (const target of [s.page, body]) {
            if (["lines", "columns"].includes(target.ruling))
              target.ruling = key === "horizontal-tb" ? "lines" : "columns";
          }
        });
      }
      focusWriting();
    }, text);
    b.classList.toggle("picked", body.direction === key);
    b.setAttribute("aria-pressed", String(body.direction === key));
    direction.append(b);
  }
  const rule = vertical ? { columns: "竖栏纸" } : { lines: "横线纸" };
  const target = body.ruling === "plain" && s.page.ruling !== "plain" ? s.page : body;
  const paperType = select({ plain: "素纸", ...rule, grid: "方格纸", dots: "点阵纸" }, target.ruling);
  paperType.setAttribute("aria-label", "本页底纸");
  paperType.onchange = () => {
    change(() => { target.ruling = paperType.value; });
    focusWriting();
  };
  left.append(direction, paperType);
}
function pageList() {
  const nav = el("div", "nav-scroll");
  const scroll = left.querySelector(".nav-scroll")?.scrollTop || 0;
  const start = Math.max(0, s.index - 8),
    end = Math.min(s.doc.pages.length, s.index + 9);
  const jump = input(s.index + 1, "number", 1, s.doc.pages.length);
  jump.setAttribute("aria-label", "跳至页码");
  jump.onchange = () => {
    if (jump.checkValidity() && jump.value) go(+jump.value - 1);
  };
  if (start) nav.append(button(() => go(start - 1), "前面的页", "back"));
  for (let i = start; i < end; i++) {
    const p = s.doc.pages[i];
    const tab = button(() => go(i), "第 " + (i + 1) + " 页", null, "page-tab");
    tab.classList.toggle("picked", i === s.index);
    const pad = el("span", "thumb");
    pad.setAttribute("aria-hidden", "true");
    const scale = (Math.min(105 / s.doc.w, 134 / s.doc.h) * 25.4) / 96;
    pad.style.width = (s.doc.w * scale * 96) / 25.4 + "px";
    pad.style.height = (s.doc.h * scale * 96) / 25.4 + "px";
    pad.dataset.preview = p.id;
    pad.dataset.scale = scale;
    tab.prepend(pad);
    nav.append(tab);
  }
  if (end < s.doc.pages.length) nav.append(button(() => go(end), "后面的页", "next"));
  set(left, row(el("h3", null, "内页"), ib("pages", "管理页面", "more")), nav);
  if (mode === "fill" && !isTemplate()) {
    paperControls();
    left.append(button("insert", "从模板加页", "pages", "soft"));
  } else left.append(button("add", "同版新页", "plus", "soft"));
  if (s.doc.pages.length > 8) left.insertBefore(row(jump, el("small", null, "/ " + s.doc.pages.length)), nav);
  nav.scrollTop = scroll;
  nav.querySelector(".picked")?.scrollIntoView({ block: "nearest" });
  drawThumbnails();
}
let thumbTimer;
function drawThumbnails(only) {
  for (const slot of left.querySelectorAll("[data-preview]")) {
    if (only && slot.dataset.preview !== only) continue;
    const p = s.doc.pages.find((a) => a.id === slot.dataset.preview);
    if (!p) continue;
    const thumb = paper(s.doc, p, { view });
    thumb.style.transform = "scale(" + slot.dataset.scale + ")";
    set(slot, thumb);
  }
}
function setContent(n, value, typing = false) {
  s.record("page", typing ? n.id : null);
  const key = n.fixed ? "content" : view === "sample" ? "sample" : "value";
  if (value === undefined) delete n[key];
  else n[key] = value;
  s.changed();
  clearTimeout(thumbTimer);
  dirtyThumbs.add(s.page.id);
  thumbTimer = setTimeout(() => {
    if (s) for (const id of dirtyThumbs) drawThumbnails(id);
    dirtyThumbs.clear();
  }, 700);
  historyButtons();
}
function edit(n) {
  editField(n, view, (value) => {
    setContent(n, value);
    render();
  });
}
function continuation(piece) {
  const sid = piece.closest(".leaf").dataset.page;
  const index = s.doc.pages.findIndex((p) => p.id === sid);
  const p = s.doc.pages[index],
    field = p.items.findIndex((n) => n.id === piece.dataset.item);
  const pages = flowPages(s.doc, p, field, 2001 - s.doc.pages.length);
  if (pages.length < 2) return note("当前文字适合本页。");
  ask(
    "将全文分到 " + pages.length + " 页",
    "在当前页之后插入同版新页，只续写这个文本框。其他页面和原记录会保留。",
    () => {
      change(() => {
        s.doc.pages.splice(index, 1, ...pages);
        s.index = index + pages.length - 1;
      }, "all");
    },
    "续页"
  );
}
function check(field) {
  requestAnimationFrame(() => {
    if (!field.isConnected) return;
    const over = overflowing(field);
    const piece = field.closest(".piece");
    piece.classList.toggle("overrun", over);
    const warning = $("#overflow");
    const first = stage.querySelector(".overrun");
    warning.hidden = !first;
    if (!first) return;
    set(warning, el("span", null, "文字超出书写区，请调整版式"));
    if (mode === "fill" && !isTemplate() && first.matches(".fillable.kind-text"))
      warning.append(
        button(
          safe(() => continuation(first)),
          "自动续页"
        )
      );
  });
}
function fit() {
  if (!s || !stage.firstElementChild) return;
  const w = mode === "print" ? queue[printAt].w : s.doc.w * stage.children.length;
  const h = mode === "print" ? queue[printAt].h : s.doc.h;
  const room = innerWidth < 600 ? 24 : 56;
  const scale =
    zoom ||
    Math.max(0.05, (Math.min((board.clientWidth - room) / w, (board.clientHeight - room) / h) * 25.4) / 96);
  stage.style.width = (w * scale * 96) / 25.4 + "px";
  stage.style.height = (h * scale * 96) / 25.4 + "px";
  stage.style.setProperty("--scale", scale);
  for (const [i, leaf] of Array.from(stage.children).entries())
    leaf.style.left = (i * 100) / stage.children.length + "%";
  $("#zoom").textContent = Math.round(100 * scale) + "%";
  stage.dataset.scale = scale;
}
function drawStage() {
  set(stage);
  if (mode === "print") stage.append(physical(s.doc, queue[printAt], print));
  else {
    const start = anchor();
    for (let i = start; i < Math.min(start + columns(), s.doc.pages.length); i++) {
      const actions = mode === "fill" ? { update: setContent, edit, check } : null;
      const sheet = paper(s.doc, s.doc.pages[i], { view, actions, design: mode === "design" });
      if (mode === "design") design.mount(sheet);
      if (mode === "fill" && !isTemplate()) {
        if (!s.doc.pages[i].items.length) {
          sheet.append(button("start", "点这里开始写", "ink", "blank-start"));
        }
        sheet.addEventListener("click", (event) => {
          if (event.target === sheet) sheet.querySelector(".journal-body textarea")?.focus();
        });
      }
      const choose = () => {
        if (s.index === i) return;
        s.index = i;
        left
          .querySelectorAll(".page-tab")
          .forEach((b) => b.classList.toggle("picked", b.firstChild.dataset.preview === s.page.id));
      };
      sheet.addEventListener("pointerdown", choose, true);
      sheet.addEventListener("focusin", choose);
      stage.append(sheet);
    }
  }
  stage.classList.toggle("spread", stage.children.length === 2);
  if (mode === "design") design.highlight();
  stage.querySelectorAll(".writing").forEach(check);
  fit();
}
function historyButtons() {
  for (const cmd of ["undo", "redo"]) {
    const b = actions.querySelector(`[data-do="${cmd}"]`);
    if (b) b.disabled = !s[cmd].length;
  }
}
function controls() {
  const { doc } = s;
  const title = button("rename", doc.title, null, "title");
  const saved = button("save", "保存", null, "subtle");
  saved.id = "saved";
  if (mode === "gallery") {
    set(head, el("b", null, doc.title));
    const choices = el("div", "seg");
    for (const [id, text] of [
      ["sample", "看样张"],
      ["blank", "看空白"],
    ]) {
      const b = button(() => {
        view = id;
        render();
      }, text);
      b.classList.toggle("picked", id === view);
      choices.append(b);
    }
    head.append(choices);
    set(
      actions,
      button("design", "改版式", "layout", "compact"),
      button("print", "打印预览", "print", "compact"),
      button("use", "用这份模板写", null, "primary")
    );
    if (!presetsOnly()) actions.append(ib("backup", "下载模板", "download"));
    galleryList();
  } else if (mode === "print") {
    set(head, el("b", null, "打印预览"));
    set(
      actions,
      button("return", "返回", "back"),
      button("pdf", demo ? "打印" : "导出 PDF", "download", "primary")
    );
    queue = sheets(doc, print);
    printAt = Math.min(queue.length - 1, printAt);
    const form = el("div", "form");
    form.append(
      ...printOptions(doc, print, () => {
        try {
          sheets(doc, print);
        } catch (err) {
          print.copies = 1;
          note(err.message);
        }
        printAt = 0;
        render();
      })
    );
    set(left, el("h3", null, "内页与印刷"), form);
  } else {
    set(head, title, saved);
    if (isTemplate()) head.append(el("span", "template-info", mode === "design" ? "设计模板" : "编辑示例"));
    saveStatus(saveState);
    set(actions, ib("undo", "撤销", "undo"), ib("redo", "重做", "redo"));
    historyButtons();
    if (mode === "design") {
      actions.append(button("fill", isTemplate() ? "填写示例" : "返回书写", "ink", "soft compact"));
      design.toolbar(tools);
    } else actions.append(button("design", "改版式", "layout", "compact"));
    if (isTemplate()) actions.append(button("use", "用这份模板写", null, "primary"));
    else if (mode === "fill") actions.append(button("add", "加一页", "plus", "primary"));
    actions.append(button("print", "打印预览", "print", "compact"), ib("more", "更多操作", "more"));
    pageList();
  }
  const total = mode === "print" ? queue.length : doc.pages.length;
  const pos = mode === "print" ? printAt : anchor();
  const cols = columns();
  const next = ib("next", "下一页", "next"),
    prev = ib("prev", "上一页", "back");
  prev.disabled = pos === 0;
  next.disabled = pos + cols >= total;
  const label = pos + 1 + (cols === 2 && pos + 1 < total ? " – " + (pos + 2) : "") + " / " + total;
  const size = mode === "print" ? queue[printAt] : doc;
  const paperTitle = sizeName(size);
  const detail = el(
    "span",
    "dimensions",
    (paperTitle === "other" ? "" : paperTitle + "　") + size.w + " × " + size.h + " mm"
  );
  const pager = row(prev, el("span", "counter", label), next);
  const reset = button("fit", "适应窗口");
  reset.id = "zoom";
  const scale = row(button("minus", "−"), reset, button("plus", "＋"));
  if (mode !== "print" && mode !== "design" && total > 1 && innerWidth >= 770 && doc.w <= doc.h)
    scale.prepend(ib("spread", spread ? "单页" : "双页", spread ? "one" : "pages"));
  if (mode === "fill") scale.append(ib("focus", focus ? "退出专注" : "专注模式", "focus"));
  set(foot, detail, pager, scale);
  foot.prepend(button("nav", mode === "print" ? "设置" : mode === "gallery" ? "选模板" : "内页", "menu"));
  if (mode === "design") foot.append(ib("inspect", "图层属性", "layout"));
}
const dirtyThumbs = new Set();
function render() {
  clearTimeout(thumbTimer);
  dirtyThumbs.clear();
  $("#overflow").hidden = true;
  const home = mode === "shelf";
  document.body.dataset.mode = mode;
  document.body.classList.toggle("focus", focus);
  $("#workspace").hidden = home;
  $("#shelf").hidden = !home;
  $("#tabs")
    .querySelectorAll("button")
    .forEach((b) =>
      b.classList.toggle(
        "current",
        b.dataset.do === (home ? "shelf" : isTemplate() ? "gallery" : "write")
      )
    );
  for (const section of [head, actions, tools, right]) set(section);
  right.hidden = tools.hidden = mode !== "design";
  if (home) {
    set(stage);
    set(left);
    showShelf();
    return;
  }
  set($("#shelf"));
  controls();
  drawStage();
}
function more() {
  const d = modal("更多操作", []);
  const form = d.querySelector("form");
  const link = (action, title, icon) =>
    form.append(
      button(
        () => {
          d.close();
          execute(action);
        },
        title,
        icon
      )
    );
  link("rename", "重命名", "ink");
  link("pages", "管理页面", "pages");
  link("copy", "复制整本", "copy");
  if (!isTemplate()) link("template", "另存为模板", "layout");
  else link("use", "从模板新建手账", "plus");
  link("backup", isTemplate() ? "导出模板 .qyt" : "备份手账 .qyj", "download");
  if (!isTemplate()) link("md-export", "导出 Markdown 文字", "text");
  link("import", "导入手账、模板或 Markdown", "upload");
  link("markdown", "旧版笔记（Markdown）", "one");
  if (isTemplate()) link("gallery", "返回模板馆", "back");
}
async function markdownExport() {
  const text = s.doc.pages
    .map((p) =>
      p.items
        .map((n) => {
          const v = displayed(n, "mine");
          if (n.type === "text" || n.type === "date") return v;
          if (n.type === "check" && v?.text) return "- [" + (v.done ? "x" : " ") + "] " + v.text;
          if (n.type === "clock") return v?.map((e) => "- " + e.name).join("\n");
          return "";
        })
        .filter(Boolean)
        .join("\n\n")
    )
    .join("\n\n<!-- pagebreak -->\n\n");
  await download(new Blob([text], { type: "text/markdown;charset=utf-8" }), s.doc.title + ".md");
}
async function importFile(file) {
  if (!file) return;
  await ready();
  if (/\.md$/i.test(file.name)) {
    // Import a separate plain-text copy without rewriting the source file.
    const data = await file.text(),
      parts = data.split(/<!--\s*pagebreak\s*-->/i);
    const doc = book(file.name.slice(0, -3) || "笔记", []);
    for (const value of parts) {
      const p = page([item("text", 12, 12, 124, 186, { size: 5, gap: 9, ruling: "lines", value })]);
      doc.pages.push(...flowPages(doc, p, 0, 2000 - doc.pages.length));
    }
    await create(doc, "fill");
    note("已按原文导入副本。原文件仍可用 Markdown 编辑器打开。");
  } else {
    const doc = await unpack(await file.text());
    activate(doc, doc.kind === "template" ? "design" : "fill");
  }
}
const commands = {
  write,
  start: () => {
    if (mode !== "fill" || s.page.items.length) return;
    change(() => {
      s.page.items.push(item("text", 12, 12, s.doc.w - 24, s.doc.h - 24, {
        role: "journal",
        label: "从这里开始写",
        direction: s.page.ruling === "columns" ? "vertical-rl" : "horizontal-tb",
        gap: s.page.gap,
        size: 4.9,
      }));
    });
    focusWriting();
  },
  shelf: () => {
    archived = false;
    return shelf();
  },
  gallery: () => gallery(),
  new: () => newDocument("book"),
  "new-template": () => newDocument("template"),
  use: useTemplate,
  template: saveTemplate,
  design: async () => {
    if (mode !== "gallery") return switchMode("design");
    if (!presetsOnly()) return open(s.doc.id);
    await create(duplicate(s.doc, s.doc.title + " · 自定", "template"), "design");
  },
  fill: () => switchMode("fill"),
  size: resizeBook,
  rename: bookName,
  pages: pageMenu,
  prev: () => go(mode === "print" ? printAt - 1 : anchor() - columns()),
  next: () => go(mode === "print" ? printAt + 1 : anchor() + columns()),
  add: () => insertPage("same"),
  insert: chooseInsert,
  more,
  save: async () => {
    if (!s.doc.rev && !s.writer.busy) s.writer.change();
    await ready();
    note("已保存到本机");
  },
  undo: () => {
    s.restore(true);
    render();
  },
  redo: () => {
    s.restore(false);
    render();
  },
  nav: () => {
    document.body.classList.remove("inspect-open");
    document.body.classList.toggle("nav-open");
  },
  inspect: () => {
    document.body.classList.remove("nav-open");
    document.body.classList.toggle(innerWidth <= 960 ? "inspect-open" : "hide-inspector");
  },
  focus: () => {
    focus = !focus;
    render();
  },
  spread: () => {
    spread = !spread;
    zoom = 0;
    render();
  },
  fit: () => {
    zoom = 0;
    fit();
  },
  minus: () => {
    zoom = Math.max(0.1, +stage.dataset.scale / 1.15);
    fit();
  },
  plus: () => {
    zoom = Math.min(4, +stage.dataset.scale * 1.15);
    fit();
  },
  print: async () => {
    await ready();
    previousMode = mode;
    print = {
      index: s.index,
      scope: "all",
      date: localDate(),
      copies: 1,
      step: "day",
      mono: false,
      binding: 0,
      two: false,
      view: isTemplate() ? "blank" : "mine",
    };
    printAt = 0;
    switchMode("print");
  },
  return: () => switchMode(previousMode),
  pdf: async () => {
    const b = actions.querySelector('[data-do="pdf"]');
    b.disabled = true;
    b.textContent = demo ? "正在打印" : "正在生成…";
    try {
      if (await exportPDF(copy(s.doc), copy(print))) note(demo ? "已打开打印" : "PDF 已生成");
    } finally {
      if (b.isConnected) render();
    }
  },
  copy: () => create(duplicate(s.doc, s.doc.title + " · 副本"), mode),
  rescue: async () => {
    const doc = duplicate(s.doc, s.doc.title.slice(0, 108) + " · 恢复副本");
    await saveNew(doc);
    activate(doc, mode);
    note("副本已保存，原版本未改动");
  },
  backup: async () => {
    const snapshot = copy(s.doc);
    const data = await pack(snapshot);
    await download(
      new Blob([data], { type: "application/json" }),
      snapshot.title + (snapshot.kind === "template" ? ".qyt" : ".qyj")
    );
  },
  import: () => $("#import-file").click(),
  "md-export": () =>
    ask("导出文字", "保留文字、日期和任务。照片、笔迹及自由版式请使用整本备份。", markdownExport, "导出"),
  markdown: async () => {
    await ready();
    location.assign("./markdown.html");
  },
};
const execute = safe((cmd) => commands[cmd]());
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-do]");
  if (b) execute(b.dataset.do);
  else if (![left, right, tools, $("#dialog")].some((area) => e.composedPath().includes(area)))
    document.body.classList.remove("nav-open", "inspect-open");
});
$("#import-file").onchange = safe(async (e) => {
  const [file] = e.target.files;
  e.target.value = "";
  await importFile(file);
});
document.addEventListener("keydown", (e) => {
  if (e.isComposing || $("#dialog").open || !s) return;
  const ctrl = e.ctrlKey || e.metaKey;
  const key = e.key.toLowerCase();
  if (ctrl && key === "s" && s.writer) {
    e.preventDefault();
    execute("save");
    return;
  }
  if (e.target.closest("input,textarea,select")) return;
  if (e.key === "Escape") {
    closeSides();
    if (mode === "print") execute("return");
    else if (focus) execute("focus");
    else if (mode === "design") {
      design.pen = false;
      design.pick(null);
      render();
    }
    return;
  }
  if (ctrl && s.writer && ["z", "y"].includes(key)) {
    e.preventDefault();
    execute(e.shiftKey || key === "y" ? "redo" : "undo");
    return;
  }
  if (mode === "design" && s.selected.length) {
    if (["Backspace", "Delete"].includes(e.key)) {
      e.preventDefault();
      design.remove();
      return;
    }
    if (ctrl && key === "d") {
      e.preventDefault();
      design.arrange("copy");
      return;
    }
    if (key.startsWith("arrow")) {
      e.preventDefault();
      design.nudge((key === "arrowright") - (key === "arrowleft"), (key === "arrowdown") - (key === "arrowup"));
      return;
    }
  }
  if (e.key === "ArrowLeft") execute("prev");
  if (e.key === "ArrowRight") execute("next");
});
new ResizeObserver(fit).observe(board);
let width = innerWidth;
window.addEventListener("resize", () => {
  if (width !== innerWidth && s) {
    const redraw = [600, 770, 960].some((limit) => width < limit !== innerWidth < limit);
    width = innerWidth;
    if (redraw) render();
  }
});
window.addEventListener("beforeunload", (e) => {
  if (s?.writer?.busy) {
    e.preventDefault();
    e.returnValue = "";
    ready().catch(report);
  }
});
window.qyPrepareClose = async () => {
  try {
    document.activeElement?.blur();
    await ready();
    return true;
  } catch (error) {
    report(error);
    return false;
  }
};
document.addEventListener("visibilitychange", () => {
  if (document.hidden) ready()?.catch(report);
});
if (!demo) {
  const ping = () => fetch("/api/heartbeat", { cache: "no-store" }).catch(() => {});
  ping();
  setInterval(ping, 2200);
  window.addEventListener("pagehide", () => navigator.sendBeacon("/api/client-gone", "{}"));
}
async function init() {
  if (new URLSearchParams(location.search).has("open")) return;
  try {
    await write();
  } catch (err) {
    activate(presets[0], "gallery");
    ask(
      "手账库暂时无法打开",
      err.message + "。请检查本地服务或目录权限。",
      () => location.reload(),
      "重新连接"
    );
  }
}
init();
