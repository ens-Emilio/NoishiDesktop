/**
 * Sobe o host-sidecar (ou usa NOISHI_HOST_URL + NOISHI_HOST_TOKEN) e expõe call(command).
 */
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { existsSync } from "node:fs";

const repoRoot = fileURLToPath(new URL("..", import.meta.url));
const defaultRpcStub = join(repoRoot, "probe/fixtures/noishi-rpc-stub.mjs");

function sidecarEnv() {
	const env = {
		...process.env,
		NOISHI_APP_VERSION: process.env.NOISHI_APP_VERSION ?? "0.1.0-host-e2e",
		NOISHI_ALLOW_DEBUG: process.env.NOISHI_ALLOW_DEBUG ?? "1",
	};
	if (!process.env.NOISHI_CLI_ROOT && !process.env.NOISHI_DESKTOP_CLI && existsSync(defaultRpcStub)) {
		env.NOISHI_DESKTOP_CLI = defaultRpcStub;
	}
	return env;
}

export async function withSidecar(run) {
	const fromEnv =
		process.env.NOISHI_HOST_URL && process.env.NOISHI_HOST_TOKEN
			? { baseUrl: process.env.NOISHI_HOST_URL.trim(), token: process.env.NOISHI_HOST_TOKEN.trim() }
			: null;

	let child = null;
	let baseUrl = fromEnv?.baseUrl ?? null;
	let token = fromEnv?.token ?? null;

	if (!baseUrl || !token) {
		child = spawn("npm", ["run", "start", "--workspace", "@noishi/host-sidecar"], {
			cwd: repoRoot,
			stdio: ["ignore", "pipe", "inherit"],
			env: sidecarEnv(),
		});
		const rl = createInterface({ input: child.stdout });
		const ready = new Promise((resolve, reject) => {
			const timeout = setTimeout(() => reject(new Error("sidecar timeout")), 45_000);
			rl.on("line", (line) => {
				if (line.startsWith("NOISHI_HOST_URL=")) baseUrl = line.slice("NOISHI_HOST_URL=".length).trim();
				if (line.startsWith("NOISHI_HOST_TOKEN=")) token = line.slice("NOISHI_HOST_TOKEN=".length).trim();
				if (baseUrl && token) {
					clearTimeout(timeout);
					rl.close();
					resolve();
				}
			});
			child.on("exit", (code) => {
				if (!baseUrl || !token) reject(new Error(`sidecar exit ${code ?? "?"} before ready`));
			});
		});
		await ready;
	}

	const call = async (command) => {
		const res = await fetch(`${baseUrl}/v1/command`, {
			method: "POST",
			headers: {
				Authorization: `Bearer ${token}`,
				"Content-Type": "application/json",
			},
			body: JSON.stringify({ command }),
		});
		if (!res.ok) throw new Error(`/v1/command HTTP ${res.status}`);
		return res.json();
	};

	try {
		return await run({ baseUrl, token, call });
	} finally {
		if (!child) return;
		child.kill("SIGTERM");
		await new Promise((resolve) => {
			const timer = setTimeout(resolve, 4_000);
			child.once("exit", () => {
				clearTimeout(timer);
				resolve();
			});
		});
		if (child.exitCode == null) child.kill("SIGKILL");
	}
}