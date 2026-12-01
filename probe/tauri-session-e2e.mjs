#!/usr/bin/env node
/**
 * Caminho Tauri: sidecar SSE + comandos sessão leves + agrega host-e2e.
 */
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { withSidecar } from "./sidecar-session.mjs";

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

await run("sse-sidecar.mjs");
await run("agent-flow-sidecar.mjs");

await withSidecar(async ({ call }) => {
	const diag = await call({ type: "diagnostics" });
	if (!diag.ok) throw new Error(`diagnostics: ${JSON.stringify(diag)}`);

	const git = await call({ type: "gitStatus", cwd: process.env.HOME ?? "/tmp" });
	if (!git.ok) throw new Error(`gitStatus: ${JSON.stringify(git).slice(0, 200)}`);
});

console.log("tauri-session-e2e OK");