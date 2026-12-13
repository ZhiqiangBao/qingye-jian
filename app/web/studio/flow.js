import { el, paper, overflowing } from "./paper.js";
import { copy, newPage } from "./model.js";

// Split a single field only when requested. The original text is reconstructible
// by concatenation; no inserted newlines, discarded spaces or split glyphs.
export function fitText(text, fits, limit) {
  if (!text || fits(text)) return [text];
  const chars =
    typeof Intl.Segmenter === "function"
      ? Array.from(new Intl.Segmenter("zh", { granularity: "grapheme" }).segment(text), (s) => s.segment)
      : Array.from(text);
  const parts = [];
  for (let start = 0; start < chars.length; ) {
    let lo = 0,
      hi = Math.min(32, chars.length - start);
    const test = (count) => fits(chars.slice(start, start + count).join(""));
    while (test(hi)) {
      lo = hi;
      if (hi === chars.length - start) break;
      hi = Math.min(hi * 2, chars.length - start);
    }
    while (hi - lo > 1) {
      const mid = Math.floor((lo + hi) / 2);
      if (test(mid)) lo = mid;
      else hi = mid;
    }
    if (lo === 0) throw new Error("书写区放不下一个字，请先放大文本框或减小字号。");
    if (parts.length >= limit) throw new Error("续写后超过 2000 页，请拆分手账。");
    parts.push(chars.slice(start, start + lo).join(""));
    start += lo;
  }
  return parts;
}
export function flowPages(doc, source, index, limit) {
  const p = copy(source),
    field = p.items[index];
  const original = field.value || "";
  const measure = el("div", "measure-print");
  const sheet = paper(doc, { ...p, items: [field] }, { view: "mine" });
  measure.append(sheet);
  document.body.append(measure);
  try {
    const writing = sheet.querySelector(".writing");
    const parts = fitText(
      original,
      (t) => {
        writing.textContent = t;
        return !overflowing(writing);
      },
      limit
    );
    const offset = p.items.slice(0, index).filter((n) => n.type === "ink" && !n.fixed).length;
    return parts.map((value, i) => {
      const next = i === 0 ? p : newPage(p, true);
      next.items[i ? index - offset : index].value = value;
      return next;
    });
  } finally {
    measure.remove();
  }
}
