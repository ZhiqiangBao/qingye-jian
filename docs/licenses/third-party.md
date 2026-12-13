# 运行与构建依赖

- 浏览器版的界面使用原生 HTML、CSS、JavaScript 和系统字体。手账插画随程序提供。
- 本地服务使用 Python 标准库，手账和图片存入 SQLite。网页版使用浏览器的 IndexedDB。
- Windows 桌面版使用 [pywebview](https://github.com/r0x0r/pywebview)、[Python.NET](https://github.com/pythonnet/pythonnet) 和本机 WebView2 打开手账窗口。
- 桌面版与本地服务调用已安装的 Microsoft Edge 或 Google Chrome 生成 PDF。在线版使用浏览器的打印对话框。
- [Pillow](https://github.com/python-pillow/Pillow) 生成应用图标，[PyInstaller](https://github.com/pyinstaller/pyinstaller) 构建 Windows 程序。
