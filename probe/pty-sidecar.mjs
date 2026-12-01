#!/usr/bin/env node
/**
 * PTY via HTTP do sidecar (create + write + close).
 */
import { withSidecar } from "./sidecar-session.mjs";

await withSidecar(async ({ baseUrl, token, call }) => {
	const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
	const sessionId = "probe-pty";

	const create = await fetch(`${baseUrl}/v1/pty/create`, {
		method: "POST",
		headers,
		body: JSON.stringify({ sessionId, cwd: process.env.HOME ?? "/tmp", cols: 80, rows: 24 }),
	});
	if (!create.ok) throw new Error(`pty create HTTP ${create.status}`);
	const created = await create.json();
	if (!created.ok) throw new Error(`pty create: ${JSON.stringify(created)}`);

	const write = await fetch(`${baseUrl}/v1/pty/write`, {
		method: "POST",
		headers,
		body: JSON.stringify({ sessionId, data: "echo NOISHI_PTY_PROBE\n" }),
	});
	if (!write.ok) throw new Error(`pty write HTTP ${write.status}`);

	const close = await fetch(`${baseUrl}/v1/pty/close`, {
		method: "POST",
		headers,
		body: JSON.stringify({ sessionId }),
	});
	if (!close.ok) throw new Error(`pty close HTTP ${close.status}`);

	// sanity: session command path still works
	const diag = await call({ type: "diagnostics" });
	if (!diag.ok) throw new Error("diagnostics after pty");

	console.log("pty-sidecar OK");
});