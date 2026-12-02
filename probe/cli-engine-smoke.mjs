#!/usr/bin/env node
/**
 * Verifica a CLI embutida (resources/cli) e o motor de escolha de CLI
 * (listCliEngines / setCliEngine) no host empacotado.
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
const hostDir = join(root, "apps/desktop-tauri/src-tauri/resources/host");
const cliDir = join(root, "apps/desktop-tauri/src-tauri/resources/cli");
const launcher = join(root, "apps/desktop-tauri/src-tauri/binaries/noishi-host-x86_64-unknown-linux-gnu");

if (!existsSync(join(cliDir, "cli-runtime.js"))) {
	console.error("cli-engine-smoke FAIL: rode npm run stage:tauri-cli");
	process.exit(1);
}

const token = "probe-cli-engine-token";
const child = spawn(launcher, [], {
	env: { ...process.env, NOISHI_HOST_DIR: hostDir, NOISHI_HOST_TOKEN: token, NOISHI_HOST_PORT: "0" },
	stdio: ["ignore", "pipe", "inherit"],
});

let baseUrl = null;
const deadline = Date.now() + 45_000;

child.stdout.on("data", (chunk) => {
	for (const line of chunk.toString().split(/\r?\n/)) {
		if (line.startsWith("NOISHI_HOST_URL=")) baseUrl = line.slice("NOISHI_HOST_URL=".length).trim();
	}
});

async function waitReady() {
	while (!baseUrl && Date.now() < deadline) {
		await new Promise((r) => setTimeout(r, 50));
	}
	if (!baseUrl) throw new Error("timeout waiting for NOISHI_HOST_URL");
}

try {
	await waitReady();
	const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };

	const env = await fetch(`${baseUrl}/v1/env`, { headers }).then((r) => r.json());
	if (!env.cliPath || !env.cliVersion) {
		throw new Error(`/v1/env missing cliPath/cliVersion: ${JSON.stringify(env)}`);
	}

	const listed = await fetch(`${baseUrl}/v1/command`, {
		method: "POST",
		headers,
		body: JSON.stringify({ command: { type: "listCliEngines" } }),
	}).then((r) => r.json());
	if (!listed.ok || !listed.data?.active) {
		throw new Error(`listCliEngines failed: ${JSON.stringify(listed)}`);
	}

	const bundled = listed.data.candidates.find((c) => c.mode === "bundled");
	if (!bundled?.available || !bundled.version) {
		throw new Error(`bundled candidate unavailable: ${JSON.stringify(bundled)}`);
	}

	const switched = await fetch(`${baseUrl}/v1/command`, {
		method: "POST",
		headers,
		body: JSON.stringify({ command: { type: "setCliEngine", mode: "bundled" } }),
	}).then((r) => r.json());
	if (!switched.ok || switched.data?.active?.source !== "bundled") {
		throw new Error(`setCliEngine(bundled) failed: ${JSON.stringify(switched)}`);
	}

	// Restore default "auto" mode
	await fetch(`${baseUrl}/v1/command`, {
		method: "POST",
		headers,
		body: JSON.stringify({ command: { type: "setCliEngine", mode: "auto" } }),
	});

	console.log("cli-engine-smoke OK", {
		cliVersion: env.cliVersion,
		activeSource: switched.data.active.source,
		candidates: listed.data.candidates.map((c) => `${c.mode}:${c.available ? c.version : "n/a"}`),
	});
	process.exitCode = 0;
} catch (err) {
	console.error("cli-engine-smoke FAIL:", err.message);
	process.exitCode = 1;
} finally {
	child.kill("SIGTERM");
}
