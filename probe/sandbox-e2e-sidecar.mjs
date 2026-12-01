#!/usr/bin/env node
/**
 * Sandbox via HTTP sidecar (sem WebView). Requer Docker/Podman quando PROBE_SANDBOX=1.
 */
import { withSidecar } from "./sidecar-session.mjs";

const skip = process.env.PROBE_SANDBOX !== "1";
if (skip) {
	console.log("sandbox-e2e-sidecar SKIP (defina PROBE_SANDBOX=1)");
	process.exit(0);
}

await withSidecar(async ({ call }) => {
	const status = await call({ type: "sandboxStatus" });
	if (!status.ok) throw new Error(`sandboxStatus: ${JSON.stringify(status).slice(0, 200)}`);

	const boot = await call({ type: "sandboxBoot" });
	if (!boot.ok) throw new Error(`sandboxBoot: ${JSON.stringify(boot)}`);

	const task = await call({ type: "sandboxTask", command: "echo SANDBOX_SIDECAR_OK", cwd: "/workspace" });
	if (!task.ok) throw new Error(`sandboxTask: ${JSON.stringify(task)}`);

	await new Promise((r) => setTimeout(r, 8_000));
	const after = await call({ type: "sandboxStatus" });
	const tasks = after.data?.tasks;
	const out = tasks?.[0]?.output ?? "";
	if (!String(out).includes("SANDBOX_SIDECAR_OK")) {
		throw new Error(`task output missing marker: ${JSON.stringify(out).slice(0, 200)}`);
	}

	const shutdown = await call({ type: "sandboxShutdown" });
	if (!shutdown.ok) throw new Error(`sandboxShutdown: ${JSON.stringify(shutdown)}`);

	console.log("sandbox-e2e-sidecar OK");
});