#!/usr/bin/env node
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

await run("host-e2e.mjs");
await run("sse-sidecar.mjs");
await run("tauri-session-e2e.mjs");
await run("sandbox-e2e-sidecar.mjs");
await run("toolchain-e2e-sidecar.mjs");
await run("sandbox-tty-sidecar.mjs");
console.log("host-e2e-full OK");