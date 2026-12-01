#!/usr/bin/env node
import { withSidecar } from "./sidecar-session.mjs";

const skip = process.env.PROBE_SANDBOX !== "1";
if (skip) {
	console.log("toolchain-e2e-sidecar SKIP (defina PROBE_SANDBOX=1)");
	process.exit(0);
}

async function sandboxBootWithRetry(call, attempts = 3) {
	let last = null;
	for (let i = 0; i < attempts; i++) {
		const boot = await call({ type: "sandboxBoot" });
		if (boot.ok) return boot;
		last = boot;
		const err = JSON.stringify(boot);
		if (!err.includes("virtiofsd") || i === attempts - 1) break;
		await new Promise((r) => setTimeout(r, 2_000));
		await call({ type: "sandboxShutdown" }).catch(() => undefined);
		await new Promise((r) => setTimeout(r, 1_000));
	}
	throw new Error(`sandboxBoot: ${JSON.stringify(last)}`);
}

await withSidecar(async ({ call }) => {
	await sandboxBootWithRetry(call);

	const provision = await call({ type: "sandboxProvision", toolchain: ["jq"] });
	if (!provision.ok) throw new Error(`sandboxProvision: ${JSON.stringify(provision).slice(0, 200)}`);

	await call({ type: "sandboxTask", command: "jq --version", cwd: "/workspace" });
	await new Promise((r) => setTimeout(r, 12_000));

	const after = await call({ type: "sandboxStatus" });
	const tasks = after.data?.tasks ?? [];
	const last = tasks[tasks.length - 1];
	const out = String(last?.output ?? "");
	if (!out.includes("jq")) throw new Error(`jq output missing: ${out.slice(0, 200)}`);

	await call({ type: "sandboxShutdown" });
	console.log("toolchain-e2e-sidecar OK");
});