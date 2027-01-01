# GridNote 0.6.0

共享前端在 web 下，本地数据使用 IndexedDB，配对设置使用 localStorage。Desktop.cs 是 .NET Framework x64 桌面宿主和 TCP 服务，java/Main.java 是 Android WebView 宿主。数据通过 Web Crypto AES-GCM 加密后传输，应用仅加载自带网页。插件格式见 web/app.js 的 pluginOK、setPlugin 和 calc。

## 构建

将源码目录命名为 src。以 PowerShell 7 在其父目录运行 ./src/build.ps1。需要 .NET Framework 4.8、JDK 17、Android SDK platform 36、build-tools 35.0.0 和 Gradle 8.11.1（加入 PATH），设置 ANDROID_HOME，首次构建需联网下载 CameraX 和 ZXing 等依赖。按本机布局调整脚本中的 JDK 和 SDK 路径。将 Google Android build-tools 35.0.0 Windows 解压至同级 android-15 目录，使 aapt.exe 直接位于其中。将 Microsoft.Web.WebView2 1.0.3351.48 NuGet 包解压到父目录，保留 lib、runtimes 和许可文件。请在干净目录构建。

签名文件和密码不随源码分发。原应用更新必须沿用首次构建的签名。独立构建时可在父目录新建 private 文件夹，用 JDK keytool 生成自己的 private/gridnote.jks，密码以 UTF-8 无换行保存到 private/password。妥善限制访问，禁止提交或共享。不同签名的 APK 不能直接覆盖安装，换签前请先导出备份并另存配对码。

运行 python src/test.py 做前端回归，需要安装 Python Playwright 和 Chromium。生成的 GridNote-Setup.exe 支持 --verify 参数，在安装包同级 GridNote 子目录测试解包，不创建快捷方式。

## 同步原理

每次操作使用独立编号，先提交本地事务，再刷新界面。计数求和，条目以 item 为键，模板按模板编号合并。并发编辑同一条目或配置时按逻辑时钟与操作编号确定唯一版本。首次握手交换完整操作集，后续复用上次会话标识传送差量，标识失配后重试完整合并。传输大小限制为每方向单次 16 MiB，重连超限可改用加密备份。历史事件不自动删除。


## 扫码配对测试

运行 python src/test_pair.py 覆盖二维码图片与模拟视频帧、配对确认和取消、失效与重放、旧备份、同步去重和姓名候选。其他回归测试见 test.py 和 test_upgrade.py。构建时保留 web 下的 qrcode-generator 1.4.4（MIT）与 jsQR 1.4.0（Apache 2.0）及各自许可文件。摄像头只在安卓用户发起扫码时请求，图像在本机处理。
