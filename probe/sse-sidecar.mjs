#!/usr/bin/env node
/**
 * Baseline: SSE /v1/events no sidecar (evento ready).
 */
import { withSidecar } from "./sidecar-session.mjs";

await withSidecar(async ({ baseUrl, token }) => {
	const url = `${baseUrl}/v1/events?token=${encodeURIComponent(token)}`;
	const res = await fetch(url, { headers: { Accept: "text/event-stream" } });
	if (!res.ok) throw new Error(`SSE HTTP ${res.status}`);
	const reader = res.body.getReader();
	const decoder = new TextDecoder();
	let buf = "";
	let gotReady = false;
	const deadline = Date.now() + 15_000;
	while (Date.now() < deadline) {
		const { value, done } = await reader.read();
		if (done) break;
		buf += decoder.decode(value, { stream: true });
		if (buf.includes("event: ready") || buf.includes("event:ready")) {
			gotReady = true;
			break;
		}
	}
	reader.cancel().catch(() => undefined);
	if (!gotReady) throw new Error("SSE ready event missing");
	console.log("sse-sidecar OK");
});