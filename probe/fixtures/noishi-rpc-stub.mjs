#!/usr/bin/env node
/**
 * CLI mínimo (--mode rpc) para probes CI: new_session, get_state, prompt + eventos agente.
 */
import { createInterface } from "node:readline";
import { appendFileSync, existsSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";

if (process.argv.includes("--version")) {
	console.log("noishi-rpc-stub 0.0.0-probe");
	process.exit(0);
}
const modeIdx = process.argv.indexOf("--mode");
if (modeIdx === -1 || process.argv[modeIdx + 1] !== "rpc") {
	console.error("usage: node noishi-rpc-stub.mjs --mode rpc");
	process.exit(2);
}

let sessionId = randomUUID();
let sessionFile = "";
let cwd = process.cwd();

function slugForCwd(dir) {
	return `--${dir.replace(/^\//, "").replace(/\//g, "-")}--`;
}

function touchSessionFile(dir, id) {
	const base = join(homedir(), ".noishi", "agent", "sessions", slugForCwd(dir));
	mkdirSync(base, { recursive: true });
	sessionFile = join(base, `probe_${id}.jsonl`);
	if (!existsSync(sessionFile)) {
		appendFileSync(sessionFile, `${JSON.stringify({ type: "session", name: "probe-stub" })}\n`);
	}
}

function writeResponse(id, command, data) {
	process.stdout.write(
		`${JSON.stringify({ type: "response", id, command, success: true, data })}\n`,
	);
}

function writeEvent(event) {
	process.stdout.write(`${JSON.stringify(event)}\n`);
}

function handleLine(line) {
	let msg;
	try {
		msg = JSON.parse(line);
	} catch {
		return;
	}
	const id = typeof msg.id === "string" ? msg.id : `stub_${randomUUID()}`;
	const type = msg.type;
	switch (type) {
		case "new_session":
			sessionId = randomUUID();
			touchSessionFile(cwd, sessionId);
			writeResponse(id, "new_session", { sessionId, sessionPath: sessionFile });
			return;
		case "get_state":
			writeResponse(id, "get_state", {
				sessionId,
				isStreaming: false,
				model: { id: "stub-model", provider: "ghostcli" },
			});
			return;
		case "switch_session":
			if (typeof msg.sessionPath === "string") sessionFile = msg.sessionPath;
			writeResponse(id, "switch_session", { sessionId, switched: true });
			return;
		case "prompt": {
			writeEvent({ type: "agent_start" });
			writeEvent({
				type: "message_update",
				usage: {
					input: 1,
					output: 1,
					cacheRead: 0,
					cacheWrite: 0,
					totalTokens: 2,
					cost: { total: 0, input: 0, output: 0 },
				},
				assistantMessageEvent: { type: "text_delta", contentIndex: 0, delta: "PONG" },
			});
			writeEvent({ type: "agent_end", aborted: false });
			writeResponse(id, "prompt", { disposition: "completed" });
			return;
		}
		default:
			writeResponse(id, String(type), {});
	}
}

const rl = createInterface({ input: process.stdin });
rl.on("line", handleLine);
process.stdin.on("close", () => process.exit(0));