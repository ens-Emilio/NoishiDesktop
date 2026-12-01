# NoishiDesktop

**NoishiDesktop** is an open-source desktop workspace for AI coding agents, built with **Tauri**, **React**, and a local **Node.js/Hono** host sidecar.

Designed with the **Clean Liquid Glass** interface (Dark & Light themes), NoishiDesktop brings together multi-session agent chat, live code review with checkpoints/rewind, Git staging & worktrees, context/cost observability, integrated PTY terminal, and isolated Alpine micro-VM sandboxes.

---

## Features

- **Clean Liquid Glass UI**: Frameless Tauri window with native window controls, frosted optical surfaces, Dark/Light themes, and bundled variable fonts (`Inter`, `Source Serif 4`, `JetBrains Mono`).
- **Agent Chat & Composer**: Streaming responses, thinking blocks, collapsible tool calls with inline diffs, message forking/editing, `/` slash commands, `@` file mentions, saved prompts, voice dictation, and MCP/Skills extension management.
- **Code Review & Checkpoints (`ReviewPanel`)**: 2-pane accumulated diff viewer (unified & side-by-side), word-level diffs, `git blame`, conflict resolution, and checkpoint rewind.
- **Git Integration (`GitPanel`)**: 2-column Stage / Unstaged view, commit & per-session commit, worktree management, and file diff inspection.
- **Context & Cost Observability (`ContextPanel`)**: Context window meter with 70%/90% threshold markers, stacked composition breakdown, per-model token/cost table, and Markdown/PDF export.
- **Isolated Sandbox (`SandboxView`)**: Alpine micro-VM (QEMU/virtiofsd) lifecycle, command execution, scheduled tasks, snapshots, artifacts, and serial TTY.
- **Integrated Terminal**: Live `@xterm/xterm` PTY docked in the workspace with automatic theme sync.

---

## Monorepo Structure

```text
apps/
  desktop/          # React + Vite renderer (UI, stores, styles, markdown worker)
  desktop-tauri/    # Tauri v2 native shell (Rust)
  host-sidecar/     # Local Node.js/Hono HTTP + SSE sidecar
packages/
  noishi-host/      # Core host services (sessions, git, review, checkpoints, sandbox)
  noishi-sdk/       # Shared SDK & CLI contracts
  platform/         # Platform bridge abstraction & React provider
  platform-tauri/   # Tauri IPC + HTTP/SSE bridge implementation
  rpc-bridge/       # Shared RPC/IPC types
```

---

## Getting Started

### Prerequisites

- **Node.js** 20+
- **Rust** toolchain (`cargo`, `rustc`) for Tauri
- **Linux**: `libgtk-3-dev`, `libwebkit2gtk-4.1-dev`, `libayatana-appindicator3-dev` (see [DOCS/INSTALL-TAURI.md](DOCS/INSTALL-TAURI.md))

### Development Commands

```bash
# Install workspace dependencies
npm install

# Run the full Tauri desktop app with Vite HMR
npm start

# Run only the React/Vite UI in the browser (HMR)
npm run dev:renderer

# Run only the host sidecar in dev mode
npm run dev:sidecar

# Type-check and build the renderer
npm run check
npm run build --workspace noishi-desktop

# Build production Tauri desktop bundle
npm run build:tauri
```

---

## Documentation

- [Architecture](DOCS/ARCHITECTURE.md)
- [Tauri Installation Guide](DOCS/INSTALL-TAURI.md)
- [Tauri IPC & Sidecar Protocol](DOCS/TAURI-IPC.md)
- [UI & Design System Map](DOCS/UI-MAP.md)
- [Contributing](DOCS/CONTRIBUTING.md)

---

## License

This project is licensed under the **MIT License** — see the [LICENSE](LICENSE) file for details.
