# Instalação — Noishi Desktop (Tauri)

## Desenvolvimento

Requisitos: Node 22+, Rust (rustup), dependências GTK no Linux (`webkit2gtk`, `libayatana-appindicator` conforme distro).

```bash
npm install
npm run build --workspace apps/desktop   # renderer
npm run dev:sidecar                      # terminal separado: anote URL/token
npm run dev:tauri                        # shell Tauri (spawn do sidecar via npm)
```

Se o webview não conectar ao host, confirme `host_config` no Rust (`apps/desktop-tauri/src-tauri/src/lib.rs`) e que o sidecar imprimiu `NOISHI_HOST_URL` / `NOISHI_HOST_TOKEN`.

## Produção (candidato)

1. `npm run build:tauri` (inclui `stage:tauri-host` — bundle em `resources/host` + launcher `noishi-host`)
2. Pacote `.deb` em `apps/desktop-tauri/src-tauri/target/release/bundle/deb/`
3. Validar sidecar no pacote: `npm run probe:deb-bundle`

O alvo **AppImage** fica desativado até `linuxdeploy` estar estável no CI; use o `.deb` ou reative `appimage` em `tauri.conf.json` localmente.

Se `tauri build` falhar com `ENOSPC` em `/tmp`, aponte o target Rust para o disco com espaço:

```bash
export CARGO_TARGET_DIR="$PWD/apps/desktop-tauri/src-tauri/target"
npm run build:tauri
```

## Dependências de sistema (Linux)

- Docker ou Podman (sandbox agent-computer)
- CLI Noishi (`NOISHI_CLI_ROOT` ou `~/.noishi/bin`)
- Para terminal PTY: shell login (`bash`/`zsh`)
- Para sandbox VM: qemu, virtiofsd, socat (ver `diagnostics` no app)

## Validação automatizada (proxy instalação limpa)

Com Docker e `.deb` já gerado:

```bash
npm run build:tauri
PROBE_DEB_INSTALL=1 npm run probe:deb-install
```

Isto instala o pacote num container Ubuntu 24.04 **sem** o repositório de desenvolvimento e executa o smoke Tauri (`NOISHI_SMOKE_*`). O CI (`tauri-build-deb`) roda o mesmo probe quando Docker está disponível. O container instala **Node.js 22** (mesmo alvo do CI) e recompila addons nativos (`node-pty`, `better-sqlite3`) do pacote antes do smoke.

## Validação em máquina limpa (pós-instalação `.deb`)

1. Máquina ou VM **sem** repositório de desenvolvimento clonado.
2. `sudo dpkg -i Noishi_*_amd64.deb` (resolver dependências com `apt -f install` se necessário).
3. Executar `noishi-desktop-tauri` pelo menu ou `/usr/bin/noishi-desktop-tauri`.
4. Abrir projeto, terminal integrado e Preferências → diagnósticos.
5. (Opcional) Sandbox: instalar Docker/Podman, reiniciar app, testar boot da VM na UI.

Registre versão do pacote, SO e data em `DOCS/ELECTRON-RETIREMENT.md` (item 9).

## Probes úteis

```bash
npm run probe:deb-bundle
npm run probe:tauri-app
npm run probe:tauri-session-e2e
PROBE_SANDBOX=1 npm run probe:sandbox-e2e-sidecar
```

## Electron vs Tauri

Paridade: `DOCS/PARITY.md`. Desenvolvimento: `npm run start` (Tauri). Aposentadoria do Electron: `DOCS/ELECTRON-RETIREMENT.md` (concluída).