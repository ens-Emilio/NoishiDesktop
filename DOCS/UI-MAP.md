# Mapeamento da UI — NoishiDesktop

Documentação completa das telas, sistema de estilos e arquitetura de funcionamento do frontend desktop em `apps/desktop/src/renderer/`.

---

## 1. Mapeamento de Telas, Painéis e Modais

A aplicação seleciona o modo de janela a partir do parâmetro de URL `?window=` em `apps/desktop/src/renderer/App.tsx` (`modeFromQuery()`):

| Modo (`?window=`) | Descrição | Arquivo Principal |
| :--- | :--- | :--- |
| `main` (padrão) | Shell completo de workspace desktop com sidebar, topbar, abas, inspetor e terminal acoplado | `apps/desktop/src/renderer/App.tsx` |
| `buddy` | Modo compacto: sidebar inicia recolhida (`sidebarOpen: false`) e o composer permanece fixo abaixo de outras abas | `apps/desktop/src/renderer/App.tsx` |
| `quick` | Janela flutuante compacta para prompt rápido e visualização dos últimos blocos | `apps/desktop/src/renderer/App.tsx` |
| `artifact` | Visualizador isolado de artefatos compartilhados (`noishi://cowork/shared-artifact?id=...`) | `apps/desktop/src/renderer/App.tsx` + `ArtifactSandbox.tsx` |

### 1.1 Shell Principal (`main` / `buddy`)
- **Sidebar (`<aside className="sidebar">`)**:
  - Cabeçalho com marca (`Noishi` + `Mark`) e botão de recolher/expandir.
  - Ações principais: `Nova conversa` e `Abrir projeto…`.
  - Alternador (`sidebar-switch`):
    - **Sessões (`sessions`)**: busca global (`Buscar em todas as sessões`), resultados de busca (`session-hits`) e lista de sessões (`session-list`) com renomeação inline (duplo clique), atribuição de pasta (clique direito) e tags.
    - **Arquivos (`files`)**: cabeçalho de raízes do workspace com botão `+` (`Adicionar pasta ao workspace`) e árvore colapsável (`TreeNodes`, profundidade até 3).
  - Rodapé: indicador de conexão e versão (`CLI {cliVersion} · v{appVersion}`).
- **Topbar (`<header className="topbar">`)**:
  - Breadcrumb (`workspace-location`) com pasta do projeto e nome da sessão ativa ou `VIEW_LABELS[view]`.
  - Indicador de status ao vivo (`dot--live`, `turnStep`, medidor de janela de contexto em 10 segmentos, contador de tokens/custo).
  - Ações de sessão: `Parar` (durante streaming), `compactando…`, `Clonar`, `Compactar`, `Exportar`.
  - Controles customizados de janela: Minimizar, Maximizar, Fechar.
- **Toolbar do Workspace (`workspace-toolbar`)**:
  - Abas de área (`view-tabs`): `Conversa` (`chat`), `Revisão` (`review`), `Git` (`git`), `Contexto` (`context`), `Sandbox` (`sandbox`), `Ajustes` (`settings`).
  - No modo `main`, `workspace-tools` exibe botões de alternância para `Terminal` (terminal acoplado) e `Inspecionar` (painel lateral direito).
- **Barra de Busca (`findbar`)**: Ativada por `Ctrl/Cmd+F` (`findOpen`), com campo de texto, contador (`active/matches`), botões anterior/próximo e fechar.
- **Widgets de Extensão (`widgets`)**: Renderiza linhas `<pre>` enviadas por extensões via `setStatus` / `setWidget`.

### 1.2 Telas e Painéis Internos

