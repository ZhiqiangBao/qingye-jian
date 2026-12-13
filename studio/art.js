// The built-in art is pre-rendered once, offline. Only a standalone PDF
// needs a self-contained copy of the image.
import { dataURL } from "./library.js";
const assets = new Map();
export function illustration(key) {
  return new URL(key === "leaf" ? "leaf.webp" : "river.webp", import.meta.url).href;
}
export function embed(url) {
  if (!assets.has(url))
    assets.set(
      url,
      fetch(url)
        .then((res) => {
          if (!res.ok) throw new Error("插画资源缺失，请检查安装文件");
          return res.blob();
        })
        .then(dataURL)
        .catch((err) => {
          assets.delete(url);
          throw err;
        })
    );
  return assets.get(url);
}
