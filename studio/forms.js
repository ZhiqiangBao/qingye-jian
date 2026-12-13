import { el } from "./paper.js";
import { localDate, displayed, sizes, copy } from "./model.js";
import { timeLabel } from "./paper.js";
import { modal, button, ib, row, input, select, label, read } from "./ui.js";
import { addPhoto } from "./library.js";

export function dimensions(doc) {
  const w = input(doc.w, "number", 50, 600, "any"),
    h = input(doc.h, "number", 50, 600, "any");
  w.required = h.required = true;
  const preset = select(
    { ...Object.fromEntries(Object.keys(sizes).map((id) => [id, id])), other: "自定" },
    sizeName(doc)
  );
  const flip = button(
    () => {
      [w.value, h.value] = [h.value, w.value];
    },
    "交换宽高",
    "layout"
  );
  preset.onchange = () => {
    if (sizes[preset.value]) [w.value, h.value] = sizes[preset.value];
  };
  w.oninput = h.oninput = () => (preset.value = "other");
  return {
    elements: [row(label("纸型", preset), flip), row(label("宽 mm", w), label("高 mm", h))],
    read: () => [+w.value, +h.value],
  };
}
export function sizeName(doc) {
  return (
    Object.entries(sizes).find(
      ([, [w, h]]) => (w === doc.w && h === doc.h) || (w === doc.h && h === doc.w)
    )?.[0] || "other"
  );
}
export function editField(node, view, update) {
  const value = displayed(node, view);
  const title = (view === "sample" ? "示例 · " : "") + node.label;
  const children = [];
  let readValue;
  if (node.type === "clock") {
    const group = el("div", "intervals");
    const fields = [];
    const times = (start) =>
      new Map(Array.from({ length: start ? 96 : 97 }, (_, i) => [i / 4, timeLabel(i / 4)]));
    function insert(entry) {
      const name = input(entry.name);
      name.placeholder = "活动";
      name.maxLength = 18;
      name.required = true;
      const start = select(times(true), entry.start),
        end = select(times(false), entry.end);
      const data = { name, start, end };
      const line = el("div", "interval");
      line.append(
        label("活动", name),
        label("开始", start),
        label("结束", end),
        ib(
          () => {
            line.remove();
            fields.splice(fields.indexOf(data), 1);
          },
          "移除此时段",
          "trash"
        )
      );
      fields.push(data);
      group.append(line);
    }
    for (const entry of value || []) insert(entry);
    const add = () => insert({ name: "", start: 9, end: 10 });
    if (!fields.length) add();
    children.push(
      group,
      button(add, "添加时段", "plus", "soft"),
      el("p", "hint", "可记录多个时段，结束时间早于开始时间表示跨过午夜。")
    );
    readValue = () => {
      const times = new Set();
      return fields.map(({ name, start, end }) => {
        const from = +start.value,
          to = +end.value;
        if (from === to || !name.value.trim()) throw new Error("请填写活动并选择不同的起止时刻");
        for (let i = from; i < (to < from ? to + 24 : to); i += 0.25) {
          if (times.has(i % 24)) throw new Error("时段有重叠，请检查起止时刻");
          times.add(i % 24);
        }
        return { name: name.value.trim(), start: from, end: to };
      });
    };
  } else if (node.type === "date" || node.type === "month") {
    const isMonth = node.type === "month";
    const f = input(
      isMonth ? value?.month || localDate().slice(0, 7) : value || localDate(),
      node.type,
      isMonth ? "0100-01" : "0100-01-01",
      isMonth ? "9999-12" : "9999-12-31"
    );
    f.required = true;
    children.push(label(isMonth ? "选择月份" : "选择日期", f));
    if (isMonth) children.push(el("p", "hint", "切换月份将清空本页原有打卡。保留往月记录请先新增同版页。"));
    readValue = () =>
      isMonth ? { month: f.value, days: f.value === value?.month ? copy(value.days || {}) : {} } : f.value;
  } else if (node.type === "photo") {
    const file = input("", "file");
    file.accept = "image/jpeg,image/png,image/webp";
    children.push(label("选择本机照片", file));
    readValue = async () => {
      if (!file.files[0]) throw new Error("请先选择一张照片");
      return addPhoto(file.files[0]);
    };
  } else {
    const text = el("textarea", "prose");
    text.value = (node.type === "check" ? value?.text : value) || "";
    const done = input(value?.done, "checkbox");
    children.push(label("文字", text));
    if (node.type === "check") children.push(label("已完成", done));
    readValue = () => (node.type === "check" ? { text: text.value, done: done.checked } : text.value);
  }
  if (value != null)
    children.push(
      button(
        () => {
          update(undefined);
          d.close();
        },
        "清空此项",
        null,
        "danger"
      )
    );
  const d = modal(
    title,
    children,
    async () => {
      update(await readValue());
    },
    "应用"
  );
}

export function printOptions(doc, opts, refresh) {
  const children = [];
  const ctl = (key, name, field) => {
    field.onchange = () => {
      if (!field.checkValidity() || read(field) === "") {
        field.value = opts[key];
        return;
      }
      opts[key] = read(field);
      refresh();
    };
    children.push(label(name, field));
  };
  const views = { blank: "空白内页", dated: "预填日期", sample: "示例成品" };
  if (doc.kind === "book") views.mine = "我的填写";
  ctl("view", "打印内容", select(views, opts.view));
  ctl("scope", "页面范围", select({ all: "全部页面", current: "当前页" }, opts.scope));
  if (opts.view === "dated") {
    ctl("date", "起始日期", input(opts.date, "date"));
    ctl("step", "依次生成", select({ day: "每天一份", month: "每月一份" }, opts.step));
  }
  if (["dated", "blank"].includes(opts.view)) ctl("copies", "份数", input(opts.copies, "number", 1, 366, 1));
  if (doc.w === 148 && doc.h === 210) ctl("two", "A4 横向双拼", input(opts.two, "checkbox"));
  ctl("mono", "省墨 · 隐去插画", input(opts.mono, "checkbox"));
  if (!opts.mono) ctl("paperColor", "保留纸色", input(opts.paperColor, "checkbox"));
  ctl("calibration", "附加 30 mm 校准线", input(opts.calibration, "checkbox"));
  ctl(
    "binding",
    "镜像装订参考线",
    select({ 0: "不打印", 10: "10 mm", 15: "15 mm", 20: "20 mm" }, opts.binding)
  );
  children.push(el("p", "hint", "打印请选择实际大小 100%。装订线只作标记，内容不会自动移动。"));
  if (opts.two)
    children.push(el("p", "hint", "两张 A5 中间留 1 mm。请留意打印机不可打印的边缘，双拼按页序排列。"));
  return children;
}