| Tela / Componente | Arquivo | Quando é exibida | Principais Seções e Interações |
| :--- | :--- | :--- | :--- |
| **Chat & Estado Vazio** | `App.tsx`, `components/ChatMessageList.tsx` | Aba `Conversa` (`view === "chat"`) | Banner de erro RPC (`Reconectar`); estado vazio (`greeting`) com CTA `Escrever uma tarefa` / `Abrir projeto…`; stream de mensagens (`ChatBlockRow`: bolha do usuário, texto do assistente em Markdown com `Fork daqui`/`Copiar`/`Editar`, `<details className="thinking">`, `ToolBlock` com diff inline para `edit`/`write`, banners de erro/info). |
| **Composer** | `App.tsx` (`renderComposer`) | Aba `Conversa` (e fixo abaixo de outras abas no modo `buddy`) | Textarea redimensionável (`composer-resize`), chips de anexos e fila (`queued-row`), popovers de modelo/thinking/extensões (`MCP servers`, `Skills`, `.mcpb`/`.skill`), menu `/` (comandos slash), menu `@` (arquivos), prompts salvos, gravação de voz (`voz`/`gravando…`), envio (`Enter`), enfileiramento e steer (`Alt+Enter`). |
| **WorkspaceShell** | `components/WorkspaceShell.tsx` | Envolve o chat quando `view === "chat"` | Layout dividido horizontal (`react-resizable-panels`): painel primário (68% padrão, mín. 52%) e painel inspetor secundário (32% padrão, mín. 26%, máx. 48%) com alça arrastável (`workspace-split`). |
| **ActivityTimeline** | `components/ActivityTimeline.tsx` | Inspetor aberto na aba `Atividade` | Lista ordenada (`activity-timeline-list`) de `<details className="activity-item">` para cada bloco `tool`, exibindo rótulo em português, status ao vivo, `args` e `output`. |
| **ChangesPanel** | `components/ChangesPanel.tsx` | Inspetor aberto na aba `Alterações` | Contagem de operações `edit`/`write`, lista de arquivos alterados com badge `Escrita`/`Edição` e botão `Abrir revisão` (muda para `ReviewPanel`). |
| **TerminalView** | `Terminal.tsx` | Acoplado abaixo do composer (`terminalOpen`) ou tela cheia (`view === "terminal"`) | Terminal interativo `@xterm/xterm` + `FitAddon` conectado ao PTY do processo principal para o `cwd` ativo, com restauração de scrollback. |
| **ReviewPanel** | `ReviewPanel.tsx` | Aba `Revisão` (`view === "review"`) | Diffs acumulados da sessão vs. disco; alternância `lado a lado` e `palavra` (word-level diff); ações por arquivo (`blame`, `conflito`, `Reverter` com confirmação, `Marcar revisado`); lista de até 12 checkpoints com `Rewind`; sheets sobrepostos para `blame` e resolução de conflitos (`ours`/`theirs`). |
| **GitPanel** | `GitPanel.tsx` | Aba `Git` (`view === "git"`) | Status do repositório (branch, upstream, `↑`/`↓`), barra de commit (`Commit`, `Commit da sessão`, `Worktree`), lista de arquivos alterados (`Stage`/`Unstage`, `Descartar` com confirmação, clique para abrir sheet de diff), lista de `Worktrees`. |
| **ContextPanel** | `ContextPanel.tsx` | Aba `Contexto` (`view === "context"`) | Medidor da janela de contexto (tokens usados/totais, % com alertas visuais em 70%/90%), grid de estatísticas (`cds-stats`), composição por fatias e maiores blocos colapsáveis, breakdown por modelo, exportação `.md`/`.pdf` e `Mover para projeto…`. |
| **SandboxView & SandboxTerminal** | `components/SandboxView.tsx`, `SandboxTerminal.tsx` | Aba `Sandbox` (`view === "sandbox"`) | Gerenciamento de micro-VMs Alpine (QEMU/virtiofsd): seletor de instância, `+ VM`, `Remover VM`, `Boot VM`/`Desligar`, barra de comando (`Tarefa`, `Exec`, `Agendar`), `Instalar toolchain…`, `Diff do workspace`, `Snapshot`, limites de `vCPU`/`RAM MB`/`timeout s`, grid de Tarefas/Artefatos/Agendadas/Snapshots, sheet de artefato (`Enviar ao chat`) e terminal serial embutido (`SandboxTerminal`). |
| **SettingsPanel** | `SettingsPanel.tsx` | Aba `Ajustes` (`view === "settings"`) | Preferências de `Aparência` (tema `system`/`dark`/`light`, zoom `-3` a `5`, tema customizado + importação JSON), `Política de aprovação` (`ask`/`allow`/`deny`), `Orçamento` (avisar/parar em US$), `Cofre de segredos` (`safeStorage`), padrões de `Sandbox` e allowlist, `Atalhos`, `Telemetria` e `Sistema` (`Checar atualizações`, `Diagnóstico`, crash reports). |
| **ArtifactSandbox** | `ArtifactSandbox.tsx` | Janela `artifact` quando o corpo contém HTML/SVG/script | `<iframe sandbox="allow-scripts">` com CSP restritiva, seletor de revisões, alternância `Diff`/`Preview`, banner de erro em runtime com botão `Corrigir erro com Noishi`. |
| **DialogLayer** | `components/DialogLayer.tsx` | Sempre que `pendingDialog[0]` existir | Modal ARIA (`role="dialog" aria-modal="true"`) para requisições de extensão (`confirm`, `input`, `select`, `editor`) e prompts locais (`local-*`), com chips de opção, inputs e atalhos `Enter`/`Cmd+Enter`/`Escape`. |

