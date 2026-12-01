#!/usr/bin/env node
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { withSidecar } from "./sidecar-session.mjs";

await withSidecar(async ({ call }) => {
	const sessionId = `review-${randomBytes(4).toString("hex")}`;
	const path = join(mkdtempSync(join(tmpdir(), "noishi-review-")), "demo.txt");
	writeFileSync(path, "linha um\nlinha dois\nlinha três\n");

	const snap = await call({ type: "snapshotFile", sessionId, entryId: "e1", path });
	if (!snap.ok) throw new Error(`snapshotFile: ${JSON.stringify(snap)}`);

	writeFileSync(path, "linha um\nlinha DOIS alterada\nlinha três\nlinha quatro\n");
	const diff = await call({ type: "sessionDiff", sessionId });
	if (!diff.ok || !diff.data?.[0]) throw new Error(`sessionDiff: ${JSON.stringify(diff).slice(0, 300)}`);
	const file = diff.data[0];
	if (!file.patch || file.add + file.del < 1) throw new Error("sessionDiff patch invalid");

	const revert = await call({ type: "revertFile", sessionId, entryId: "e1", path });
	if (!revert.ok) throw new Error(`revertFile: ${JSON.stringify(revert)}`);
	if (!readFileSync(path, "utf8").includes("linha dois")) throw new Error("revert content wrong");

	const applied = await call({ type: "applyDiff", cwd: "/tmp", path, patch: file.patch });
	if (!applied.ok) throw new Error(`applyDiff: ${JSON.stringify(applied)}`);

	await call({ type: "setApprovalRules", rules: [{ tool: "bash", pattern: "git status*", decision: "allow" }] });
	const readRules = await call({ type: "getApprovalRules" });
	if (!readRules.ok || !readRules.data?.length) throw new Error("getApprovalRules");
	await call({ type: "setApprovalRules", rules: [] });

	const sessionsRoot = join(homedir(), ".noishi/agent/sessions");
	let sessionPath = null;
	try {
		const glob = readdirSync(sessionsRoot, { recursive: true })
			.filter((entry) => String(entry).endsWith(".jsonl"))
			.map((entry) => join(sessionsRoot, entry));
		sessionPath = glob[0] ?? null;
	} catch {
		sessionPath = null;
	}

	if (sessionPath) {
		const cost = await call({ type: "sessionCost", sessionPath });
		if (!cost.ok) throw new Error(`sessionCost: ${JSON.stringify(cost)}`);
		const ctx = await call({ type: "contextBreakdown", sessionPath, contextWindow: 200000 });
		if (!ctx.ok || !ctx.data?.slices?.length) throw new Error("contextBreakdown");
		const md = await call({ type: "exportMarkdown", sessionPath });
		if (!md.ok) throw new Error("exportMarkdown");
	}

	console.log("review-e2e-sidecar OK", sessionPath ?? "(no session file)");
});