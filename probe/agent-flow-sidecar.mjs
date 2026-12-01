#!/usr/bin/env node
/**
 * Projeto + criar/retomar sessão via sidecar (caminho Tauri).
 */
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { withSidecar } from "./sidecar-session.mjs";

async function waitSessionAgentEvent(baseUrl, token, ms = 20_000) {
	const url = `${baseUrl}/v1/events?token=${encodeURIComponent(token)}`;
	const res = await fetch(url, { headers: { Accept: "text/event-stream" } });
	if (!res.ok) throw new Error(`SSE HTTP ${res.status}`);
	const reader = res.body.getReader();
	const decoder = new TextDecoder();
	let buf = "";
	const deadline = Date.now() + ms;
	while (Date.now() < deadline) {
		const { value, done } = await reader.read();
		if (done) break;
		buf += decoder.decode(value, { stream: true });
		const sessionIdx = buf.search(/event:\s*session\b/);
		if (sessionIdx === -1) continue;
		const dataIdx = buf.indexOf("data:", sessionIdx);
		if (dataIdx === -1) continue;
		const lineEnd = buf.indexOf("\n", dataIdx);
		const payload = JSON.parse(buf.slice(dataIdx + 5, lineEnd < 0 ? undefined : lineEnd).trim());
		if (payload?.type === "agent_start") {
			reader.cancel().catch(() => undefined);
			return;
		}
	}
	reader.cancel().catch(() => undefined);
	throw new Error("agent_start SSE missing");
}

await withSidecar(async ({ call, baseUrl, token }) => {
	const cwd = mkdtempSync(join(tmpdir(), "noishi-agent-flow-"));
	const start = await call({ type: "startIn", cwd });
	if (!start.ok) {
		const err = JSON.stringify(start);
		if (process.env.PROBE_ALLOW_AGENT_PARTIAL === "1" && (err.includes("NOISHI_CLI") || err.includes("noishi JS"))) {
			const list = await call({ type: "listSessions" });
			if (!list.ok) throw new Error(`listSessions without CLI: ${JSON.stringify(list).slice(0, 200)}`);
			console.log("agent-flow-sidecar PARTIAL (sem CLI): listSessions OK");
			return;
		}
		throw new Error(`startIn: ${err.slice(0, 300)}`);
	}

	const created = await call({ type: "newSession" });
	if (!created.ok) throw new Error(`newSession: ${JSON.stringify(created).slice(0, 300)}`);

	const list = await call({ type: "listSessions" });
	if (!list.ok || !Array.isArray(list.data) || list.data.length < 1) {
		throw new Error(`listSessions: ${JSON.stringify(list).slice(0, 300)}`);
	}

	const state = await call({ type: "getState" });
	if (!state.ok) throw new Error(`getState: ${JSON.stringify(state).slice(0, 300)}`);

	const first = list.data[0];
	const sessionPath = first?.sessionFile ?? first?.path ?? first?.sessionPath;
	if (typeof sessionPath === "string" && sessionPath.length > 0) {
		const resumed = await call({ type: "switchSession", sessionPath });
		if (!resumed.ok) throw new Error(`switchSession: ${JSON.stringify(resumed).slice(0, 300)}`);
	}

	const streamReady = waitSessionAgentEvent(baseUrl, token);
	const prompted = await call({ type: "prompt", message: "probe agent stream" });
	if (!prompted.ok) throw new Error(`prompt: ${JSON.stringify(prompted).slice(0, 300)}`);
	await streamReady;

	console.log("agent-flow-sidecar OK", cwd);
});