---

## 2. Estilos Aplicados na UI

Os estilos são carregados em `apps/desktop/src/renderer/main.tsx` nesta ordem exata de cascata:
1. `styles/tokens.css`
2. `styles/fonts.css`
3. `styles/base.css`
4. `styles/cds.css`
5. `styles/screens.css`

*(Além de `@xterm/xterm/css/xterm.css` importado por `Terminal.tsx` e `SandboxTerminal.tsx`.)*

### 2.1 Design Tokens (`styles/tokens.css`)
- **Tema Padrão (Dark em `:root`)**:
  - Superfícies: `--bg-canvas: #17181d`, `--bg-window: #1c1d23`, `--bg-surface: #222329`, `--bg-elevated: #292b34`, `--bg-inset: #15161b`, `--bg-hover: #2d2f39`, `--bg-active: #383944`.
  - Bordas: `--line: #353742`, `--line-strong: #505260`.
  - Texto: `--fg: #f3f0f7`, `--fg-muted: #b6b3c2`, `--fg-faint: #a09bad`, `--fg-inverse: #16131c`.
  - Acento (Murasaki): `--accent: #9b84e8`, `--accent-hover: #ad9aef`, `--accent-press: #8669dd`, `--accent-soft: rgba(155, 132, 232, 0.14)`, `--accent-line: rgba(155, 132, 232, 0.34)`, `--on-accent: #17131f`.
  - Sinais Semânticos: `--live: #7fd0ff`, `--ok: #63d3a6`, `--warn: #e6b45c`, `--danger: #f4786e` (com variantes `-soft` e `-line`).
  - Sombras: `--shadow-1`, `--shadow-2`, `--shadow-3` e `--inset-hi`.
- **Tema Claro (`[data-theme="light"]`)**:
  - Superfícies: `--bg-canvas: #e8e8ee`, `--bg-window: #fdfcfe`, `--bg-surface: #f2f1f6`, `--bg-elevated: #ffffff`, `--bg-inset: #f5f4f8`, `--bg-hover: #e9e7f0`, `--bg-active: #e2ddeb`.
  - Texto: `--fg: #1b1722`, `--fg-muted: #2a1d35`, `--fg-faint: #726a80`, `--fg-inverse: #ffffff`.
  - Acento: `--accent: #6a4fc0`, `--accent-hover: #5b41ae`, `--accent-press: #4e3796`, `--on-accent: #ffffff`.
