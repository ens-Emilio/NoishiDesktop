/**
 * PTY sessions keyed by string id (window id in Electron, client id in sidecar).
 */
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { spawn, type IPty } from "node-pty";

export type PtyListener = {
	onData: (data: string) => void;
	onExit: (exitCode: number) => void;
};

type Entry = { pty: IPty; cwd: string; history: string };

const terminals = new Map<string, Entry>();

function shell(): string {
	return process.env.SHELL || "/bin/bash";
}

function resolveCwd(cwd: string): string {
	const expanded = cwd === "~" || cwd === "" ? homedir() : cwd.startsWith("~/") ? `${homedir()}/${cwd.slice(2)}` : cwd;
	return existsSync(expanded) ? expanded : homedir();
}

export function createPtySession(
	sessionId: string,
	cwd: string,
	cols: number,
	rows: number,
	listener: PtyListener,
): { id: string; cwd: string; reused?: boolean; history?: string } {
	const resolved = resolveCwd(cwd);
	const existing = terminals.get(sessionId);
	if (existing && existing.cwd === resolved) {
		resizePtySession(sessionId, cols, rows);
		return { id: sessionId, cwd: resolved, reused: true, history: existing.history };
	}
	disposePtySession(sessionId);
	const pty = spawn(shell(), ["-l"], {
		name: "xterm-256color",
		cwd: resolved,
		cols: Math.max(2, cols),
		rows: Math.max(2, rows),
		env: { ...process.env, TERM: "xterm-256color" } as Record<string, string>,
	});
	const entry: Entry = { pty, cwd: resolved, history: "" };
	pty.onData((data) => {
		entry.history = (entry.history + data).slice(-32_000);
		listener.onData(data);
	});
	pty.onExit(({ exitCode }) => {
		listener.onExit(exitCode);
		terminals.delete(sessionId);
	});
	terminals.set(sessionId, entry);
	return { id: sessionId, cwd: resolved };
}

export function writePtySession(sessionId: string, data: string): void {
	terminals.get(sessionId)?.pty.write(data);
}

export function resizePtySession(sessionId: string, cols: number, rows: number): void {
	const entry = terminals.get(sessionId);
	if (!entry) return;
	try {
		entry.pty.resize(Math.max(2, cols), Math.max(2, rows));
	} catch {
		// PTY already gone
	}
}

export function disposePtySession(sessionId: string): void {
	const entry = terminals.get(sessionId);
	if (!entry) return;
	terminals.delete(sessionId);
	try {
		entry.pty.kill();
	} catch {
		// already dead
	}
}

export function disposeAllPtySessions(): void {
	for (const sessionId of [...terminals.keys()]) disposePtySession(sessionId);
}