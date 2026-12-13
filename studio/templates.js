import { book, page, item, validate } from "./model.js";

const field = (label, sample, x, y, w, h, props) => item("text", x, y, w, h, { label, sample, ...props });
const caption = (content, x, y, w, h, size = 4, props) =>
  item("text", x, y, w, h, {
    content,
    label: content,
    fixed: true,
    size,
    gap: size * 1.4,
    ...props,
  });
const rule = (x, y, w) => item("shape", x, y, w, 0.25, { label: "细线", color: "#b6b5a1" });
const stamp = (content, x, y) => item("seal", x, y, 13, 13, { content, angle: -6, size: 7, color: "#b0523a" });
const vert = { direction: "vertical-rl" };
const small = { size: 4.4, gap: 7, color: "#707565" };
const muted = { color: "#7e816b" };
function frame(name, section, side) {
  return [
    caption(name, 13, 11, 42, 7, 3.7, muted),
    rule(46, 13.8, 80),
    caption(side === 1 ? "I" : "II", 130, 11, 7, 7, 4, { ...muted, font: "roman" }),
    caption(section, 13, 195, 35, 6, 3.5, muted),
    rule(112, 197.5, 13),
    item("folio", 129, 195, 14, 7, { ...muted, size: 3.4, gap: 4.76, font: "roman" }),
  ];
}
function river() {
  return [
    page([
      item("art", 0, 0, 148, 210, { label: "富春江", content: "river", locked: true }),
      ...frame("山 水 行 记", "山河册", 1),
      field("题名", "雨落富春江", 107, 29, 20, 72, { ...vert, size: 10.8, gap: 17 }),
      field("日期与地点", "六月初七 · 桐庐", 90, 30, 12, 63, { ...vert, size: 5.4, gap: 10 }),
      stamp("游", 78, 50),
      field("题注", "过了渡口，山色又深了一层。", 13, 176, 122, 12, { ruling: "lines", size: 6.2, gap: 10 }),
    ]),
    page([
      ...frame("旅 途 拾 遗", "青叶笺", 2),
      field("小标题", "沿途所见", 15, 27, 116, 17, { size: 8.8, gap: 13 }),
      field(
        "旅途见闻",
        "在渡口等了十分钟，船才从雨里慢慢现身。岸上卖橘子的阿婆剥开一只，把一半放在我手心。原本想画那座山，最后只画了一只橘子。",
        15,
        47,
        120,
        114,
        { ...vert, size: 6.2, gap: 15, ruling: "columns" }
      ),
      rule(15, 171, 120),
      caption("此行一味", 15, 177.5, 24, 9, 4.3, muted),
      field("记住一种味道", "橘皮沾着雨水的香气", 40, 175, 95, 13, { size: 5.8, gap: 11, ruling: "lines" }),
    ]),
  ];
}
function clock() {
  return [
    page([
      ...frame("时 间 采 样", "日课册", 1),
      field("给今天起个名字", "留半日给自己", 13, 27, 104, 17, { size: 9, gap: 14 }),
      item("date", 13, 46, 105, 9, { auto: true, sample: "2026-12-13", ...small }),
      stamp("日", 122, 28),
      item("clock", 17, 57, 114, 114, {
        label: "一天的时间",
        sample: [
          { name: "睡眠", start: 0, end: 7 },
          { name: "素描", start: 8, end: 11 },
          { name: "骑行", start: 14, end: 17 },
          { name: "阅读", start: 20, end: 22 },
        ],
      }),
      field("最喜欢的时段", "午后两点，沿河骑行。", 13, 175, 122, 13, { ruling: "lines", gap: 11 }),
    ]),
    page([
      ...frame("当 日 清 单", "日课册", 2),
      caption("今日三件事", 15, 27, 116, 16, 8.5),
      ...["画完石桥的线稿", "带相机去河边骑行", "挑三张照片洗出来"].map((text, i) =>
        item("check", 15, 46 + i * 16, 120, 13, {
          label: "待办 " + (i + 1),
          sample: { text, done: i < 2 },
          gap: 11,
          ruling: "lines",
        })
      ),
      caption("一日回望", 15, 103, 116, 13, 6.6),
      field("今天过得怎么样", "早上画完了桥。骑到芦苇荡时，遇见一群过冬的水鸟。", 15, 117, 120, 49, {
        gap: 12,
        ruling: "lines",
      }),
      caption("留给明天", 15, 177.5, 24, 9, 4.3, muted),
      field("明天第一件事", "把铅笔削好放进包里", 40, 175, 95, 13, { gap: 11, ruling: "lines" }),
    ]),
  ];
}
function plant() {
  return [
    page([
      ...frame("草 木 图 志", "博物册", 1),
      stamp("木", 122, 28),
      field("植物名", "银杏", 13, 27, 104, 17, { size: 9, gap: 14 }),
      field("时间和地点", "十一月十九日 · 北山", 13, 46, 113, 10, small),
      item("photo", 15, 61, 118, 111, { label: "标本照片", sample: "leaf", fit: "contain", frame: true }),
      field("标本说明", "落叶标本　拾于图书馆南门。", 13, 175, 122, 13, { gap: 11, ruling: "lines" }),
    ]),
    page([
      ...frame("野 外 笔 录", "博物册", 2),
      caption("观察笔记", 15, 27, 116, 16, 8.5),
      ...["叶形", "颜色", "手感"].flatMap((s, i) => [
        caption(s, 15, 48.5 + i * 16, 23, 9, 4.6, muted),
        field(s, ["扇形，中央浅裂", "从浅绿过渡到金黄", "薄，有细密的纹路"][i], 38, 46 + i * 16, 97, 13, {
          gap: 11,
          ruling: "lines",
        }),
      ]),
      caption("生长环境与发现", 15, 103, 118, 13, 6.6),
      field(
        "观察记录",
        "同一株树下，靠墙的叶片还带着青色。阳光穿过叶脉，像一把展开的小扇。",
        15,
        117,
        120,
        49,
        { gap: 11, ruling: "dots" }
      ),
      caption("下次再看", 15, 177.5, 24, 9, 4.3, muted),
      field("还想知道什么", "第一片落叶是哪天", 40, 175, 95, 13, { gap: 11, ruling: "lines" }),
    ]),
  ];
}
function calendar() {
  return [
    page([
      ...frame("岁 时 笺", "月历册", 1),
      stamp("月", 122, 26),
      caption("月 间 记 事", 13, 26, 105, 16, 8.2),
      item("month", 13, 44, 122, 116, {
        label: "月历与打卡",
        sample: { month: "2026-12", days: { 3: true, 7: true, 9: true, 11: true, 12: true } },
      }),
      field("本月想做的事", "攒满十二次散步，收集冬天的颜色。", 13, 164, 122, 24, { ruling: "lines", gap: 11 }),
    ]),
  ];
}
export const presets = [
  ["山水游记", "river", river],
  ["一日时盘", "clock", clock],
  ["草木观察", "plant", plant],
  ["岁时月历", "calendar", calendar],
].map(([title, cover, make]) => validate({ ...book(title, make(), "template"), id: "preset-" + cover, cover }));