- **Tipografia, Raios, Movimento e Layout**:
  - Fontes: `--font-ui` (`Inter`), `--font-voice` (`Source Serif 4`), `--font-mono` (`JetBrains Mono`).
  - Escala: `--t-display: 30px`, `--t-title: 19px`, `--t-lead: 16.5px`, `--t-body: 15px`, `--t-ui: 13px`, `--t-micro: 11.5px`.
  - Raios: `--r-xs: 4px`, `--r-sm: 6px`, `--r-md: 10px`, `--r-lg: 14px`, `--r-xl: 20px`, `--r-full: 999px`.
  - Movimento: `--ease: cubic-bezier(0.32, 0.72, 0, 1)`, `--d-1: 120ms`, `--d-2: 180ms`, `--d-3: 260ms`.
  - Layout: `--sidebar-w: 260px` (sobrescrito para `238px` em `.workspace-app`), `--sidebar-collapsed: 52px`, `--topbar-h: 46px` (`48px` em `.workspace-app`), `--measure: 760px` (`780px` em `.workspace-app`).

### 2.2 Fontes Locais (`styles/fonts.css`)
- Três fontes variáveis locais em `apps/desktop/src/renderer/fonts/` (`format("woff2-variations")`, `font-weight: 100 900`, `font-display: swap`), compatíveis com a CSP `font-src 'self'` de `index.html`:
  - `Inter` (`inter.woff2`)
  - `Source Serif 4` (`serif.woff2`)
  - `JetBrains Mono` (`mono.woff2`)

### 2.3 Camadas de Estilo (`base.css`, `cds.css`, `screens.css`) e Terminal (`xtermTheme.ts`)
- **`base.css`**: Reset de box-sizing, `:focus-visible` com contorno `--accent`, primitivos de botões (`.btn`, `.btn--ghost`, `.btn--primary`, `.btn--danger`, `.btn--sm`, `.btn--icon`), `.chip`, `.pill`, `.field`, `.dot` (`.dot--live` com `@keyframes pulse`), `.meter`, `.banner` e suporte a `@media (prefers-reduced-motion: reduce)`.
- **`cds.css`**: Camada de componentes agnósticos de contexto (`.cds-surface`, `.cds-panel`, `.cds-badge`, `.cds-row`, `.cds-meter`, `.cds-stats`, `.cds-section`, `.cds-diff`, `.cds-toolbar`, `.cds-empty`, `.cds-field-row`, `.cds-segmented`) controlados por atributos `data-*` e `aria-*`.
- **`screens.css`**: Layout do shell (`.app`, `.workspace-app`, `.sidebar`, `.topbar` com `app-region: drag`, `.window-controls`), chat e Markdown (`.voice.md`, `.md-code`, tokens `.hljs-*`), composer e menus flutuantes (`.popover`, `.slash-menu`, `.saved-menu`), painéis (`ReviewPanel`, `GitPanel`, `ContextPanel`, `SettingsPanel`, `SandboxView`), inspetor (`.workspace-inspector`) e breakpoints responsivos (`1280px`, `1100px`, `980px`, `920px`, `800px`, `600px`).
- **Tematização Dinâmica e Terminal (`xtermTheme.ts`)**:
  - `App.tsx` aplica `document.documentElement.dataset.theme` via `platform.getTheme()` / `onThemeChange()` e injeta tokens customizados via `onThemeTokens()`.
  - `xtermTheme.ts` fornece `currentXtermTheme()` (paletas Dark e Light) e `observeXtermTheme()` (via `MutationObserver` em `data-theme`) para atualizar `Terminal.tsx` e `SandboxTerminal.tsx` em tempo real.

---

## 3. Como Tudo Está Funcionando (Arquitetura & Fluxo de Dados)

