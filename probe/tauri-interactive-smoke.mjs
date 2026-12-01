#!/usr/bin/env node
/**
 * WebView Tauri: SSE relay, PTY stream, sessão agente e extension-ui via platform-tauri.
 */
import { spawn, execFileSync, execSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, readdirSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { setTimeout as delay } from "node:timers/promises";

const root = join(import.meta.dirname, "..");
const smokeOut = join(tmpdir(), `noishi-tauri-inter-smoke-${process.pid}.json`);
const rendererSmokeOut = join(tmpdir(), `noishi-tauri-inter-renderer-${process.pid}.json`);

function resolveBinary() {
	if (process.env.NOISHI_TAURI_BIN && existsSync(process.env.NOISHI_TAURI_BIN)) {
		return { binPath: process.env.NOISHI_TAURI_BIN, extractRoot: null };
	}
	const release = join(root, "apps/desktop-tauri/src-tauri/target/release/noishi-desktop-tauri");
	if (existsSync(release)) return { binPath: release, extractRoot: null };
	const debug = join(root, "apps/desktop-tauri/src-tauri/target/debug/noishi-desktop-tauri");
	if (existsSync(debug)) return { binPath: debug, extractRoot: null };
	return null;
}

function assertRenderer(renderer, mode) {
	if (!renderer.ok) throw new Error(`${mode}: ${JSON.stringify(renderer)}`);
	if (!renderer.sessionSseOk || !renderer.ptyStreamOk || !renderer.extensionUiOk) {
		throw new Error(`${mode} interactive: ${JSON.stringify(renderer)}`);
	}
}

async function runOnce(extraEnv, label, deadlineMs, assertUi) {
	const resolved = resolveBinary();
	if (!resolved) throw new Error("binário Tauri ausente (cargo build / build:tauri)");
	const { binPath } = resolved;

	let launch = { cmd: binPath, args: [] };
	if (!process.env.DISPLAY || process.env.NOISHI_FORCE_XVFB === "1") {
		try {
			execSync("command -v xvfb-run", { stdio: "ignore" });
			launch = { cmd: "xvfb-run", args: ["-a", binPath] };
		} catch {
			throw new Error("defina DISPLAY ou instale xvfb-run");
		}
	}

	let child;
	try {
		for (const f of [smokeOut, rendererSmokeOut]) {
			try {
				unlinkSync(f);
			} catch {
				// ignore
			}
		}

		child = spawn(launch.cmd, launch.args, {
			env: {
				...process.env,
				NOISHI_SMOKE_OUT: smokeOut,
				NOISHI_SMOKE_RENDERER_OUT: rendererSmokeOut,
				NOISHI_SMOKE_EXIT: "1",
				NOISHI_ALLOW_DEBUG: "1",
				NOISHI_DESKTOP_CLI:
					process.env.NOISHI_DESKTOP_CLI ??
					join(root, "probe/fixtures/noishi-rpc-stub.mjs"),
				...extraEnv,
			},
			stdio: ["ignore", "inherit", "inherit"],
		});

		const deadline = Date.now() + deadlineMs;
		while (Date.now() < deadline) {
			if (existsSync(rendererSmokeOut)) break;
			if (child.exitCode != null && !existsSync(rendererSmokeOut)) {
				throw new Error(`${label}: app exit ${child.exitCode} before smoke file`);
			}
			await delay(200);
		}
		if (!existsSync(rendererSmokeOut)) throw new Error(`${label}: timeout renderer smoke`);

		const renderer = JSON.parse(readFileSync(rendererSmokeOut, "utf8"));
		if (assertUi) {
			if (!renderer.uiShellOk || !renderer.ptyStreamOk || !renderer.extensionUiOk) {
				throw new Error(`${label}: ${JSON.stringify(renderer)}`);
			}
			console.log(`${label} OK`, binPath);
			return;
		}
		assertRenderer(renderer, label);

		await new Promise((resolve) => {
			child.on("exit", resolve);
			if (child.exitCode != null) resolve(child.exitCode);
		});
		console.log(`${label} OK`, binPath);
	} finally {
		if (child && child.exitCode == null) child.kill("SIGTERM");
		for (const f of [smokeOut, rendererSmokeOut]) {
			try {
				unlinkSync(f);
			} catch {
				// ignore
			}
		}
	}
}

try {
	await runOnce({ NOISHI_SMOKE_INTERACTIVE: "1" }, "tauri-interactive-smoke", 120_000, false);
	await runOnce({ NOISHI_SMOKE_UI: "1", NOISHI_SMOKE_INTERACTIVE: "1" }, "tauri-ui-smoke", 180_000, true);
	console.log("tauri-interactive-smoke OK");
} catch (err) {
	console.error("tauri-interactive-smoke FAIL:", err instanceof Error ? err.message : err);
	process.exitCode = 1;
}