#!/usr/bin/env node
import { withSidecar } from "./sidecar-session.mjs";

const skip = process.env.PROBE_SANDBOX !== "1";
if (skip) {
	console.log("sandbox-tty-sidecar SKIP (defina PROBE_SANDBOX=1)");
	process.exit(0);
}

await withSidecar(async ({ baseUrl, token, call }) => {
	const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
	const boot = await call({ type: "sandboxBoot" });
	if (!boot.ok) throw new Error(`sandboxBoot: ${JSON.stringify(boot)}`);

	const eventsUrl = `${baseUrl}/v1/events?token=${encodeURIComponent(token)}`;
	const controller = new AbortController();
	let ttyBuf = "";

	const sseTask = (async () => {
		const res = await fetch(eventsUrl, { headers: { Accept: "text/event-stream" }, signal: controller.signal });
		if (!res.ok) throw new Error(`SSE HTTP ${res.status}`);
		const reader = res.body.getReader();
		const decoder = new TextDecoder();
		let raw = "";
		const deadline = Date.now() + 30_000;
		while (Date.now() < deadline) {
			const { value, done } = await reader.read();
			if (done) break;
			raw += decoder.decode(value, { stream: true });
			while (raw.includes("\n\n")) {
				const block = raw.slice(0, raw.indexOf("\n\n"));
				raw = raw.slice(raw.indexOf("\n\n") + 2);
				if (!block.includes("sandbox-tty-data")) continue;
				const dataLine = block.split("\n").find((l) => l.startsWith("data:"));
				if (!dataLine) continue;
				try {
					const payload = JSON.parse(dataLine.slice(5).trim());
					ttyBuf += String(payload.data ?? "");
				} catch {
					// ignore
				}
			}
			if (ttyBuf.includes("TTY_SIDECAR_OK")) break;
		}
		reader.cancel().catch(() => undefined);
	})();

	await new Promise((r) => setTimeout(r, 500));
	const open = await fetch(`${baseUrl}/v1/sandbox-tty/open`, {
		method: "POST",
		headers,
		body: JSON.stringify({ cols: 80, rows: 24 }),
	});
	if (!open.ok) throw new Error(`sandbox-tty open HTTP ${open.status}`);

	await fetch(`${baseUrl}/v1/sandbox-tty/write`, {
		method: "POST",
		headers,
		body: JSON.stringify({ data: "echo TTY_SIDECAR_OK\n" }),
	});

	await new Promise((r) => setTimeout(r, 4_000));
	await fetch(`${baseUrl}/v1/sandbox-tty/close`, { method: "POST", headers, body: "{}" });
	controller.abort();
	await sseTask.catch(() => undefined);

	await call({ type: "sandboxShutdown" });

	if (!ttyBuf.includes("TTY_SIDECAR_OK")) {
		throw new Error(`sandbox tty missing marker: ${JSON.stringify(ttyBuf.slice(-200))}`);
	}
	console.log("sandbox-tty-sidecar OK");
});