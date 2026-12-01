#!/usr/bin/env node
/**
 * Auditoria final ROADMAP-POS-PLANO: orquestra verificadores estruturais + e2e (onde aplicável).
 */
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

function npmRun(script, extraEnv = {}) {
	return new Promise((resolve, reject) => {
		const child = spawn("npm", ["run", script], {
			cwd: repoRoot,
			stdio: "inherit",
			env: { ...process.env, ...extraEnv },
		});
		child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`npm run ${script} exit ${code}`))));
	});
}

function nodeScript(rel, extraEnv = {}) {
	return new Promise((resolve, reject) => {
		const child = spawn(process.execPath, [join(repoRoot, rel)], {
			cwd: repoRoot,
			stdio: "inherit",
			env: { ...process.env, ...extraEnv },
		});
		child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`${rel} exit ${code}`))));
	});
}

await npmRun("check");
await npmRun("probe:gap-desktop");
await npmRun("probe:gap-pos-plano");
await npmRun("probe:host-e2e");
await npmRun("probe:tauri-session-e2e");

if (process.env.SKIP_TAURI_BUILD !== "1") {
	const target = process.env.CARGO_TARGET_DIR || join(repoRoot, "apps/desktop-tauri/src-tauri/target");
	await npmRun("build:tauri", { CARGO_TARGET_DIR: target });
	await npmRun("probe:deb-bundle");
	await npmRun("probe:tauri-app");
	await npmRun("probe:tauri-interactive");
}

if (process.env.PROBE_SANDBOX === "1") {
	await npmRun("probe:host-e2e-full", { PROBE_SANDBOX: "1" });
}

if (process.env.PROBE_DEB_INSTALL === "1") {
	await nodeScript("probe/deb-install-smoke.mjs", { PROBE_DEB_INSTALL: "1" });
}

console.log("gap-final OK");