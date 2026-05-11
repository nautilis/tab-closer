# Tab Auto Closer

一个 Chrome 插件：自动记录 tab 的最后活跃时间，超过设定时长后自动关闭，支持持久收藏 URL 一键恢复。

## 功能

- 后台定时检查所有 tab 的最后活跃时间。
- 当 tab 不活跃时长超过配置上限（默认 60 分钟）时自动关闭。
- 默认保留：固定（pinned）tab、正在发声（audible）的 tab、每个窗口当前激活的 tab —— 均可在设置中关闭。
- 通过弹出窗口的两种保护：
  - **永久保留此 Tab**：仅对当前 tab 实例生效，关掉 tab 后失效。被保留的 tab 标题会自动加上 📌 前缀，方便在 tab 条上识别。
  - **收藏此 URL**：将 URL 加入持久收藏列表，与 tab 实例无关。
- 一键打开全部收藏：弹出窗口或设置页都有「打开全部收藏」按钮，会逐个打开收藏中的 URL（去重已打开的），并自动把新开的 tab 标记为「永久保留」，避免立刻被自动关闭。
- 启动自动恢复：勾选「Chrome 启动时自动打开全部收藏」，浏览器每次启动会自动恢复收藏列表。
- 设置页可调节不活跃时长、检查间隔，并管理收藏列表。

## 安装

1. 打开 Chrome → `chrome://extensions/`。
2. 右上角开启「开发者模式」。
3. 点击「加载已解压的扩展程序」，选择本目录 (`tab-closer/`)。
4. 在工具栏点击图标即可使用，或右键 → 「选项」打开设置。

## 文件结构

- `manifest.json` — MV3 manifest。
- `background.js` — Service Worker：监听 tab 事件、维护时间戳、定期检查并关闭、管理收藏。
- `popup.html` / `popup.js` — 工具栏弹窗：显示当前 tab 状态与快速保留 / 收藏 / 打开按钮。
- `options.html` / `options.js` — 设置页：调整配置 & 管理收藏列表。
- `styles.css` — 共用样式。

## 数据存储

- `chrome.storage.sync`: 用户设置（在登录的 Chrome 设备间同步）。
- `chrome.storage.local`:
  - `lastActive`：tab 最后活跃时间。
  - `keepTabs`：当前会话被「永久保留」的 tab（按 tabId，关闭即失效）。
  - `favorites`：持久收藏的 URL 列表。
