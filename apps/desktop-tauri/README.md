# Noishi Desktop (Tauri)

Shell Tauri que reutiliza o renderer de `apps/desktop`.

## Desenvolvimento

1. Em um terminal: `npm run dev:sidecar` (HTTP em `127.0.0.1`, imprime `NOISHI_HOST_URL` e token).
2. Defina no HTML ou injete no root: `data-noishi-host='{"baseUrl":"...","token":"..."}'`.
3. `npm run dev:tauri` (requer Rust toolchain e ícones em `src-tauri/icons/`).

O binário Tauri tenta `shell().sidecar("noishi-host")` (launcher em `src-tauri/binaries/` + bundle em `resources/host`). Em dev do monorepo, se o sidecar empacotado não subir a tempo, há fallback para `npm run start --workspace @noishi/host-sidecar`.

Build release: `npm run build:tauri` (inclui `stage:tauri-host`). Linux: alvo `.deb` apenas (AppImage desabilitado).

Ver `DOCS/PARITY.md` e `DOCS/TAURI-IPC.md`.