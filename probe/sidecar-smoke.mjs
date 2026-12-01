#!/usr/bin/env node
/**
 * Sobe o host-sidecar, aguarda URL/token e valida /health e /v1/env.
 */
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
const timeoutMs = 45_000;

let baseUrl = null;
let token = null;
let verified = false;

const child = spawn("npm", ["run", "start", "--workspace", "@noishi/host-sidecar"], {
	cwd: root,
	stdio: ["ignore", "pipe", "inherit"],
	env: { ...process.env, NOISHI_APP_VERSION: "0.1.0-smoke" },
});

const rl = createInterface({ input: child.stdout });
const started = Date.now();

const fail = (message) => {
	child.kill("SIGTERM");
	console.error(`sidecar-smoke FAIL: ${message}`);
	process.exit(1);
};

rl.on("line", (line) => {
	if (line.startsWith("NOISHI_HOST_URL=")) baseUrl = line.slice("NOISHI_HOST_URL=".length).trim();
	if (line.startsWith("NOISHI_HOST_TOKEN=")) token = line.slice("NOISHI_HOST_TOKEN=".length).trim();
	if (baseUrl && token) void verify();
});

child.on("exit", (code) => {
	if (!baseUrl || !token) fail(`sidecar exit ${code ?? "?"} before ready`);
});

setInterval(() => {
	if (Date.now() - started > timeoutMs) fail("timeout waiting for sidecar");
}, 1000);

async function verify() {
	if (!baseUrl || !token || verified) return;
	verified = true;
	rl.close();
	try {
		const health = await fetch(`${baseUrl}/health`);
		if (!health.ok) fail(`health ${health.status}`);
		const env = await fetch(`${baseUrl}/v1/env`, { headers: { Authorization: `Bearer ${token}` } });
		if (!env.ok) fail(`env ${env.status}`);
		const body = await env.json();
		if (!body.platform) fail("env missing platform");
		console.log("sidecar-smoke OK", baseUrl);
		child.kill("SIGTERM");
		process.exit(0);
	} catch (error) {
		fail(error instanceof Error ? error.message : String(error));
	}
}