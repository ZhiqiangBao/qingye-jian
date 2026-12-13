import { item, kinds, directions, papers, clamp, round, uid, copy, localDate } from "./model.js";
import { el, position } from "./paper.js";
import { $, input, select, label, row, button, ib, read } from "./ui.js";

const tools = {
  text: [76, 32, { label: "写点什么", ruling: "lines" }],
  photo: [58, 54, { frame: true }],
  check: [83, 12, { gap: 10, ruling: "lines" }],
  date: [77, 11, { auto: true, sample: "2026-12-13" }],
  clock: [95, 95],
  month: [104, 94, { sample: { month: "2026-12", days: {} } }],
  paper: [80, 65, { ruling: "grid", gap: 6 }],
  shape: [50, 28, { color: "#b2c9b9" }],
  seal: [14, 14, { content: "记", color: "#b0523a", size: 7, angle: -5 }],
  art: [95, 135, { content: "river" }],
  folio: [16, 9, { font: "roman", size: 4, gap: 6 }],
};
const names = { kai: "楷体", song: "宋体", fang: "仿宋", sans: "黑体", roman: "西文衬线" };
export class Designer {
  constructor(session, render, edit) {
    this.s = session;
    this.render = render;
    this.edit = edit;
    this.snap = true;
    this.pen = false;
    this.brush = "#385a49";
    this.width = 0.65;
    this.inkOpacity = 1;
  }
  act(fn) {
    this.s.record();
    fn();
    this.s.changed();
    this.render();
  }
  get group() {
    const { page, selected } = this.s;
    return page.items.filter((n) => selected.includes(n.id) && !n.locked);
  }
  insert(type) {
    const s = this.s;
    if (type === "ink") {
      this.pen = !this.pen;
      s.selected = [];
      this.render();
      return;
    }
    this.pen = false;
    const [w, h, opt] = tools[type];
    const W = Math.min(s.doc.w - 10, w),
      H = Math.min(s.doc.h - 10, h);
    const n = item(type, round((s.doc.w - W) / 2), round((s.doc.h - H) / 2), W, H, opt);
    if (s.doc.kind === "book") {
      if (n.auto) n.value = localDate();
      if (type === "month") n.value = { month: localDate().slice(0, 7), days: {} };
    }
    this.act(() => {
      s.page.items.push(n);
      s.selected = [n.id];
    });
    if (innerWidth <= 960) document.body.classList.add("inspect-open");
    else document.body.classList.remove("hide-inspector");
  }
  remove() {
    const chosen = this.group;
    if (!chosen.length) return;
    this.act(() => {
      this.s.page.items = this.s.page.items.filter((n) => !chosen.includes(n));
      this.s.selected = [];
    });
  }
  arrange(key) {
    const s = this.s,
      members = this.group;
    if (!members.length) return;
    this.act(() => {
      if (key === "copy") {
        const group = uid();
        const clones = members.map((n) => ({
          ...copy(n),
          id: uid(),
          group: n.group ? group : null,
          x: Math.min(n.x + 4, s.doc.w - n.w),
          y: Math.min(n.y + 4, s.doc.h - n.h),
        }));
        s.page.items.push(...clones);
        s.selected = clones.map((n) => n.id);
        return;
      }
      if (["front", "back"].includes(key)) {
        const rest = s.page.items.filter((n) => !members.includes(n));
        s.page.items = key === "front" ? members.concat(rest) : rest.concat(members);
        return;
      }
      const id = uid(),
        left = Math.min(...members.map((n) => n.x)),
        top = Math.min(...members.map((n) => n.y));
      const right = Math.max(...members.map((n) => n.x + n.w));
      const list = members.slice().sort((a, b) => a.y - b.y);
      const height = list.at(-1).y + list.at(-1).h - top;
      const gap = (height - list.reduce((v, n) => v + n.h, 0)) / (list.length - 1);
      let y = top;
      for (const n of list) {
        if (key === "group" || key === "split") n.group = key === "group" ? id : null;
        if (key === "left") n.x = left;
        if (key === "center") n.x = round(((members.length > 1 ? left + right : s.doc.w) - n.w) / 2);
        if (key === "top") n.y = top;
        if (key === "spread") {
          n.y = round(y);
          y += n.h + gap;
        }
      }
    });
  }
  nudge(dx, dy) {
    if (!this.group.length) return;
    this.s.record("page", "nudge");
    for (const n of this.group) {
      n.x = round(clamp(n.x + dx, 0, this.s.doc.w - n.w));
      n.y = round(clamp(n.y + dy, 0, this.s.doc.h - n.h));
    }
    this.s.changed();
    this.render();
  }
  toolbar(parent) {
    for (const type of [...Object.keys(tools), "ink"]) {
      const b = button(() => this.insert(type), kinds[type], type);
      b.classList.toggle("picked", type === "ink" && this.pen);
      parent.append(b);
    }
    parent.append(ib("inspect", "属性和图层", "layout"));
  }
  panel(parent) {
    parent.replaceChildren();
    const s = this.s,
      p = s.page,
      n = s.active;
    const field = (target, key, title, control) => {
      const f = control || input(target[key]);
      f.onchange = () => {
        if (!f.checkValidity() || (f.type === "number" && !Number.isFinite(f.valueAsNumber))) {
          f.reportValidity();
          f.value = target[key] ?? "";
          return;
        }
        this.act(() => {
          target[key] = read(f);
          if (key === "direction" && ["lines", "columns"].includes(target.ruling))
            target.ruling = target.direction === "horizontal-tb" ? "lines" : "columns";
          if (key === "fixed" && target.fixed) {
            target.content = target.sample ?? (target.type === "text" ? "固定标题" : undefined);
            delete target.sample;
          }
          if (key === "fixed" && !target.fixed) {
            target.sample = target.content;
            delete target.content;
          }
          if (["x", "w"].includes(key)) {
            target.w = Math.min(target.w, s.doc.w);
            target.x = Math.min(target.x, s.doc.w - target.w);
          }
          if (["y", "h"].includes(key)) {
            target.h = Math.min(target.h, s.doc.h);
            target.y = Math.min(target.y, s.doc.h - target.h);
          }
        });
      };
      return label(title, f);
    };
    const number = (key, title, min, max, step = "any") =>
      field(n, key, title, input(n[key] ?? (key === "spacing" ? 0 : 50), "number", min, max, step));
    const toggle = (key, title) => field(n, key, title, input(n[key], "checkbox"));
    parent.append(
      row(el("h3", null, this.pen ? "画笔" : n ? kinds[n.type] : "纸面"), ib("inspect", "收起属性", "close"))
    );
    if (this.pen) {
      const color = input(this.brush, "color"),
        width = input(this.width, "number", 0.1, 10, 0.1);
      color.onchange = () => (this.brush = color.value);
      width.onchange = () => {
        if (width.checkValidity()) this.width = +width.value;
      };
      const brush = select({ pen: "签字笔", marker: "荧光笔", fine: "细针管笔" }, this.brushType || "pen");
      brush.onchange = () => {
        this.brushType = brush.value;
        [this.brush, this.width, this.inkOpacity] = {
          pen: ["#385a49", 0.65, 1],
          marker: ["#f0c441", 5, 0.42],
          fine: ["#343a37", 0.3, 1],
        }[brush.value];
        this.panel(parent);
      };
      parent.append(
        label("笔型", brush),
        row(label("颜色", color), label("粗细 mm", width)),
        el("p", "hint", s.doc.kind === "book" ? "笔迹只保存在个人手账中。" : "模板笔迹会作为固定装饰保存。"),
        button(() => this.insert("ink"), "完成绘制", null, "primary")
      );
      return;
    }
    if (n) {
      parent.append(
        row(
          button(
            () => {
              s.selected = [];
              this.highlight();
            },
            "纸面设置",
            "back"
          ),
          toggle("locked", "锁定")
        )
      );
      if (s.selected.length > 1) {
        parent.append(
          el("h4", null, "已选 " + s.selected.length + " 项"),
          row(
            button(() => this.arrange("group"), "组合"),
            button(() => this.arrange("split"), "拆分")
          ),
          row(
            button(() => this.arrange("left"), "左齐"),
            button(() => this.arrange("top"), "顶齐"),
            button(() => this.arrange("center"), "居中")
          )
        );
        if (s.selected.length > 2) parent.append(button(() => this.arrange("spread"), "垂直等距"));
      }
      if (!n.locked && s.selected.length === 1) {
        if (n.type === "text") parent.append(toggle("fixed", "固定文字"));
        if (n.type === "photo" && s.doc.kind === "template") {
          parent.append(toggle("fixed", "作为固定插图"));
          if (n.fixed)
            parent.append(
              button(() => this.edit(n), "选择固定图片", "photo", "soft"),
              el("p", "hint", "固定图片会随模板分享，并显示在空白打印稿上。")
            );
        }
        if (!n.fixed && n.type !== "ink") parent.append(field(n, "label", "填写提示"));
        if (n.fixed && ["text", "seal"].includes(n.type)) {
          const content = el("textarea", "prose");
          content.value = n.content || "";
          parent.append(field(n, "content", "固定内容", content));
        }
        if (!n.fixed && n.type !== "ink") {
          parent.append(
            button(
              () => this.edit(n),
              s.doc.kind === "template" ? "编辑示例内容" : "编辑填写内容",
              "ink",
              "soft"
            )
          );
        }
        parent.append(
          row(number("x", "横坐标", 0, s.doc.w), number("y", "纵坐标", 0, s.doc.h)),
          row(number("w", "宽 mm", 0.1, s.doc.w), number("h", "高 mm", 0.1, s.doc.h)),
          row(number("angle", "角度 °", -180, 180), number("opacity", "不透明度", 0, 1, 0.05))
        );
        if (n.type === "date") parent.append(toggle("auto", "新建时填入当天"));
        if (n.type === "month") parent.append(toggle("sunday", "周日为每周第一天"));
        if (["text", "seal", "date", "check", "month", "folio"].includes(n.type)) {
          parent.append(
            row(field(n, "font", "字体", select(names, n.font)), number("size", "字号 mm", 1, 100))
          );
        }
        if (n.type === "text") {
          parent.append(
            field(n, "direction", "书写方向", select(directions, n.direction)),
            row(
              field(n, "align", "对齐", select({ left: "左 / 上", center: "居中", right: "右 / 下" }, n.align)),
              number("spacing", "字距 mm", -2, 20)
            ),
            toggle("bold", "粗体")
          );
        }
        if (["text", "paper", "check"].includes(n.type))
          parent.append(
            row(field(n, "ruling", "底纹", select(papers, n.ruling)), number("gap", "行距 mm", 1, 60))
          );
        if (n.type === "photo")
          parent.append(
            field(n, "fit", "照片裁切", select({ cover: "填满", contain: "完整显示" }, n.fit || "cover")),
            row(number("focusX", "水平 %", 0, 100), number("focusY", "垂直 %", 0, 100))
          );
        if (["photo", "shape"].includes(n.type)) parent.append(toggle("round", "椭圆"));
        if (!["photo", "art", "paper"].includes(n.type))
          parent.append(field(n, "color", "颜色", input(n.color, "color")));
        parent.append(toggle("print", "打印此元素"));
      }
      if (!n.locked)
        parent.append(
          row(
            button(() => this.arrange("front"), "置顶"),
            button(() => this.arrange("back"), "置底"),
            button(() => this.arrange("center"), "居中")
          ),
          row(
            button(() => this.arrange("copy"), "复制", "copy"),
            button(() => this.remove(), "删除", "trash", "danger")
          )
        );
    } else {
      const snap = input(this.snap, "checkbox");
      snap.onchange = () => (this.snap = snap.checked);
      parent.append(
        button("size", "纸张尺寸与方向", "layout", "soft"),
        row(field(p, "bg", "纸色", input(p.bg, "color")), field(p, "ruling", "纸纹", select(papers, p.ruling))),
        field(p, "gap", "间距 mm", input(p.gap, "number", 1, 60, "any")),
        label("吸附至 1 mm", snap),
        el("p", "hint", "从上方添加元素。拖动排版，按住 Shift 多选，Alt 暂停吸附。")
      );
    }
    parent.append(el("h4", null, "图层 · " + p.items.length));
    for (const layer of p.items.slice().reverse()) {
      const b = button(
        (e) => this.pick(layer, e.shiftKey),
        layer.fixed && layer.type === "text" ? layer.content : layer.label,
        layer.locked ? "lock" : layer.type,
        "layer"
      );
      b.classList.toggle("picked", s.selected.includes(layer.id));
      parent.append(b);
    }
  }
  highlight() {
    const s = this.s;
    for (const box of $("#stage").querySelectorAll(".piece")) {
      box.classList.toggle("chosen", s.selected.includes(box.dataset.item));
      box.querySelector(".handle")?.remove();
      if (box.dataset.item === s.active?.id && !s.active.locked && s.selected.length === 1)
        box.append(el("span", "handle"));
    }
    const right = $("#right");
    const key = s.selected.join() || "paper";
    const top = key === right.dataset.selection ? right.scrollTop : 0;
    right.dataset.selection = key;
    this.panel(right);
    right.scrollTop = top;
  }
  pick(n, multi = false) {
    const s = this.s;
    const ids = n?.group ? s.page.items.filter((a) => a.group === n.group).map((a) => a.id) : n ? [n.id] : [];
    s.selected = multi
      ? s.selected.includes(n.id)
        ? s.selected.filter((i) => !ids.includes(i))
        : [...ids, ...s.selected]
      : ids;
    this.highlight();
  }
  mount(sheet) {
    const s = this.s;
    sheet.classList.add("designing");
    sheet.classList.toggle("drawing", this.pen);
    sheet.ondblclick = (e) => {
      const id = e.target.closest(".piece")?.dataset.item;
      const n = s.page.items.find((it) => it.id === id);
      if (
        n &&
        !n.locked &&
        !this.pen &&
        (!n.fixed || ["photo", "text", "seal"].includes(n.type)) &&
        n.type !== "ink"
      )
        this.edit(n);
    };
    sheet.onpointerdown = (e) => {
      if (e.button !== 0 || !e.isPrimary) return;
      e.preventDefault();
      const rect = sheet.getBoundingClientRect(),
        scale = s.doc.w / rect.width;
      if (this.pen) {
        this.draw(sheet, e, rect, scale);
        return;
      }
      const hit = e.target.closest(".piece");
      const n = s.page.items.find((a) => a.id === hit?.dataset.item);
      const resize = e.target.classList.contains("handle");
      if (!n || e.shiftKey || !s.selected.includes(n.id)) this.pick(n, e.shiftKey && !!n);
      if (!n || n.locked || e.shiftKey) return;
      sheet.setPointerCapture(e.pointerId);
      const members = this.group.map((node) => ({
        node,
        box: sheet.querySelector(`[data-item="${node.id}"]`),
        from: copy(node),
      }));
      const left = Math.min(...members.map((m) => m.from.x)),
        right = Math.max(...members.map((m) => m.from.x + m.from.w));
      const top = Math.min(...members.map((m) => m.from.y)),
        bottom = Math.max(...members.map((m) => m.from.y + m.from.h));
      let moved = false;
      sheet.onpointermove = (event) => {
        const snap = (v) => (this.snap && !event.altKey ? Math.round(v) : round(v));
        let dx = snap((event.clientX - e.clientX) * scale),
          dy = snap((event.clientY - e.clientY) * scale);
        if (!dx && !dy && !moved) return;
        moved = true;
        for (const { node, from, box } of members) {
          if (resize) {
            const angle = (from.angle * Math.PI) / 180;
            node.w = round(clamp(from.w + dx * Math.cos(angle) + dy * Math.sin(angle), 1, s.doc.w - from.x));
            node.h = round(clamp(from.h + dy * Math.cos(angle) - dx * Math.sin(angle), 1, s.doc.h - from.y));
            position(box, node);
          } else {
            node.x = round(from.x + clamp(dx, -left, s.doc.w - right));
            node.y = round(from.y + clamp(dy, -top, s.doc.h - bottom));
            box.style.transform = `translate(${node.x - from.x}mm,${node.y - from.y}mm) rotate(${node.angle}deg)`;
          }
        }
      };
      sheet.onlostpointercapture = (event) => {
        sheet.onpointermove = null;
        sheet.onlostpointercapture = null;
        if (!moved) return;
        const after = members.map((m) => copy(m.node));
        members.forEach((m) => Object.assign(m.node, m.from));
        this.act(() => members.forEach((m, i) => Object.assign(m.node, after[i])));
      };
    };
  }
  draw(sheet, e, rect, scale) {
    const points = [];
    const ink = el("canvas", "scratch");
    ink.style.opacity = this.inkOpacity;
    ink.width = Math.ceil(rect.width * 2);
    ink.height = Math.ceil(rect.height * 2);
    sheet.append(ink);
    const c = ink.getContext("2d");
    c.scale(2, 2);
    c.lineWidth = this.width / scale;
    c.strokeStyle = this.brush;
    c.lineCap = "round";
    const step = (ev) => {
      const x = clamp(ev.clientX - rect.left, 0, rect.width),
        y = clamp(ev.clientY - rect.top, 0, rect.height);
      c.beginPath();
      const last = points.at(-1);
      c.moveTo(last ? last[0] : x - 0.01, last ? last[1] : y);
      c.lineTo(x, y);
      c.stroke();
      points.push([x, y]);
    };
    step(e);
    sheet.setPointerCapture(e.pointerId);
    sheet.onpointermove = step;
    sheet.onlostpointercapture = () => {
      sheet.onpointermove = null;
      sheet.onlostpointercapture = null;
      const xs = points.map((p) => p[0]),
        ys = points.map((p) => p[1]);
      const x = Math.min(...xs) - this.width / scale,
        y = Math.min(...ys) - this.width / scale;
      const w = Math.max(...xs) - x + this.width / scale,
        h = Math.max(...ys) - y + this.width / scale;
      if (points.length === 1) points.push([points[0][0] + 0.01, points[0][1]]);
      const data = points
        .map(([a, b]) => round(((a - x) * 100) / w) + "," + round(((b - y) * 100) / h))
        .join(" ");
      const fixed = this.s.doc.kind === "template";
      const stroke = item("ink", x * scale, y * scale, w * scale, h * scale, {
        size: this.width,
        color: this.brush,
        opacity: this.inkOpacity,
        fixed,
        [fixed ? "content" : "value"]: data,
      });
      this.act(() => this.s.page.items.push(stroke));
    };
  }
}
