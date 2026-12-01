# Mapa IPC: Electron ↔ Tauri ↔ sidecar

O contrato de domínio é `NoishiBridge` + `SessionCommand` (`@noishi/rpc-bridge`). O transporte varia por shell.

## Electron (atual)

| API `NoishiBridge` | Canal |
|--------------------|-------|
| `runSessionCommand` | `invoke` `noishi:session-command` |
| `onSessionEvent` | `on` `noishi:session-event` |
| `onExtensionUiRequest` | `noishi:extension-ui-request` |
| `answerExtensionUi` | `send` `noishi:extension-ui-response` |
| `getEnv` / `getTheme` | `invoke` |
| `pty.*` | `noishi:pty-*` |
| `sandboxTty.*` | `noishi:sandbox-tty-*` |
| `find.*` | `noishi:find-*` |
| `onDeepLinkRoute` | `noishi:deep-link` (custom) |
| `openMainWindow` | `noishi:open-main` |

## Tauri v1 (webview + sidecar)

| API | Implementação |
|-----|----------------|
| `runSessionCommand` | `invoke` `host_run_command` (WebView); HTTP direto só fora do WebView |
| `onSessionEvent` | `invoke` `host_sse_start` + `listen` `host-sse-frame` (eventos `session`, `sandbox`, …) |
| `onExtensionUiRequest` | SSE relay → `host-sse-frame` event type `extension-ui` |
| `getEnv` | `invoke` `host_env` |
| `pty.*` / `sandboxTty.*` | `invoke` `host_http` → `/v1/pty/*`, `/v1/sandbox-tty/*`; I/O via SSE `pty-data` / `sandbox-tty-data` |
| `answerExtensionUi` | `invoke` `host_http` `POST` `/v1/extension-ui-response` |
| `find.*` | stub v1 (Electron only) |
| Deep links | `tauri-plugin-deep-link` → evento interno (pendente) |

### Reconexão SSE

Ao registrar o primeiro listener (`onSessionEvent`, `pty.onData`, …), `platform-tauri` chama `host_sse_start`. Se o relay Rust terminar, o renderer deve chamar `host_sse_start` de novo (v1: ao reabrir listeners após erro de rede documentado no workspace).

### `host_http`

Paths permitidos: prefixo `/v1/` apenas (validação no Rust).

## Sidecar HTTP (`apps/host-sidecar`)

- Bind: `127.0.0.1`, porta dinâmica, token em `NOISHI_HOST_TOKEN`.
- Startup: imprime `NOISHI_HOST_URL=<url>` na stdout para o shell Tauri.

## Segurança

- Token aleatório por execução; só localhost.
- Tauri: `shell.spawn` limitado ao binário sidecar empacotado; `fs` escopado a home do usuário e projeto aberto.