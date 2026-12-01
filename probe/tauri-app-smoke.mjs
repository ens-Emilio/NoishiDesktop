#!/usr/bin/env node
/**
 * Sobe o binário Tauri (xvfb) e confirma spawn automático do sidecar via NOISHI_SMOKE_OUT.
 */
import { spawn, execFileSync, execSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, readdirSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { setTimeout as delay } from "node:timers/promises";

const root = join(import.meta.dirname, "..");
const smokeOut = join(tmpdir(), `noishi-tauri-smoke-${process.pid}.json`);
const rendererSmokeOut = join(tmpdir(), `noishi-tauri-renderer-smoke-${process.pid}.json`);

function resolveBinary() {
	if (process.env.NOISHI_TAURI_BIN && existsSync(process.env.NOISHI_TAURI_BIN)) {
		return { binPath: process.env.NOISHI_TAURI_BIN, extractRoot: null };
	}
	const release = join(root, "apps/desktop-tauri/src-tauri/target/release/noishi-desktop-tauri");
	if (existsSync(release)) return { binPath: release, extractRoot: null };

	const bundleDir = join(root, "apps/desktop-tauri/src-tauri/target/release/bundle/deb");
	if (existsSync(bundleDir)) {
		const deb = readdirSync(bundleDir).find((n) => n.endsWith(".deb"));
		if (deb) {
			const extractRoot = mkdtempSync(join(tmpdir(), "noishi-tauri-extract-"));
			execFileSync("dpkg-deb", ["-x", join(bundleDir, deb), extractRoot], { stdio: "pipe" });
			const bin = join(extractRoot, "usr/bin/noishi-desktop-tauri");
			if (existsSync(bin)) return { binPath: bin, extractRoot };
		}
	}
	return null;
}

const resolved = resolveBinary();
if (!resolved) {
	if (process.env.NOISHI_DEB_OPTIONAL === "1") {
		console.log("tauri-app-smoke SKIP: binário ausente (build:tauri)");
		process.exit(0);
	}
	console.error("tauri-app-smoke FAIL: rode npm run build:tauri ou defina NOISHI_TAURI_BIN");
	process.exit(1);
}

const { binPath, extractRoot } = resolved;
let child;

function appSpawnArgs() {
	if (process.env.DISPLAY) return { cmd: binPath, args: [] };
	try {
		execSync("command -v xvfb-run", { stdio: "ignore" });
		return { cmd: "xvfb-run", args: ["-a", binPath] };
	} catch {
		throw new Error("defina DISPLAY ou instale xvfb-run (apt install xvfb)");
	}
}

const launch = appSpawnArgs();

try {
	child = spawn(launch.cmd, launch.args, {
		env: {
			...process.env,
			NOISHI_SMOKE_OUT: smokeOut,
			NOISHI_SMOKE_RENDERER_OUT: rendererSmokeOut,
			NOISHI_SMOKE_EXIT: "1",
			NOISHI_CLI_ROOT: process.env.NOISHI_CLI_ROOT ?? "",
		},
		stdio: ["ignore", "inherit", "inherit"],
	});

	const deadline = Date.now() + 90_000;
	while (Date.now() < deadline) {
		if (existsSync(smokeOut) && existsSync(rendererSmokeOut)) break;
		if (child.exitCode != null && (!existsSync(smokeOut) || !existsSync(rendererSmokeOut))) {
			throw new Error(`app exit ${child.exitCode} before smoke files`);
		}
		await delay(200);
	}
	if (!existsSync(smokeOut)) throw new Error("timeout waiting for NOISHI_SMOKE_OUT");
	if (!existsSync(rendererSmokeOut)) throw new Error("timeout waiting for NOISHI_SMOKE_RENDERER_OUT");

	const cfg = JSON.parse(readFileSync(smokeOut, "utf8"));
	if (!cfg.baseUrl || !cfg.token) throw new Error("smoke file missing baseUrl/token");

	const envRes = await fetch(`${cfg.baseUrl}/v1/env`, {
		headers: { Authorization: `Bearer ${cfg.token}` },
	});
	if (!envRes.ok) throw new Error(`/v1/env HTTP ${envRes.status}`);
	const body = await envRes.json();
	if (!body.platform) throw new Error("env missing platform");

	const renderer = JSON.parse(readFileSync(rendererSmokeOut, "utf8"));
	if (!renderer.ok || !renderer.platformOk || !renderer.hostReady || !renderer.commandOk) {
		throw new Error(`renderer smoke: ${JSON.stringify(renderer)}`);
	}
	if (renderer.sseOk === false || renderer.httpOk === false) {
		throw new Error(`renderer bridge smoke: ${JSON.stringify(renderer)}`);
	}

	await new Promise((resolve) => {
		child.on("exit", resolve);
		if (child.exitCode != null) resolve(child.exitCode);
	});
	if (child.exitCode != null && child.exitCode !== 0) {
		throw new Error(`app exit code ${child.exitCode}`);
	}

	console.log("tauri-app-smoke OK", binPath, cfg.baseUrl);
} catch (err) {
	console.error("tauri-app-smoke FAIL:", err instanceof Error ? err.message : err);
	process.exitCode = 1;
} finally {
	if (child && child.exitCode == null) child.kill("SIGTERM");
	for (const f of [smokeOut, rendererSmokeOut]) {
		try {
			unlinkSync(f);
		} catch {
			// ignore
		}
	}
	if (extractRoot) rmSync(extractRoot, { recursive: true, force: true });
}

process.exit(process.exitCode ?? 0);