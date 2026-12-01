/**
 * Terminal service: one PTY per window, bound to the session's cwd.
 */
import type { WebContents } from "electron";
import { CHANNELS } from "@noishi/rpc-bridge";
import { createPtySession, disposeAllPtySessions, disposePtySession, resizePtySession, writePtySession } from "./terminal-core.js";

function wireSession(sender: WebContents, sessionId: string) {
	return {
		onData: (data: string) => {
			if (!sender.isDestroyed()) sender.send(CHANNELS.ptyData, { data });
		},
		onExit: (exitCode: number) => {
			if (!sender.isDestroyed()) sender.send(CHANNELS.ptyExit, { exitCode });
		},
	};
}

export function createTerminal(sender: WebContents, cwd: string, cols: number, rows: number): { id: number; cwd: string; reused?: boolean; history?: string } {
	const windowId = sender.id;
	const sessionId = String(windowId);
	const result = createPtySession(sessionId, cwd, cols, rows, wireSession(sender, sessionId));
	return { id: windowId, cwd: result.cwd, reused: result.reused, history: result.history };
}

export function writeTerminal(windowId: number, data: string): void {
	writePtySession(String(windowId), data);
}

export function resizeTerminal(windowId: number, cols: number, rows: number): void {
	resizePtySession(String(windowId), cols, rows);
}

export function disposeTerminal(windowId: number): void {
	disposePtySession(String(windowId));
}

export function disposeAll(): void {
	disposeAllPtySessions();
}