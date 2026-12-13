import { el } from "./paper.js";
export const $ = (selector) => document.querySelector(selector);
const icons = {
  folio: "M10 3 6 21M18 3l-4 18M4 9h17M3 15h17",
  plus: "M12 5v14M5 12h14",
  back: "M14 5l-7 7 7 7",
  next: "M10 5l7 7-7 7",
  print: "M6 9V3h12v6M6 17H3V9h18v8h-3M6 14h12v7H6zM17 12h1",
  layout: "M3 4h18v16H3zM10 4v16M10 11h11",
  text: "M4 7V4h16v3M12 4v16M8 20h8",
  date: "M3 6h18v15H3zM3 10h18M8 3v5M16 3v5M8 15h2",
  check: "M4 5h16v15H4zM8 12l3 3 6-6",
  photo: "M3 4h18v16H3zM3 17l6-6 5 5 3-3 4 4M14 9h1v1h-1z",
  shape: "M4 4h11v11H4zM15 9a6 6 0 1 1-6 6",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 6v6l4 2",
  month: "M3 5h18v15H3zM3 10h18M3 15h18M9 10v10M15 10v10M7 3v4M17 3v4",
  seal: "M4 17h16M5 21h14M3 15c0-4 6-3 6-6l-1-3a4 4 0 0 1 8 0l-1 3c0 3 6 2 6 6z",
  paper: "M4 4h16v16H4zM4 9h16M4 14h16M9 4v16M14 4v16",
  ink: "M4 17L17 4l3 3L7 20l-4 1zM14 7l3 3",
  undo: "M10 6l-6 6 6 6M4 12h10q6 0 6 6",
  redo: "M14 6l6 6-6 6M20 12H10q-6 0-6 6",
  copy: "M8 8h12v13H8zM16 8V3H3v13h5",
  close: "M6 6l12 12M18 6L6 18",
  more: "M4 12h1M11.5 12h1M19 12h1",
  download: "M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4",
  upload: "M12 16V4m-5 5 5-5 5 5M4 16v4h16v-4",
  focus: "M4 9V4h5M15 4h5v5M4 15v5h5M20 15v5h-5",
  pages: "M2 5q5-2 10 0 5-2 10 0v15q-5-2-10 0-5-2-10 0zM12 5v15",
  one: "M5 3h14v18H5z",
  menu: "M3 6h18M3 12h18M3 18h18",
  archive: "M3 4h18v4H3zM5 8v12h14V8M10 12h4",
  trash: "M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7",
  lock: "M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3",
  tick: "M4 12l5 5L20 6",
  art: "M3 18 9 8l4 7 3-4 5 7H3zM18 5a2 2 0 1 1-4 0 2 2 0 1 1 4 0",
};
export function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(svg.namespaceURI, "path");
  path.setAttribute("d", icons[name]);
  svg.append(path);
  return svg;
}
export function button(command, label, symbol, cls = "") {
  const b = el("button", cls);
  b.type = "button";
  b.title = label;
  b.setAttribute("aria-label", label);
  if (typeof command === "function") b.onclick = command;
  else if (command) b.dataset.do = command;
  if (symbol) b.append(icon(symbol));
  if (!b.classList.contains("icon")) b.append(el("span", "btn-name", label));
  return b;
}
export const ib = (cmd, label, symbol) => button(cmd, label, symbol, "icon");
export function row(...children) {
  const r = el("div", "row");
  r.append(...children);
  return r;
}
export function label(title, control) {
  const wrap = el("label", control.type === "checkbox" ? "switch" : "control");
  wrap.append(el("span", null, title), control);
  return wrap;
}
export function input(value, type = "text", min, max, step) {
  const f = el("input");
  f.type = type;
  if (type === "checkbox") f.checked = !!value;
  else f.value = value ?? "";
  if (min != null) f.min = min;
  if (max != null) f.max = max;
  if (step != null) f.step = step;
  return f;
}
export function select(map, value) {
  const s = el("select");
  for (const [key, name] of map instanceof Map ? map : Object.entries(map)) s.add(new Option(name, key));
  s.value = value;
  return s;
}
export const read = (f) =>
  f.type === "checkbox" ? f.checked : f.type === "number" ? f.valueAsNumber : f.value;
export function note(text) {
  const n = $("#notice");
  n.textContent = text;
  n.hidden = !text;
  clearTimeout(note.timeout);
  note.timeout = setTimeout(() => (n.hidden = true), 3200);
}
export function report(err) {
  const pane = $("#dialog");
  if (pane.open) {
    const msg = pane.querySelector(".problem") || el("div", "problem");
    msg.textContent = err.message || String(err);
    pane.append(msg);
  } else note(err.message || String(err));
}
export function safe(fn) {
  return (...args) =>
    Promise.resolve()
      .then(() => fn(...args))
      .catch(report);
}
export function modal(title, children, submit, ok = "确定") {
  const d = $("#dialog");
  const header = row(
    el("h2", null, title),
    ib(() => d.close(), "关闭", "close")
  );
  const form = el("form", "form");
  form.append(...children);
  if (submit) {
    const confirm = button(null, ok, null, "primary");
    confirm.type = "submit";
    form.append(
      row(
        button(() => d.close(), "取消"),
        confirm
      )
    );
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (confirm.disabled) return;
      confirm.disabled = true;
      try {
        if ((await submit()) !== false && d.contains(form)) d.close();
      } catch (err) {
        report(err);
      } finally {
        confirm.disabled = false;
      }
    };
  }
  d.replaceChildren(header, form);
  if (!d.open) d.showModal();
  const f = form.querySelector("input:not([type=checkbox]),textarea");
  if (f) {
    f.focus();
    if (f.type === "text") f.select();
  }
  return d;
}
export function ask(title, hint, run, ok = "确定") {
  modal(title, [el("p", "hint", hint)], run, ok);
}
