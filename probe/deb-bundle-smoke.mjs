#!/usr/bin/env node
/**
 * Extrai um .deb Noishi e valida o sidecar empacotado (layout de instalação Linux).
 */
import { spawn, execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const root = join(import.meta.dirname, "..");

function resolveDeb() {
	if (process.env.NOISHI_DEB && existsSync(process.env.NOISHI_DEB)) return process.env.NOISHI_DEB;
	const bundleDir = join(root, "apps/desktop-tauri/src-tauri/target/release/bundle/deb");
	if (existsSync(bundleDir)) {
		const match = readdirSync(bundleDir).find((n) => n.endsWith(".deb"));
		if (match) return join(bundleDir, match);
	}
	return null;
}

const debPath = resolveDeb();
if (!debPath) {
	if (process.env.NOISHI_DEB_OPTIONAL === "1") {
		console.log("deb-bundle-smoke SKIP: nenhum .deb (defina NOISHI_DEB ou rode npm run build:tauri)");
		process.exit(0);
	}
	console.error("deb-bundle-smoke FAIL: .deb não encontrado");
	process.exit(1);
}

const extractRoot = mkdtempSync(join(tmpdir(), "noishi-deb-"));
let child;
try {
	execFileSync("dpkg-deb", ["-x", debPath, extractRoot], { stdio: "inherit" });
	const launcher = join(extractRoot, "usr/bin/noishi-host");
	const hostIndex = join(extractRoot, "usr/lib/Noishi/resources/host/index.mjs");
	const mainBin = join(extractRoot, "usr/bin/noishi-desktop-tauri");
	for (const [label, path] of [
		["launcher", launcher],
		["host bundle", hostIndex],
		["tauri binary", mainBin],
	]) {
		if (!existsSync(path)) throw new Error(`ausente no .deb: ${label} (${path})`);
	}

	const launcherSh = readFileSync(launcher, "utf8");
	if (!launcherSh.includes("lib/Noishi/resources/host")) {
		throw new Error("launcher no .deb desatualizado — rode npm run build:tauri");
	}

	const token = "probe-deb-token";
	child = spawn(launcher, [], {
		env: {
			...process.env,
			NOISHI_HOST_TOKEN: token,
			NOISHI_HOST_PORT: "0",
			NOISHI_APP_VERSION: "0.1.0-deb-smoke",
		},
		stdio: ["ignore", "pipe", "inherit"],
	});

	let baseUrl = null;
	const deadline = Date.now() + 60_000;
	child.stdout.on("data", (chunk) => {
		for (const line of chunk.toString().split(/\r?\n/)) {
			if (line.startsWith("NOISHI_HOST_URL=")) baseUrl = line.slice("NOISHI_HOST_URL=".length).trim();
		}
	});

	while (!baseUrl && Date.now() < deadline) {
		await new Promise((r) => setTimeout(r, 50));
		if (child.exitCode != null) throw new Error(`sidecar exit ${child.exitCode} before ready`);
	}
	if (!baseUrl) throw new Error("timeout waiting for NOISHI_HOST_URL");

	const health = await fetch(`${baseUrl}/health`);
	if (!health.ok) throw new Error(`/health HTTP ${health.status}`);
	const env = await fetch(`${baseUrl}/v1/env`, { headers: { Authorization: `Bearer ${token}` } });
	if (!env.ok) throw new Error(`/v1/env HTTP ${env.status}`);
	const body = await env.json();
	if (!body.platform) throw new Error("env missing platform");

	console.log("deb-bundle-smoke OK", debPath, baseUrl);
	process.exitCode = 0;
} catch (err) {
	console.error("deb-bundle-smoke FAIL:", err instanceof Error ? err.message : err);
	process.exitCode = 1;
} finally {
	rmSync(extractRoot, { recursive: true, force: true });
	try {
		child?.kill?.("SIGTERM");
	} catch {
		// ignore
	}
}