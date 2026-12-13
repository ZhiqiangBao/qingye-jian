<div align="center">

# 青叶笺

### 为自己做一本手账

自由排版 · 模板复用 · 横竖混排 · 纸质内页

<br/>

[![在线 Demo](https://img.shields.io/badge/%F0%9F%8C%BF_在线_Demo-点此试用-7fafa0?style=for-the-badge&labelColor=3d4a45)](https://zhiqiangbao.github.io/qingye-jian/)
[![GitHub stars](https://img.shields.io/github/stars/ZhiqiangBao/qingye-jian?style=for-the-badge&labelColor=3d4a45&color=e7a8b2)](https://github.com/ZhiqiangBao/qingye-jian/stargazers)

<br/>

`山水游记`　`一日时盘`　`草木观察`　`岁时月历`

</div>

## 使用青叶笺

- **写手账**　首次打开就是一页带当天日期的横线纸，直接打字即可。下次打开会回到最近写过的手账和内页。点击「加一页」接着写，左侧可切换横写和竖写。
- **用模板**　在「模板馆」选中样张，点击「用这份模板写」创建自己的手账。要给当前手账加一组内页，在书写时选「从模板加页」。
- **做模板**　选择「设计新模板」或从内置模板的「改版式」开始。可自由放置图层、标记固定内容，给每个文本框单独设定书写方向。普通手账也可以转为模板。
- **打印内页**　按毫米定义纸张、元素和格线。支持空白、日期、示例与个人内容，纵向 A5 可在横向 A4 双拼。先按实际大小打印一份并核对校准线。
- **导入文字**　在「我的手账」中选择「导入」，选取 `.md` 文件即可将原文分页写入新手账。原文件保持不变。

详见 [手账指南](docs/help/手账指南.md) 和 [架构与验证](docs/ARCHITECTURE.md)。

## 文件放在哪里

| 目录 | 内容 |
| --- | --- |
| `app/` | 桌面窗口、本地服务和手账库，`web/` 放界面和内置模板 |
| `docs/` | 使用指南、架构说明和运行依赖 |
| `packaging/`、`tests/` | 打包脚本和回归测试 |
| `build/`、`release/` | 本地生成的临时文件和可运行的桌面版 |

## 运行与备份

本地浏览器模式只需要 Python 3.10 或更高版本，启动后打开 [本机青叶笺](http://127.0.0.1:8765/)。

```bash
python -m app.server --open
```

保留 `python -m app.server --no-open` 用于手动打开网页。关闭浏览器标签页后服务会自动退出。

Windows 桌面窗口使用 pywebview 和 WebView2。构建可执行文件还需 Pillow 和 PyInstaller。

```bash
python -m pip install pywebview pillow pyinstaller
python -m app.desktop
python packaging/build_release.py
```

构建产物为 `release/qingye-jian/青叶笺.exe` 及同目录资源。已有发布目录会保留，新构建使用编号目录。桌面 PDF 使用本机 Edge 或 Chrome。

Windows 手账默认自动保存在 `%LOCALAPPDATA%\QingyeJian`，在其他系统默认使用 `~/.local/share/QingyeJian`。可用环境变量 `QINGYE_DATA_DIR` 指定独立手账库。通过手账「更多操作」导出 `.qyj` 完整备份，模板可导出 `.qyt`。导入始终生成副本。

静态演示通过 `python packaging/sync_pages_demo.py` 生成到 `build/pages`。GitHub Actions 使用这个目录发布。静态版使用浏览器 IndexedDB 和系统打印，清除站点数据前先导出备份。

有关桌面和打印环境的说明见 [运行依赖](docs/licenses/third-party.md)。

<div align="center">

[在线写手账](https://zhiqiangbao.github.io/qingye-jian/)　·　[手账指南](docs/help/手账指南.md)

</div>