### 3.1 Bootstrap e Modos de Execução (`main.tsx` & `platform/bootstrap.ts`)
1. `resolvePlatformBridge()` tenta obter a configuração do sidecar via atributo `data-noishi-host` no DOM (`readSidecarConfigFromDom`) ou via comando Tauri `invoke("host_config")`, criando a ponte `createTauriPlatformBridge` (`@noishi/platform-tauri`). Caso contrário, `<PlatformProvider>` usa `window.noishi`.
2. Em ambiente Tauri (`__TAURI_INTERNALS__`), `main.tsx` verifica `smoke_mode`, `smoke_ui` e `smoke_interactive` antes de montar `<App />` (ou `<TauriUiSmokeRunner />`).

### 3.2 Gerenciamento de Estado (`stores/`)
Construído sobre `createStore.ts` (`useSyncExternalStore` do React 18) com seletores granulares para evitar re-renderizações desnecessárias durante streaming:
- **`sessionStore.ts`**: Armazena `blocks` (`text`, `thinking`, `tool`, `error`), `env`, `state` (`SessionState`), `usage` (`tokens`, `cost`), `statusWidgets`, `queued` (mensagens enfileiradas), `rpcError`, `needsInput` e `reconnecting`. Processa eventos de sessão (`message_update`, `entry_appended`, `agent_settled`, `agent_end`, `bash_execution_update`, `rpc_exit`) e requisições de UI de extensões (`notify`, `confirm`, `input`, `select`, `editor`, `setStatus`, `setWidget`).
- **`workspaceStore.ts`**: Armazena `roots` (limitado às últimas 4 pastas), `treeByRoot`, `treeOpen`, `sessions`, `sessionQuery`, `sessionHits` e `folders`.
- **`panelStore.ts`**: Armazena `activePanel` (`PanelTab`), `sidebarOpen`, `popoverOpen`, `findOpen`, `findText`, `findResult`, `pendingDialog` (fila FIFO consumida por `DialogLayer`) e `prefs`.

### 3.3 Comunicação Renderer ↔ Host / Sidecar / Tauri
- **Comandos / RPC (Renderer → Host)**:
  - `App.tsx` encapsula chamadas em `run(command)` → `platform.runSessionCommand(command)`.
  - No Tauri WebView, `createTauriPlatformBridge` chama `invoke("host_env")`, `invoke("host_run_command")` e `invoke("host_http")` (proxy Rust para `/v1/*` no sidecar Hono em `apps/host-sidecar/src/index.ts`). Fora do WebView, usa `fetch()` direto com `Bearer {token}`.
  - O sidecar roteia comandos via `routeSessionCommand` para `SessionHost` (pi CLI RPC via stdio), `CoworkService` (sandbox) e `createDesktopCommands` (fs/git/prefs).
- **Eventos / Streaming (Host → Renderer)**:
  - No Tauri WebView, `connectSse()` invoca `"host_sse_start"` (thread Rust lendo `GET /v1/events` e emitindo eventos `"host-sse-frame"`). Fora do WebView, usa `EventSource` nativo.
  - Eventos despachados: `"session"`, `"extension-ui"`, `"sandbox"`, `"pty-data"`, `"pty-exit"` e `"sandbox-tty-data"`.

### 3.4 Renderização de Markdown (`markdownWorkerClient.ts` & `workers/markdown.worker.ts`)
1. `MarkdownBody` (`ChatMessageList.tsx`) consulta primeiro o cache em memória (`htmlCache`, limite FIFO de 300 entradas).
2. Se não estiver em cache, envia o texto para um Web Worker singleton (`markdown.worker.ts`), que faz o parse com `Marked` (`gfm: true`, `breaks: true`), destaca código com `highlight.js/lib/common` (incluindo cabeçalho `.md-code-head` com botão `Copiar`) e filtra links (`https:`, `mailto:`, `noishi:`).
3. De volta à thread principal, `DOMPurify.sanitize(...)` higieniza o HTML antes de armazená-lo no cache e injetá-lo via `dangerouslySetInnerHTML`. Caso `Worker` não esteja disponível, `markdown.ts` executa o mesmo fluxo de forma síncrona.
