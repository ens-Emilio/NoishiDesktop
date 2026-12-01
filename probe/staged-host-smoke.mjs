#!/usr/bin/env node
/**
 * Smoke do bundle empacotado (resources/host) via launcher noishi-host-*.
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
const hostDir = join(root, "apps/desktop-tauri/src-tauri/resources/host");
const launcher = join(root, "apps/desktop-tauri/src-tauri/binaries/noishi-host-x86_64-unknown-linux-gnu");

if (!existsSync(join(hostDir, "index.mjs"))) {
	console.error("staged-host-smoke FAIL: rode npm run stage:tauri-host");
	process.exit(1);
}
if (!existsSync(launcher)) {
	console.error("staged-host-smoke FAIL: launcher ausente");
	process.exit(1);
}

const token = "probe-staged-token";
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
	const res = await fetch(`${baseUrl}/v1/env`, {
		headers: { Authorization: `Bearer ${token}` },
	});
	if (!res.ok) throw new Error(`/v1/env HTTP ${res.status}`);
	console.log("staged-host-smoke OK", baseUrl);
	process.exitCode = 0;
} catch (err) {
	console.error("staged-host-smoke FAIL:", err.message);
	process.exitCode = 1;
} finally {
	child.kill("SIGTERM");
}