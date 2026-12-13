// The editor, thumbnails and PDF all use this renderer. No screen measurements
// participate in pagination or placement.
import { displayed, fonts, monthGrid } from "./model.js";
import { photo } from "./library.js";
import { illustration, embed } from "./art.js";

export function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
}
const mm = (x) => x + "mm";
function svg(tag, attrs, text) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  if (text != null) node.textContent = text;
  return node;
}
export function position(box, n) {
  Object.assign(box.style, {
    left: mm(n.x),
    top: mm(n.y),
    width: mm(n.w),
    height: mm(n.h),
    transform: `rotate(${n.angle}deg)`,
  });
}
function ruling(box, n) {
  box.dataset.lines = n.ruling;
  box.style.setProperty("--pitch", mm(n.gap));
}
function dial(events, mono) {
  const s = svg("svg", { viewBox: "-61 -61 122 122", class: "dial" });
  const xy = (hour, r) => [Math.sin((Math.PI * hour) / 12) * r, -Math.cos((Math.PI * hour) / 12) * r];
  const colors = ["#88aa94", "#d4af6b", "#b96c51", "#8294aa", "#b1af78"];
  for (const [index, e] of (events || []).entries()) {
    const start = e.start,
      end = e.end > start ? e.end : e.end + 24;
    const a = (start + end) / 2;
    const sector = `M${xy(start, 47)} A47 47 0 0 1 ${xy(a, 47)} A47 47 0 0 1 ${xy(end, 47)}
      L${xy(end, 26)} A26 26 0 0 0 ${xy(a, 26)} A26 26 0 0 0 ${xy(start, 26)}Z`;
    s.append(svg("path", { d: sector, opacity: 0.8, fill: mono ? "#c0c0c0" : colors[index % colors.length] }));
    const [x, y] = xy(a, 36);
    if (end - start >= 1.5)
      s.append(
        svg(
          "text",
          { x, y, "font-size": 3.7 },
          Array.from(e.name)
            .slice(0, Math.floor((end - start) * 1.6))
            .join("")
        )
      );
  }
  for (const r of [26, 47, 50])
    s.append(svg("circle", { r, fill: "none", stroke: "currentColor", "stroke-width": 0.25 }));
  for (let i = 0; i < 96; i++) {
    const [x1, y1] = xy(i / 4, i % 4 ? 48 : 26),
      [x2, y2] = xy(i / 4, 50);
    s.append(svg("line", { x1, y1, x2, y2, stroke: "currentColor", "stroke-width": 0.17, opacity: 0.7 }));
    if (!(i % 8)) {
      const [x, y] = xy(i / 4, 55);
      s.append(svg("text", { x, y, "font-size": 4.6 }, String(i / 4).padStart(2, "0")));
    }
  }
  if (events?.length) {
    s.append(
      svg(
        "text",
        { x: 0, y: -3, "font-size": 6 },
        events.length === 1 ? Array.from(events[0].name).slice(0, 7).join("") : "今日时光"
      )
    );
    s.append(
      svg(
        "text",
        { x: 0, y: 6, "font-size": 4 },
        events.length === 1
          ? timeLabel(events[0].start) + " — " + timeLabel(events[0].end)
          : events.length + " 段记录"
      )
    );
  }
  return s;
}
export function timeLabel(hours) {
  const mins = Math.round(hours * 60);
  return [Math.floor(mins / 60), mins % 60].map((v) => String(v).padStart(2, "0")).join(":");
}
function calendar(n, data, update, actions) {
  const grid = el("div", "calendar");
  const month = data?.month;
  const heading = el(update ? "button" : "div", "month-head", month?.replace("-", " 年 ") + " 月");
  if (!month) heading.textContent = update ? "选择月份" : "　　年　　　月";
  if (update) heading.onclick = () => actions.edit(n);
  grid.append(heading);
  const monday = !n.sunday;
  for (const d of monday ? "一二三四五六日" : "日一二三四五六") grid.append(el("span", "weekday", d));
  const { start, count } = month ? monthGrid(month, monday) : { start: 0, count: 0 };
  const days = { ...data?.days };
  for (let i = 0; i < 42; i++) {
    const day = i - start + 1,
      valid = day > 0 && day <= count;
    const cell = el(valid && update ? "button" : "span", "day", valid ? day : "");
    if (valid) {
      cell.classList.toggle("marked", !!days[day]);
      if (update) {
        cell.setAttribute("aria-label", day + " 日打卡");
        cell.setAttribute("aria-pressed", String(!!days[day]));
        cell.onclick = () => {
          days[day] = !days[day];
          update({ month, days: { ...days } });
          cell.setAttribute("aria-pressed", String(days[day]));
          cell.classList.toggle("marked", days[day]);
        };
      }
    }
    grid.append(cell);
  }
  return grid;
}
function writing(n, value, update, actions) {
  const field = el(update ? "textarea" : "div", "writing");
  const text = n.type === "check" ? value?.text : value;
  if (!update) {
    field.textContent = text || "";
    return field;
  }
  field.value = text || "";
  field.placeholder = n.label;
  field.setAttribute("aria-label", n.label);
  field.spellcheck = false;
  field.oninput = (e) => {
    update(field.value, true);
    if (!e.isComposing) actions.check(field);
  };
  field.oncompositionend = () => actions.check(field);
  return field;
}
function drawBody(box, n, o) {
  const v = displayed(n, o.view, o.date);
  const update = o.actions && !n.fixed ? (value, typing = false) => o.actions.update(n, value, typing) : null;
  if (update) box.classList.add("fillable");
  const body = el("div", "piece-body");
  Object.assign(body.style, {
    fontFamily: fonts[n.font],
    fontSize: mm(n.size),
    lineHeight: mm(n.gap),
    color: n.color,
    opacity: n.opacity,
    textAlign: n.align,
    letterSpacing: mm(n.spacing || 0),
  });
  ruling(body, n);
  box.append(body);
  switch (n.type) {
    case "folio":
      body.append(el("span", null, String(o.folio || 1).padStart(2, "0")));
      break;
    case "text": {
      const f = writing(n, v, update, o.actions);
      f.style.writingMode = n.direction;
      if (n.direction === "vertical-lr" && n.ruling === "columns") body.style.backgroundPosition = "left top";
      if (n.bold) f.style.fontWeight = "bold";
      body.append(f);
      break;
    }
    case "check": {
      let done = !!v?.done,
        text = v?.text || "";
      const tick = el(update ? "button" : "span", "tick", done ? "✓" : "");
      if (update) {
        tick.setAttribute("aria-label", "勾选" + n.label);
        tick.setAttribute("aria-pressed", String(done));
        tick.onclick = () => {
          done = !done;
          tick.textContent = done ? "✓" : "";
          tick.setAttribute("aria-pressed", String(done));
          update({ text, done });
        };
      }
      body.append(
        tick,
        writing(
          n,
          v,
          update
            ? (t) => {
                text = t;
                update({ text, done }, true);
              }
            : null,
          o.actions
        )
      );
      break;
    }
    case "date": {
      const date = el(
        update ? "button" : "div",
        "date-field",
        v ? String(v).replace(/^(\d+)-(\d+)-(\d+)$/, "$1 年 $2 月 $3 日") : update ? n.label : ""
      );
      if (update) date.onclick = () => o.actions.edit(n);
      body.append(date);
      break;
    }
    case "seal":
      body.style.background = n.color;
      body.append(el("span", "red-seal", v || "印"));
      break;
    case "shape":
      body.style.background = n.color;
      body.style.borderRadius = n.round ? "50%" : "";
      break;
    case "art":
    case "photo": {
      const img = el("img");
      img.alt = "";
      img.draggable = false;
      if (n.round) body.style.borderRadius = "50%";
      if (n.frame && !v) body.classList.add("photo-frame");
      if (n.type === "art" || v) {
        if (n.type === "art" || v === "leaf") {
          const url = illustration(v);
          if (o.jobs)
            o.jobs.push(
              embed(url).then((src) => {
                img.src = src;
              })
            );
          else img.src = url;
        } else {
          const task = photo(v, o.full).then((src) => {
            img.src = src;
            return img.decode();
          });
          if (o.jobs) o.jobs.push(task);
          else
            task.catch(() => {
              img.replaceWith(el("span", "missing", "图片读取失败"));
            });
          img.style.objectFit = n.fit === "contain" ? "contain" : "cover";
          img.style.objectPosition = `${n.focusX ?? 50}% ${n.focusY ?? 50}%`;
        }
        body.append(img);
      }
      if (update) {
        const change = el("button", "photo-control", v ? "更换照片" : "＋ " + n.label);
        change.classList.toggle("over", !!v);
        change.onclick = () => o.actions.edit(n);
        body.append(change);
      }
      break;
    }
    case "clock": {
      body.append(dial(v, o.mono));
      if (update) {
        const open = el("button", "dial-control", v?.length ? "调整时段" : "＋ 添加时段");
        open.onclick = () => o.actions.edit(n);
        body.append(open);
      }
      break;
    }
    case "month":
      body.append(calendar(n, v, update, o.actions));
      break;
    case "ink": {
      if (!v) break;
      const ink = svg("svg", { viewBox: "0 0 100 100", preserveAspectRatio: "none" });
      ink.append(
        svg("polyline", {
          points: v,
          fill: "none",
          stroke: n.color,
          "stroke-linecap": "round",
          "stroke-linejoin": "round",
          "stroke-width": (n.size * 96) / 25.4,
          "vector-effect": "non-scaling-stroke",
        })
      );
      body.append(ink);
      break;
    }
  }
}
export function renderPiece(n, options = {}) {
  const box = el("div", "piece kind-" + n.type);
  if (n.role === "journal" && n.type === "text") box.classList.add("journal-body");
  box.dataset.item = n.id;
  position(box, n);
  drawBody(box, n, options);
  if (options.design && !n.fixed && !displayed(n, options.view) && n.type !== "ink") {
    const guide = el("span", "design-hint", n.label);
    if (n.type === "text") guide.style.writingMode = n.direction;
    box.append(guide);
  }
  return box;
}
export function paper(doc, p, options = {}) {
  const sheet = el("div", "leaf");
  sheet.dataset.page = p.id;
  sheet.style.width = mm(doc.w);
  sheet.style.height = mm(doc.h);
  sheet.style.backgroundColor = (options.print && !options.paperColor) || options.mono ? "#ffffff" : p.bg;
  ruling(sheet, p);
  const context = { ...options, folio: options.folio || doc.pages?.indexOf(p) + 1 || 1 };
  for (const n of p.items) {
    if ((options.print && !n.print) || (options.mono && n.type === "art")) continue;
    sheet.append(renderPiece(n, context));
  }
  if (options.mono) sheet.classList.add("economy");
  return sheet;
}
export const overflowing = (f) => f.scrollHeight > f.clientHeight + 2 || f.scrollWidth > f.clientWidth + 2;
