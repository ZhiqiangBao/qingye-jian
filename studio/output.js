import { paper, overflowing, el } from "./paper.js";
import { localDate } from "./model.js";
import { demo, dataURL } from "./library.js";

export async function download(blob, name) {
  const safe = name.replace(/[\\/:*?"<>|\n\r]/g, "_").slice(0, 150);
  if (window.pywebview?.api) {
    const result = await window.pywebview.api.save_blob((await dataURL(blob)).split(",")[1], safe);
    if (result.startsWith("ERROR:")) throw new Error(result.slice(6));
    return !!result;
  }
  const url = URL.createObjectURL(blob);
  const a = el("a");
  a.href = url;
  a.download = safe;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  return true;
}
export function sheets(doc, options) {
  const entries = [];
  const pages = options.scope === "current" ? [options.index] : doc.pages.map((_, i) => i);
  const date = new Date(options.date + "T12:00:00");
  const copies = options.view === "dated" || options.view === "blank" ? options.copies : 1;
  if (pages.length * copies > 2000) throw new Error("一次最多生成 2000 页，请分批导出");
  for (let n = 0; n < copies; n++) {
    const dt = new Date(date);
    if (options.step === "month") dt.setMonth(dt.getMonth() + n, 1);
    else dt.setDate(dt.getDate() + n);
    pages.forEach((i) => entries.push({ p: doc.pages[i], date: localDate(dt), index: i }));
  }
  const result = [];
  const two = options.two && doc.w === 148 && doc.h === 210;
  for (let j = 0; j < entries.length; j += two ? 2 : 1)
    result.push({
      w: two ? 297 : doc.w,
      h: two ? 210 : doc.h,
      entries: entries.slice(j, j + (two ? 2 : 1)),
      two,
      offset: j,
    });
  return result;
}
export function physical(doc, sheet, opts, jobs) {
  const wrap = el("div", "press");
  wrap.style.width = sheet.w + "mm";
  wrap.style.height = sheet.h + "mm";
  for (const [i, entry] of sheet.entries.entries()) {
    const folio = opts.scope === "current" ? entry.index + 1 : sheet.offset + i + 1;
    const p = paper(doc, entry.p, { ...opts, folio, date: entry.date, print: true, jobs, full: !!jobs });
    if (opts.binding > 0) {
      const guide = el("div", "binding");
      guide.style[folio % 2 === 0 ? "right" : "left"] = opts.binding + "mm";
      p.append(guide);
    }
    if (opts.calibration) p.append(el("span", "calibration", "30 mm"));
    wrap.append(p);
  }
  if (sheet.two) wrap.classList.add("two-up");
  return wrap;
}

async function printMarkup(doc, options) {
  const queue = sheets(doc, options);
  const { w, h } = queue[0];
  const css = Array.from(document.styleSheets).find((s) => s.href?.endsWith("/studio/paper.css"));
  if (!css) throw new Error("纸张样式尚未加载");
  const styles = Array.from(css.cssRules, (r) => r.cssText).join("\n");
  const measuring = el("div", "measure-print");
  document.body.append(measuring);
  let body = "";
  // Keep the DOM bounded during multi-page export. Reuse repeated images in CSS.
  const sources = new Map();
  try {
    for (const sheet of queue) {
      const jobs = [];
      const part = physical(doc, sheet, options, jobs);
      measuring.replaceChildren(part);
      await Promise.all(jobs);
      for (const f of part.querySelectorAll(".writing")) {
        if (overflowing(f))
          throw new Error(`第 ${sheet.offset + 1} 页附近有文字超出区域，请调整字号或文本框后导出`);
      }
      for (const img of part.querySelectorAll("img")) {
        if (!sources.has(img.src)) sources.set(img.src, "img" + sources.size);
        img.className = sources.get(img.src);
        img.removeAttribute("src");
      }
      body += part.outerHTML;
    }
  } finally {
    measuring.remove();
  }
  let images = "";
  for (const [url, cls] of sources) images += "." + cls + "{content:url(" + url + ")}";
  return `<!doctype html><html lang="zh-CN" data-qy-print><head><meta charset="utf-8"><title>青叶笺</title>
<style>${styles}
${images}
@page {size:${w}mm ${h}mm;margin:0} html,body{margin:0;padding:0}
.press{break-after:page;break-inside:avoid}.press:last-child{break-after:auto}
</style></head><body>${body}</body></html>`;
}
export async function exportPDF(doc, opts) {
  const html = await printMarkup(doc, opts);
  const name = (
    doc.title +
    " - " +
    { blank: "空白内页", mine: "我的手账", sample: "样张", dated: "日期内页" }[opts.view] +
    ".pdf"
  ).replace(/[\\/:*?"<>|]/g, "_");
  if (demo) {
    const frame = el("iframe", "print-frame");
    const loaded = new Promise((resolve) => {
      frame.onload = resolve;
    });
    frame.srcdoc = html;
    document.body.append(frame);
    await loaded;
    await frame.contentDocument.fonts.ready;
    frame.contentWindow.onafterprint = () => frame.remove();
    frame.contentWindow.print();
    return true;
  }
  if (html.length > 25_000_000) throw new Error("导出内容过大，请按当前页分批导出或压缩照片");
  if (window.pywebview?.api) {
    const r = await window.pywebview.api.save_pdf_vector(html, name);
    if (r.startsWith("ERROR:")) throw new Error(r.slice(6));
    return !!r;
  }
  const r = await fetch("/api/export-pdf", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ html, filename: name }),
  });
  if (!r.ok) throw new Error((await r.json()).error);
  return download(await r.blob(), name);
}
