#!/usr/bin/env node
/**
 * E2e git/review via host-sidecar HTTP (caminho Tauri).
 */
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const probeDir = dirname(fileURLToPath(import.meta.url));

async function run(script) {
	return new Promise((resolve, reject) => {
		const child = spawn(process.execPath, [join(probeDir, script)], {
			stdio: "inherit",
			env: process.env,
		});
		child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`${script} exit ${code}`))));
	});
}

try {
	await run("git-e2e-sidecar.mjs");
	await run("review-e2e-sidecar.mjs");
	await run("system-e2e-sidecar.mjs");
	await run("pty-sidecar.mjs");
	await run("sse-sidecar.mjs");
	await run("agent-flow-sidecar.mjs");
	await run("extension-ui-sidecar.mjs");
	console.log("host-e2e OK");
} catch (err) {
	console.error("host-e2e FAIL:", err instanceof Error ? err.message : err);
	process.exit(1);
}