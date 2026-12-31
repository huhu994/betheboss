# BeTheBoss

English | [简体中文](README.zh-CN.md)

A native macOS menu-bar command desk and interactive 16-bit pixel office for your local AI coding agents (**Antigravity**, **Codex CLI**, and **Claude Code**).

![BeTheBoss Pixel Office & Detail Drawer](docs/screenshots/office-light.png)

## Screenshots

| Dark Mode · Neon Livehouse / KTV & Cyberpunk Cast | Unified Usage Dashboard |
| :---: | :---: |
| ![Neon Livehouse Dark Mode](docs/screenshots/livehouse-dark.png) | ![Unified Usage Dashboard](docs/screenshots/usage-dashboard.png) |

<details>
<summary>Token-Points Unlock Shop (4 Scenes · 3 Casts · 2 Pets)</summary>

![Token-Points Unlock Shop](docs/screenshots/shop-gallery.png)

</details>

## Highlights

- **Zero-config, strictly read-only**: Monitors local SQLite databases and JSONL transcripts without modifying any agent client configuration.
  - **Antigravity**: Reads `~/.gemini/antigravity` & `~/.gemini/antigravity-cli` conversation transcripts and subagent trees.
  - **Codex CLI**: Auto-discovers the latest `state_<N>.sqlite` and scans both active & archived `.jsonl` rollouts, with automatic SQLite fallback for pruned history.
  - **Claude Code**: Tracks real conversation timestamps (ignoring passive recap touches), streaming token deduplication per `message.id`, and live `subagents/*.jsonl` helpers.
- **2D interactive pixel office**:
  - 4 unlockable scenes (**Pixel Office**, **Neon Livehouse / KTV**, **Athletic Playground**, **Sunny Seaside Terrace**), 3 original/MIT character casts (**Tech Engineers**, **Fantasy RPG Party**, **Cyberpunk Agents**), and 2 pets (**Office Black Cat**, **Office Shiba**).
  - Strict 1-agent-per-tile spatial allocation (zero character stacking even at high concurrency), subagent helpers, animated CRT monitors, light/dark themes, and native Retina speech bubbles.
- **Token-points unlock shop**: Every `1M` tracked tokens earns `1` point to unlock additional scenes, casts, and pets, stored locally in `~/.config/betheboss/settings.json`.
- **Lightweight menu-bar workflow**: Sits quietly in the macOS menu bar (`⚡2 ✋1`), polls every 5s with bounded tail caches, pauses rendering/IPC when hidden, supports one-click always-on-top pinning, and copies the conversation title when jumping back to the originating app.
- **Unified Usage dashboard**: Anti-loss incremental ledger (`~/.local/share/betheboss/ledger.json`) aggregating daily trends, per-model shares, and cache hit rates across all three agents.

## Prerequisites

- macOS (Apple Silicon or Intel)
- Node.js 20+ & `pnpm`
- Rust toolchain (`rustup` / `cargo`)

## Development

```bash
pnpm install
pnpm tauri dev
```

## Build macOS `.app`

```bash
pnpm install
pnpm tauri build --bundles app
```

The built app bundle is output to `src-tauri/target/release/bundle/macos/BeTheBoss.app`.

## Tests

```bash
# TypeScript & production frontend bundle
pnpm build

# Rust unit tests
cd src-tauri && cargo test
```

## Privacy

BeTheBoss runs 100% locally. It never sends telemetry, transcripts, prompts, or token stats over the network. All local state is stored under `~/.config/betheboss/` and `~/.local/share/betheboss/`.

## Credits & License

- Inspired by [pixtuoid](https://github.com/pixtuoid/pixtuoid) (MIT).
- Pixel-art base characters, furniture, floor tiles, and pet sprites are derived from [pablodelucca/pixel-agents](https://github.com/pablodelucca/pixel-agents) (MIT License). See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for full attribution.
- Licensed under the [MIT License](LICENSE).
