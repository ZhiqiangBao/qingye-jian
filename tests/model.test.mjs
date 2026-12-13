import test from "node:test";
import assert from "node:assert/strict";
import { book, item, page, duplicate, displayed, monthGrid, validate } from "../app/web/studio/model.js";
import { pack, Writer } from "../app/web/studio/library.js";
import { presets } from "../app/web/studio/templates.js";
import { firstJournal, lastBook, writingPosition, newPage, pagesFromTemplate, localDate } from "../app/web/studio/model.js";
import { Session } from "../app/web/studio/session.js";
import { fitText } from "../app/web/studio/flow.js";
import { sheets } from "../app/web/studio/output.js";

test("first paper can be written without creating an empty book on launch", async () => {
  const doc = firstJournal("2026-12-13");
  validate(doc);
  const first = doc.pages[0];
  assert.equal(first.items.find((n) => n.type === "date").value, "2026-12-13");
  const field = first.items.find((n) => n.type === "text" && !n.fixed);
  assert(field && !field.value);
  const session = new Session(doc, () => {});
  const batches = [];
  session.writer.send = async (_, batch) => {
    batches.push(batch);
    return { rev: batch.rev + 1 };
  };
  await session.writer.flush();
  assert.equal(batches.length, 0);
  doc.title = "随手记";
  session.writer.change();
  await session.writer.flush();
  assert.deepEqual(batches[0].pages, [first]);
  doc.pages.push(newPage(first, true, "2026-12-14"));
  session.index = 1;
  session.changed("order");
  await session.writer.flush();
  const second = doc.pages[1];
  assert.equal(second.items.find((n) => n.type === "date").value, "2026-12-14");
  assert.equal(batches[1].meta.resumePage, second.id);
  assert.equal(writingPosition(doc), 1);
  assert.equal(writingPosition(duplicate(doc, "模板", "template")), 0);
  doc.pages.pop();
  assert.equal(writingPosition(doc), 0);
});

test("launch skips archived books and templates and accepts older books", () => {
  const template = book("样张", [page()], "template");
  const past = { ...book("旧的"), archived: true };
  const current = book("正在写");
  assert.equal(lastBook([past, template]), undefined);
  assert.equal(lastBook([template, past, current, book("另一本")]), current);
  assert.equal(writingPosition(current), 0);
});

test("public templates omit personal data, photos and strokes", async () => {
  const doc = book("春游", [
    page([
      item("text", 4, 10, 50, 20, { value: "我的日记", sample: "样文" }),
      item("photo", 4, 40, 12, 12, { value: "e".repeat(64) }),
      item("ink", 4, 50, 50, 50, { value: "1,2 5,1" }),
    ]),
  ]);
  const tpl = duplicate(doc, "游记", "template");
  const bundle = await pack(validate(tpl));
  assert(!bundle.includes("我的日记") && !bundle.includes("e".repeat(64)));
  assert.equal(tpl.pages[0].items.length, 2);
  const field = duplicate(tpl, "我的", "book", true).pages[0].items[0];
  assert.equal(displayed(field, "sample"), "样文");
  assert.equal(displayed(field, "mine"), undefined);
  assert.equal(displayed(field, "blank"), undefined);
  assert.equal(doc.pages[0].items[0].value, "我的日记");
});

test("independent millimetre pages, calendar and unique IDs", () => {
  assert.deepEqual(monthGrid("2024-02"), { start: 3, count: 29 });
  assert.equal(monthGrid("2026-02").count, 28);
  const doc = book("日历");
  doc.pages.push(doc.pages[0]);
  assert.throws(() => validate(doc));
});

test("edits during a save survive and only touch dirty sheets", async () => {
  const doc = book(
    "岁月",
    Array.from({ length: 150 }, () => page())
  );
  doc.rev = 1; // Already saved. Subsequent batches contain only edited pages.
  const batches = [];
  const writer = new Writer(
    doc,
    () => {},
    async (_, payload) => {
      batches.push(payload);
      if (payload.rev === 1) {
        doc.pages[7].items.push(item("text", 10, 10, 50, 50));
        writer.change([doc.pages[7].id]);
      }
      return { rev: payload.rev + 1 };
    }
  );
  writer.change([doc.pages[7].id]);
  await writer.flush();
  assert.deepEqual(
    batches.map((b) => b.pages.map((p) => p.items.length)),
    [[0], [1]]
  );
  assert.equal(doc.rev, 3);
  assert.equal(writer.busy, false);
});

test("failed write is retryable", async () => {
  const doc = book("草稿");
  const writer = new Writer(
    doc,
    () => {},
    async () => {
      throw new Error("磁盘已满");
    }
  );
  writer.change([doc.pages[0].id]);
  await assert.rejects(writer.flush());
  assert.equal(writer.busy, true);
  writer.send = async (_, payload) => ({ rev: payload.pages.length });
  await writer.flush();
  assert.equal(doc.rev, 1);
});

test("editing a personal page never mutates the preset or a second book", () => {
  for (const preset of presets) {
    const doc = duplicate(preset, "日记", "book", true);
    const another = duplicate(preset, "第二册", "book", true);
    const n = doc.pages[0].items.find((n) => !n.fixed);
    n.value = "私有";
    assert(!JSON.stringify(preset).includes("私有"));
    assert(!JSON.stringify(another).includes("私有"));
    const added = pagesFromTemplate(another, preset);
    assert.notEqual(added[0].id, another.pages[0].id);
    another.pages.push(...added);
    validate(another);
  }
});
test("two-up, date increment, current-page scope and leap day", () => {
  const opts = {
    view: "dated",
    index: 0,
    scope: "current",
    step: "day",
    date: "2024-02-28",
    copies: 3,
    two: true,
  };
  const queue = sheets(presets[1], opts);
  assert.deepEqual(
    queue.map((q) => [q.w, q.h, q.entries.length]),
    [
      [297, 210, 2],
      [297, 210, 1],
    ]
  );
  assert.deepEqual(
    queue.flatMap((q) => q.entries.map((p) => p.date)),
    ["2024-02-28", "2024-02-29", "2024-03-01"]
  );
  const m = sheets(presets[3], { ...opts, step: "month" });
  assert.equal(m[1].entries[0].date, "2024-04-01");
  assert.equal(displayed(item("date", 0, 0, 30, 10), "dated"), localDate());
});
test("continuation keeps newlines, supplementary characters and combining marks", () => {
  const text = "日记\n𠀀和e\u0301， next page";
  const chunks = fitText(text, (t) => t.length <= 2, 100);
  assert.equal(chunks.join(""), text);
  assert(chunks.includes("𠀀") && chunks.includes("e\u0301"));
  assert.throws(() => fitText(text, () => false, 100));
  assert.throws(() => fitText(text, (s) => s.length <= 3, 1));
});
test("page order history does not reintroduce later edits, revision stays live", () => {
  const doc = book("双页", [page([item("text", 0, 0, 100, 10)])]);
  const s = new Session(doc, () => {});
  s.writer.change = () => {};
  s.record("order");
  doc.pages.push(page());
  s.record();
  doc.pages[0].items[0].value = "changed";
  s.restore();
  s.restore();
  assert.equal(doc.pages.length, 1);
  assert.equal(doc.pages[0].items[0].value, undefined);
  s.restore(false);
  s.restore(false);
  assert.equal(doc.pages[0].items[0].value, "changed");
  s.record("all");
  doc.w = 180;
  doc.rev = 15;
  s.restore();
  assert.equal(doc.w, 148);
  assert.equal(doc.rev, 15);
});
