#!/usr/bin/env node
/**
 * Verifica lacunas do plano desktop Tauri / UI híbrida contra o repositório.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { execSync } from "node:child_process";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
const checks = [];

function pass(id, detail) {
	checks.push({ id, ok: true, detail });
}
function fail(id, detail) {
	checks.push({ id, ok: false, detail });
}

const requiredDocs = [
	"DOCS/DECISIONS.md",
	"DOCS/UI-WORKSPACE-SPEC.md",
	"DOCS/TAURI-IPC.md",
	"DOCS/ROADMAP-DESKTOP-TAURI-UI.md",
	"DOCS/PARITY.md",
	"DOCS/INSTALL-TAURI.md",
	"DOCS/ELECTRON-RETIREMENT.md",
	"DOCS/FASE6-VERIFICATION.md",
	"DOCS/ROADMAP-GAP-AUDIT.md",
];
for (const doc of requiredDocs) {
	existsSync(join(root, doc)) ? pass(`doc:${doc}`, "presente") : fail(`doc:${doc}`, "ausente");
}

const tauriIcons = join(root, "apps/desktop-tauri/src-tauri/icons/icon.png");
existsSync(tauriIcons) ? pass("tauri:icons", "icon.png presente") : fail("tauri:icons", "rode npm run prepare:tauri");

const requiredPackages = [
	"packages/noishi-host/package.json",
	"packages/platform/package.json",
	"packages/platform-tauri/package.json",
	"apps/host-sidecar/package.json",
	"apps/desktop-tauri/package.json",
	"packages/noishi-host/src/host/command-router.ts",
	"packages/noishi-host/src/host/headless-env.ts",
	"packages/noishi-host/src/services/terminal-core.ts",
	"apps/desktop/src/renderer/platform/bootstrap.ts",
	"scripts/prepare-tauri.mjs",
	"scripts/stage-tauri-host.mjs",
	"apps/desktop-tauri/src-tauri/capabilities/default.json",
];
for (const pkg of requiredPackages) {
	existsSync(join(root, pkg)) ? pass(`pkg:${pkg}`, "presente") : fail(`pkg:${pkg}`, "ausente");
}

existsSync(join(root, "apps/electron-legacy"))
	? fail("p7:electron-removed", "apps/electron-legacy ainda existe")
	: pass("p7:electron-removed", "shell Electron removido do monorepo");

{
	const hits = [];
	const rendererRoot = join(root, "apps/desktop/src/renderer");
	const walk = (dir) => {
		for (const name of readdirSync(dir, { withFileTypes: true })) {
			const full = join(dir, name.name);
			if (name.isDirectory()) walk(full);
			else if (/\.(ts|tsx)$/.test(name.name)) {
				const text = readFileSync(full, "utf8");
				if (text.includes("window.noishi")) hits.push(full.slice(root.length + 1));
			}
		}
	};
	walk(rendererRoot);
	if (hits.length === 0) pass("renderer-window-noishi", "renderer sem window.noishi direto");
	else fail("renderer-window-noishi", hits.join("; "));
}

const uiComponents = [
	"apps/desktop/src/renderer/components/WorkspaceShell.tsx",
	"apps/desktop/src/renderer/components/ActivityTimeline.tsx",
	"apps/desktop/src/renderer/components/ChangesPanel.tsx",
];
for (const c of uiComponents) {
	existsSync(join(root, c)) ? pass(`ui:${c}`, "presente") : fail(`ui:${c}`, "ausente");
}

const tauriConf = JSON.parse(readFileSync(join(root, "apps/desktop-tauri/src-tauri/tauri.conf.json"), "utf8"));
const extBin = tauriConf.bundle?.externalBin ?? [];
Array.isArray(extBin) && extBin.includes("binaries/noishi-host")
	? pass("tauri:externalBin", "noishi-host configurado")
	: fail("tauri:externalBin", "falta binaries/noishi-host");

const libRs = readFileSync(join(root, "apps/desktop-tauri/src-tauri/src/lib.rs"), "utf8");
libRs.includes('sidecar("noishi-host")')
	? pass("tauri:lib-sidecar", "spawn via shell sidecar")
	: fail("tauri:lib-sidecar", "lib.rs sem sidecar noishi-host");

libRs.includes("fn host_env") && libRs.includes("fn host_run_command")
	? pass("tauri:host-proxy", "proxy Rust host_env/host_run_command")
	: fail("tauri:host-proxy", "falta proxy IPC no lib.rs");

libRs.includes("fn host_http") && libRs.includes("fn host_sse_start")
	? pass("tauri:host-sse-pty", "proxy host_http + host_sse_start")
	: fail("tauri:host-sse-pty", "falta host_http/host_sse no lib.rs");

const platformTauri = readFileSync(join(root, "packages/platform-tauri/src/index.ts"), "utf8");
platformTauri.includes('"host_http"') && platformTauri.includes("host_sse_start")
	? pass("tauri:platform-proxy", "platform-tauri usa invoke host_http/SSE")
	: fail("tauri:platform-proxy", "platform-tauri sem proxy webview");

const stagedHost = join(root, "apps/desktop-tauri/src-tauri/resources/host/index.mjs");
existsSync(stagedHost)
	? pass("tauri:staged-host", "bundle host presente (rode stage:tauri-host)")
	: fail("tauri:staged-host", "ausente — npm run stage:tauri-host");

const launcherPath = join(root, "apps/desktop-tauri/src-tauri/binaries/noishi-host-x86_64-unknown-linux-gnu");
if (existsSync(launcherPath)) {
	const launcherSh = readFileSync(launcherPath, "utf8");
	launcherSh.includes("lib/Noishi/resources/host") && launcherSh.includes("$HERE/resources/host")
		? pass("tauri:launcher-deb", "launcher resolve deb + bundle release")
		: fail("tauri:launcher-deb", "launcher sem caminhos de host");
} else {
	fail("tauri:launcher-deb", "launcher ausente — npm run stage:tauri-host");
}

for (const script of ["probe/sidecar-session.mjs", "probe/host-e2e.mjs", "probe/git-e2e-sidecar.mjs"]) {
	existsSync(join(root, script)) ? pass(`e2e:${script}`, "presente") : fail(`e2e:${script}`, "ausente");
}

const sidecarSource = readFileSync(join(root, "apps/host-sidecar/src/index.ts"), "utf8");
sidecarSource.includes("hono/cors")
	? pass("sidecar:cors", "CORS para webview Tauri")
	: fail("sidecar:cors", "falta cors no host-sidecar");

sidecarSource.includes("/v1/debug/extension-ui")
	? pass("sidecar:debug-extension-ui", "probe extension-ui")
	: fail("sidecar:debug-extension-ui", "falta debug extension-ui");

const ptyRoutes = ["/v1/pty/create", "/v1/sandbox-tty/open", "/v1/pty/write", "headlessDesktopHooks"];
for (const needle of ptyRoutes) {
	sidecarSource.includes(needle)
		? pass(`sidecar:${needle}`, "presente")
		: fail(`sidecar:${needle}`, "ausente no host-sidecar");
}

const pkgJson = JSON.parse(readFileSync(join(root, "apps/desktop/package.json"), "utf8"));
pkgJson.dependencies?.["react-resizable-panels"]
	? pass("dep:react-resizable-panels", "declarado")
	: fail("dep:react-resizable-panels", "falta em apps/desktop");

let tscOk = false;
try {
	execSync("npm run check", { cwd: root, stdio: "pipe" });
	tscOk = true;
} catch {
	tscOk = false;
}
tscOk ? pass("tsc", "npm run check passou") : fail("tsc", "npm run check falhou");

const failed = checks.filter((c) => !c.ok);
console.log(JSON.stringify({ ok: failed.length === 0, total: checks.length, failed: failed.length, checks }, null, 2));
process.exit(failed.length === 0 ? 0 : 1);