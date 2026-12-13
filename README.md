<div align="center">

# 青叶笺

### 为自己做一本手账

自由排版 · 模板复用 · 横竖混排 · 纸质内页

<br/>

[![在线 Demo](https://img.shields.io/badge/%F0%9F%8C%BF_在线_Demo-点此试用-7fafa0?style=for-the-badge&labelColor=3d4a45)](https://zhiqiangbao.github.io/qingye-jian/)
[![下载桌面版](https://img.shields.io/badge/%E2%AC%87%EF%B8%8F_桌面版-Releases-8eb8c9?style=for-the-badge&labelColor=3d4a45)](https://github.com/ZhiqiangBao/qingye-jian/releases)
[![GitHub stars](https://img.shields.io/github/stars/ZhiqiangBao/qingye-jian?style=for-the-badge&labelColor=3d4a45&color=e7a8b2)](https://github.com/ZhiqiangBao/qingye-jian/stargazers)

<br/>

`山水游记`　`一日时盘`　`草木观察`　`岁时月历`

</div>

## 使用青叶笺

- **写手账**　首次打开就是一页带当天日期的横线纸，直接打字即可。下次打开会回到最近写过的手账和内页。点击「加一页」接着写，左侧可切换横写和竖写。
- **用模板**　在「模板馆」选中样张，点击「用这份模板写」创建自己的手账。要给当前手账加一组内页，在书写时选「从模板加页」。
- **做模板**　选择「设计新模板」或从内置模板的「改版式」开始。可自由放置图层、标记固定内容，给每个文本框单独设定书写方向。普通手账也可以转为模板。
- **打印内页**　按毫米定义纸张、元素和格线。支持空白、日期、示例与个人内容，纵向 A5 可在横向 A4 双拼。先按实际大小打印一份并核对校准线。
- **继续使用 Markdown**　在「我的手账」或「更多操作」中选「旧版笔记」进入原编辑器。工作区、皮肤、逐页贴纸、任务和原导出功能保留。打开方式传入的 `.md` 仍进入旧编辑器。

详见 [手账指南](docs/help/手账指南.md) 和 [架构与验证](docs/ARCHITECTURE.md)。

## 文件放在哪里

| 目录 | 内容 |
| --- | --- |
| `app/` | 桌面窗口、本地服务和手账库，`web/` 放界面，`resources/` 放旧版模板和皮肤 |
| `document/` | 源码运行时的默认 Markdown 工作区 |
| `docs/` | 使用指南、架构说明和开源许可 |
| `packaging/`、`tests/` | 打包脚本和回归测试 |
| `build/`、`release/` | 本地生成的临时文件和可运行的桌面版 |

## 运行与备份

本地浏览器模式只需要 Python 3.10 或更高版本，启动后打开 [本机青叶笺](http://127.0.0.1:8765/)。

```bash
python -m app.server --open
```

保留 `python -m app.server --no-open` 用于手动打开网页。关闭浏览器标签页后服务会自动退出。原 Markdown 编辑器也可通过「退出」立即结束服务。

Windows 桌面窗口使用 pywebview 和 WebView2。构建可执行文件还需 Pillow 和 PyInstaller。

```bash
python -m pip install pywebview pillow pyinstaller
python -m app.desktop
python packaging/build_release.py
```

构建产物为 `release/qingye-jian/青叶笺.exe` 及同目录资源。已有发布目录会保留，新构建使用编号目录。桌面 PDF 使用本机 Edge 或 Chrome。

Windows 手账默认自动保存在 `%LOCALAPPDATA%\QingyeJian`，在其他系统默认使用 `~/.local/share/QingyeJian`。可用环境变量 `QINGYE_DATA_DIR` 指定独立手账库。Markdown 工作区默认在 `document/`，可在原编辑器切换。通过手账「更多操作」导出 `.qyj` 完整备份，模板可导出 `.qyt`。导入始终生成副本。

静态演示通过 `python packaging/sync_pages_demo.py` 生成到 `build/pages`。GitHub Actions 使用这个目录发布。静态版使用浏览器 IndexedDB 和系统打印，清除站点数据前先导出备份。

---

## Markdown 编辑技巧

想让某个大标题从**新一页最上方**开始？在标题正上方写一行：

```md
<!-- pagebreak -->
## 上午时段
```

更多手账写法见 [`docs/help/编辑技巧.md`](./docs/help/编辑技巧.md)，或启动后点「帮助」。

---

## Markdown 笔记适用场景

- 一日学习计划 / 考研冲刺日  
- 周末轻量安排、复盘清单  
- 想用手账气质写 Markdown 的日常笔记  

---

## 版本更新 · v0.2.1

- 关闭编辑器标签页后，本地后台约数秒内自动退出（也可点「退出」立即关闭）

## 版本更新 · v0.2.0（Markdown 编辑器）

### 导出与版式

- 成品页导出：PDF **页面尺寸与当前预览画布一致**（所见即所得，不再为塞进 A4 而拉伸重排）
- **矢量 PDF**：本机 Edge/Chrome 无头打印，内嵌字体、文字可缩放仍清晰
- **位图 PDF 备选**：高清（PNG）/ 标准（JPEG），无浏览器时仍可导出
- 导出前可选保存路径；多页时显示生成进度
- **GitHub Pages Demo：不提供 PDF**（说明见上）

### 体验与工程

- 皮肤可声明横页（`orientation`）或自定义预览比（`aspect`）；a4/a5 仍只表示比例、非打印机纸型
- 截图链路改用 html2canvas-pro，兼容现代 CSS 颜色
- 字体 OFL 许可文本收入 `docs/licenses/fonts/`
- 第三方组件说明见 [`docs/licenses/third-party.md`](./docs/licenses/third-party.md)

---

## 开源依赖与声明

所用库与字体均为可再分发的开源许可（MIT / SIL OFL 等），**无需额外向作者单独申请**。  
明细与注意事项：

- 第三方库与 Edge/Chrome 调用说明 → [`docs/licenses/third-party.md`](./docs/licenses/third-party.md)
- 字体 OFL 原文 → [`docs/licenses/fonts/`](./docs/licenses/fonts/README.md)

矢量导出只**调用本机已安装的浏览器**，不把 Edge/Chrome 打进安装包，也不暗示与微软/谷歌官方隶属关系。

---

<div align="center">

**先点 Demo，三分钟感受一页纸笺。**

[在线试用](https://zhiqiangbao.github.io/qingye-jian/)　·　[下载桌面版](https://github.com/ZhiqiangBao/qingye-jian/releases)　·　[编辑技巧](./docs/help/编辑技巧.md)

<br/>

<sub>青叶笺 · 让计划也有纸笺的温度</sub>

</div>
