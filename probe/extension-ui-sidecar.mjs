#!/usr/bin/env node
/**
 * SSE extension-ui + resposta HTTP (caminho Tauri).
 */
import { withSidecar } from "./sidecar-session.mjs";

await withSidecar(async ({ baseUrl, token }) => {
	const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
	const eventsUrl = `${baseUrl}/v1/events?token=${encodeURIComponent(token)}`;
	const controller = new AbortController();
	let gotUi = false;

	const sseTask = (async () => {
		const res = await fetch(eventsUrl, { headers: { Accept: "text/event-stream" }, signal: controller.signal });
		if (!res.ok) throw new Error(`SSE HTTP ${res.status}`);
		const reader = res.body.getReader();
		const decoder = new TextDecoder();
		let buf = "";
		const deadline = Date.now() + 20_000;
		while (Date.now() < deadline && !gotUi) {
			const { value, done } = await reader.read();
			if (done) break;
			buf += decoder.decode(value, { stream: true });
			const idx = buf.indexOf("event: extension-ui");
			if (idx === -1 && !buf.includes("event:extension-ui")) continue;
			const dataIdx = buf.indexOf("data:", idx);
			if (dataIdx === -1) continue;
			const payload = JSON.parse(buf.slice(dataIdx + 5, buf.indexOf("\n", dataIdx + 5)).trim());
			if (payload?.id === "probe-extension-ui") {
				gotUi = true;
				const answer = await fetch(`${baseUrl}/v1/extension-ui-response`, {
					method: "POST",
					headers,
					body: JSON.stringify({ id: payload.id, choice: "approve" }),
				});
				if (!answer.ok) throw new Error(`extension-ui-response HTTP ${answer.status}`);
			}
		}
		reader.cancel().catch(() => undefined);
	})();

	await new Promise((r) => setTimeout(r, 400));
	const trigger = await fetch(`${baseUrl}/v1/debug/extension-ui`, { method: "POST", headers });
	if (!trigger.ok) throw new Error(`debug extension-ui HTTP ${trigger.status}`);
	const body = await trigger.json();
	if (!body.ok) throw new Error(`debug: ${JSON.stringify(body)}`);

	await sseTask;
	controller.abort();
	if (!gotUi) throw new Error("extension-ui SSE frame missing");
	console.log("extension-ui-sidecar OK");
});