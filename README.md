# Tab Auto Closer

一个 Chrome 插件：自动记录 tab 的最后活跃时间，超过设定时长后自动关闭，支持将特定 tab / URL 永久保留。

## 功能

- 后台定时检查所有 tab 的最后活跃时间。
- 当 tab 不活跃时长超过配置上限（默认 60 分钟）时自动关闭。
- 默认保留：固定（pinned）tab、正在发声（audible）的 tab、每个窗口当前激活的 tab —— 均可在设置中关闭。
- 通过弹出窗口将当前 tab 永久保留：
  - **保留此 Tab**：仅当前 tab 实例生效，关闭后失效。
  - **保留此 URL**：所有打开该 URL 的 tab 都不会被自动关闭。
- 设置页可调节不活跃时长、检查间隔，并查看 / 移除所有永久保留项。

## 安装

1. 打开 Chrome → `chrome://extensions/`。
2. 右上角开启「开发者模式」。
3. 点击「加载已解压的扩展程序」，选择本目录 (`tab-closer/`)。
4. 在工具栏点击图标即可使用，或右键 → 「选项」打开设置。

## 文件结构

- `manifest.json` — MV3 manifest。
- `background.js` — Service Worker：监听 tab 事件、维护时间戳、定期检查并关闭。
- `popup.html` / `popup.js` — 工具栏弹窗：显示当前 tab 状态与快速保留按钮。
- `options.html` / `options.js` — 设置页：调整配置 & 管理永久保留列表。
- `styles.css` — 共用样式。

## 数据存储

- `chrome.storage.sync`: 用户设置（在登录的 Chrome 设备间同步）。
- `chrome.storage.local`: tab 最后活跃时间、永久保留列表（本机数据）。
