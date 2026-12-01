#!/usr/bin/env node
/**
 * Verifica entregáveis do ROADMAP-POS-PLANO (estrutura + probes presentes).
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
let fail = 0;

function pass(id, msg) {
	console.log(`OK  ${id}: ${msg}`);
}
function failCheck(id, msg) {
	console.error(`FAIL ${id}: ${msg}`);
	fail++;
}

const requiredFiles = [
	"packages/noishi-host/package.json",
	"probe/legacy-electron-skip.mjs",
	"packages/platform-tauri/src/index.ts",
	"probe/sse-sidecar.mjs",
	"probe/tauri-session-e2e.mjs",
	"probe/sandbox-e2e-sidecar.mjs",
	"probe/toolchain-e2e-sidecar.mjs",
	"probe/agent-flow-sidecar.mjs",
	"probe/fixtures/noishi-rpc-stub.mjs",
	"probe/extension-ui-sidecar.mjs",
	"probe/sandbox-tty-sidecar.mjs",
	"probe/gap-pos-plano.mjs",
	"DOCS/ROADMAP-POS-PLANO.md",
];

for (const f of requiredFiles) {
	existsSync(join(root, f)) ? pass(`file:${f}`, "presente") : failCheck(`file:${f}`, "ausente");
}

const libRs = readFileSync(join(root, "apps/desktop-tauri/src-tauri/src/lib.rs"), "utf8");
libRs.includes("host_http") && libRs.includes("host_sse_start") && libRs.includes("host_sse_stop")
	? pass("p1:rust", "proxy HTTP + SSE")
	: failCheck("p1:rust", "falta proxy");

const pkg = readFileSync(join(root, "package.json"), "utf8");
pkg.includes("probe:tauri-session-e2e") && pkg.includes("probe:sse-sidecar")
	? pass("p2:scripts", "npm scripts")
	: failCheck("p2:scripts", "scripts ausentes");

const decisions = readFileSync(join(root, "DOCS/DECISIONS.md"), "utf8");
decisions.includes("ADR-007")
	? pass("p1:adr", "ADR-007 transporte webview")
	: failCheck("p1:adr", "ADR-007");

decisions.includes("ADR-008")
	? pass("p6d:adr", "ADR-008 single-window")
	: failCheck("p6d:adr", "ADR-008");

existsSync(join(root, "packages/noishi-host/src/services/headless-pdf.ts"))
	? pass("p6a:pdf", "headless PDF")
	: failCheck("p6a:pdf", "headless-pdf.ts");

libRs.includes("TrayIconBuilder") && libRs.includes("fn tray_badge")
	? pass("p6c:tray", "tray + tray_badge")
	: failCheck("p6c:tray", "tray");

const platformTauriFind = readFileSync(join(root, "packages/platform-tauri/src/index.ts"), "utf8");
platformTauriFind.includes("createTauriFindApi")
	? pass("p6b:find", "find webview")
	: failCheck("p6b:find", "find");

const retirement = readFileSync(join(root, "DOCS/ELECTRON-RETIREMENT.md"), "utf8");
retirement.includes("Evidência")
	? pass("p4:retirement", "coluna evidência")
	: failCheck("p4:retirement", "checklist sem evidência");

existsSync(join(root, "apps/electron-legacy"))
	? failCheck("p7:electron", "electron-legacy ainda no tree")
	: pass("p7:electron", "removido do monorepo");

if (fail > 0) {
	console.error(`gap-pos-plano: ${fail} falha(s)`);
	process.exit(1);
}
console.log("gap-pos-plano OK");