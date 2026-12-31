# BeTheBoss

[English](README.md) | 简体中文

专为 macOS 打造的菜单栏 AI 编程团队指挥台与 16-bit 互动像素办公室，原生支持本地 **Antigravity**、**Codex CLI** 与 **Claude Code**。

![BeTheBoss 像素办公室与任务详情抽屉](docs/screenshots/office-light.png)

## 界面预览

| 深色模式 · 霓虹 Livehouse / KTV 与赛博特工班底 | 三家 Agent 统一用量看板 |
| :---: | :---: |
| ![深色模式霓虹 Livehouse](docs/screenshots/livehouse-dark.png) | ![统一用量统计看板](docs/screenshots/usage-dashboard.png) |

<details>
<summary>Token 值商店图鉴（4 张场景地图 · 3 套人物班底 · 2 只萌宠）</summary>

![Token 值商店图鉴](docs/screenshots/shop-gallery.png)

</details>

## 核心特性

- **零配置、严格只读**：直接读取本地 SQLite 数据库和 JSONL 会话日志，绝不修改任何 Agent 客户端配置。
  - **Antigravity**：读取 `~/.gemini/antigravity` 与 `~/.gemini/antigravity-cli` 的会话日志与子代理协作树。
  - **Codex CLI**：自动识别编号最新的 `state_<N>.sqlite`，同时扫描活跃与归档 `.jsonl` 日志，并对已被清理的历史会话通过 SQLite 自动兜底补全。
  - **Claude Code**：按真实对话时间戳过滤后台被动触碰（避免旧会话误显在线），按 `message.id` 对流式分片精准去重统计 Token，并支持实时显示 `subagents/*.jsonl` 子代理小跟班。
- **2D 互动像素办公室**：
  - 内置 4 张可切换像素地图（**像素办公室**、**霓虹 Livehouse / KTV**、**热血操场 / 运动场**、**阳光海边露台**）、3 套原创/MIT 人物班底（**硅谷极客天团**、**像素奇幻勇者团**、**赛博霓虹特工队**）以及 2 只巡逻萌宠（**办公室小黑猫**、**办公室柴犬**）。
  - 严格一人一位防重叠排布（高并发人数超出工位时自动在空地拉开间距）、支持子代理协同、动态 CRT 屏幕、浅色/深色主题自适应以及高分屏原生文字气泡。
- **Token 值商店解锁**：每累计统计 `1M` Token 自动获得 `1` 点 Token 值，可在商店解锁并随时无损切换更多地图、班底与萌宠，解锁进度保存在 `~/.config/betheboss/settings.json`。
- **轻量常驻菜单栏**：安静待在 macOS 顶部菜单栏显示实时状态（如 `⚡2 ✋1`），后端每 5 秒带缓存轻巡检，窗口隐藏自动暂停渲染与 IPC 推送；支持一键窗口置顶，点击「切回窗口并复制标题」切回原软件后可直接粘贴搜索定位会话。
- **防丢失统一用量账本**：增量持久化至 `~/.local/share/betheboss/ledger.json`，按天、按来源、按模型汇总消耗趋势与缓存命中率，原客户端清理旧日志后历史统计依然保留。

## 环境要求

- macOS（Apple Silicon 或 Intel）
- Node.js 20+ 与 `pnpm`
- Rust 工具链（`rustup` / `cargo`）

## 本地开发

```bash
pnpm install
pnpm tauri dev
```

## 打包 macOS `.app`

```bash
pnpm install
pnpm tauri build --bundles app
```

打包完成后应用位于 `src-tauri/target/release/bundle/macos/BeTheBoss.app`。

## 运行测试

```bash
# TypeScript 检查与前端生产构建
pnpm build

# Rust 单元测试
cd src-tauri && cargo test
```

## 隐私说明

BeTheBoss **100% 本地运行**，不会向任何远程服务器上传遥测数据、对话记录、提示词或 Token 用量。所有本地状态与账本仅保存在 `~/.config/betheboss/` 与 `~/.local/share/betheboss/`。

## 致谢与开源协议

- 灵感来源于 [pixtuoid](https://github.com/pixtuoid/pixtuoid)（MIT）。
- 像素风基础角色模板、办公室家具、地砖与宠物精灵表衍生自 [pablodelucca/pixel-agents](https://github.com/pablodelucca/pixel-agents)（MIT 协议），详见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
- 本项目基于 [MIT License](LICENSE) 开源。
