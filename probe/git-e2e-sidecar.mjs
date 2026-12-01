#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { withSidecar } from "./sidecar-session.mjs";

await withSidecar(async ({ call }) => {
	const repo = mkdtempSync(join(tmpdir(), "noishi-git-sidecar-"));
	execFileSync("git", ["init", "-q", "-b", "main"], { cwd: repo });
	execFileSync("git", ["config", "user.email", "t@t"], { cwd: repo });
	execFileSync("git", ["config", "user.name", "T"], { cwd: repo });
	writeFileSync(join(repo, "a.txt"), "um\n");
	execFileSync("git", ["add", "."], { cwd: repo });
	execFileSync("git", ["commit", "-qm", "init"], { cwd: repo });
	writeFileSync(join(repo, "a.txt"), "um\ndois\n");
	writeFileSync(join(repo, "b.txt"), "novo\n");

	const status = await call({ type: "gitStatus", cwd: repo });
	if (!status.ok || !status.data?.isRepo) throw new Error(`gitStatus: ${JSON.stringify(status).slice(0, 200)}`);

	const diff = await call({ type: "gitDiff", cwd: repo, path: "a.txt", staged: false });
	if (!String(diff.data).includes("+dois")) throw new Error("gitDiff missing +dois");

	await call({ type: "gitStage", cwd: repo, paths: ["a.txt"] });
	const staged = await call({ type: "gitStatus", cwd: repo });
	const row = staged.data.files.find((f) => f.path === "a.txt");
	if (!row?.staged) throw new Error("gitStage did not stage a.txt");

	await call({ type: "snapshotFile", sessionId: "git-demo", entryId: "g1", path: join(repo, "a.txt") });
	const commit = await call({ type: "gitCommitSession", cwd: repo, message: "sessão", sessionId: "git-demo" });
	if (!commit.ok) throw new Error(`gitCommitSession: ${JSON.stringify(commit)}`);

	const worktree = await call({ type: "gitWorktreeForSession", cwd: repo, sessionId: "git-demo" });
	if (!worktree.ok) throw new Error(`gitWorktreeForSession: ${JSON.stringify(worktree)}`);

	const trees = await call({ type: "gitWorktrees", cwd: repo });
	if (!Array.isArray(trees.data) || trees.data.length < 1) throw new Error("gitWorktrees empty");

	const blame = await call({ type: "gitBlame", cwd: repo, path: "a.txt" });
	if (!blame.data?.length) throw new Error("gitBlame empty");

	const discard = await call({ type: "gitDiscard", cwd: repo, path: "b.txt" });
	if (!discard.ok) throw new Error(`gitDiscard: ${JSON.stringify(discard)}`);

	console.log("git-e2e-sidecar OK", repo);
});