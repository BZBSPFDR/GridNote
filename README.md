# 格记 GridNote

一款个人使用的离线计数表，支持 Windows 和 Android。按日期翻页，按行列记录不同类型的次数，也可以在同一格内添加多条文字和时间记录。

**[下载 0.4.0 试用版](https://github.com/BZBSPFDR/GridNote/releases/tag/v0.4.0)** · [安装、配对与备份](GUIDE.md) · [构建说明](src/README.md) · [答疑时长插件](plugin-example.json)

[0.4.0 更新公告与升级注意事项](CHANGELOG.md) · 新增指定单元格求和、逐日汇总和可选列明细，支持按新时段规则重新分类。

![班级答疑记录示例](preview.png)

## 下载哪个文件？

| 文件 | 用途 |
| --- | --- |
| GridNote-Setup.exe | Windows x64 安装版，依赖 Edge WebView2 |
| GridNote-Windows.zip | Windows x64 便携版，解压后运行 GridNote.exe |
| GridNote.apk | Android 8 及以上，需要较新的系统 WebView |
| GridNote-Source.zip | 桌面端、安卓端、共享界面和构建脚本 |
| GridNote-0.4.0-All.zip | 两端软件、源码、插件、截图、说明和校验清单 |

## 使用场景

- 给班级、科目和计数按钮命名，设置每次增加的数值。按天翻页，也可以按日期范围统计指定行、列和类型。
- 在老师答疑行记录姓名、时间和备注。按模板开启或关闭插件，用 JSON 定义字段和计算指令。
- 无需注册格记账户。两端在可信局域网或自备虚拟专网内直连，手机在前台时自动合并。支持导出加密备份和 CSV 明细。

## 试用版限制

请单独保管配对码并定期导出备份。设备上的本地数据没有额外加密。不要将同步端口直接暴露到公网。同时修改同一条文字或模板时只保留一个当前版本。首轮完整同步单方向上限为 16 MiB。

已在 Windows 和 Android 16 模拟器上测试，实体手机和真实异地网络尚未验证。Windows 程序未做发布者代码签名。Android 签名私钥不随源码分发。

## 代码结构

- [共享界面、存储与同步](src/web)
- [Windows 宿主](src/Desktop.cs) 和 [安装程序](src/Setup.cs)
- [Android 宿主](src/Main.java) 和 [清单](src/AndroidManifest.xml)
- [前端回归测试](src/test.py)

Windows 包内 WebView2 组件的许可和声明见该包中的 LICENSE.txt 与 NOTICE.txt。
