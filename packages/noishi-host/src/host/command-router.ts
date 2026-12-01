/**
 * Central SessionCommand router shared by Electron IPC and host-sidecar HTTP.
 */
import type { SessionCommand, SessionCommandResult } from "@noishi/rpc-bridge";
import type { SessionHost } from "../services/session-host.js";
import type { CoworkService } from "../services/cowork-service.js";
import { installPackage, listInstalled, removePackage, setServerEnabled } from "../services/mcp-registry.js";
export type CommandRouterDeps = {
	sessionHost: SessionHost | null;
	cowork: CoworkService;
	desktopCommand: (command: SessionCommand) => Promise<SessionCommandResult> | null;
	/** Buddy windows route by webContents id before falling through. */
	routeBuddy?: (senderId: number, command: SessionCommand) => Promise<SessionCommandResult | null>;
};

export async function routeSessionCommand(
	command: SessionCommand,
	deps: CommandRouterDeps,
	senderId?: number,
): Promise<SessionCommandResult> {
	if (senderId !== undefined && deps.routeBuddy) {
		const buddyResult = await deps.routeBuddy(senderId, command);
		if (buddyResult) return buddyResult;
	}
	const desktopResult = await deps.desktopCommand(command);
	if (desktopResult) return desktopResult;

	const { cowork, sessionHost } = deps;

	if (command.type === "sandboxBoot") {
		try {
			await cowork.boot();
			return { ok: true, data: cowork.status() };
		} catch (error) {
			return { ok: false, error: error instanceof Error ? error.message : String(error) };
		}
	}
	if (command.type === "sandboxExec") {
		try {
			const output = await cowork.exec(command.command, { cwd: command.cwd });
			return { ok: true, data: { output } };
		} catch (error) {
			return { ok: false, error: error instanceof Error ? error.message : String(error) };
		}
	}
	if (command.type === "sandboxStatus") return { ok: true, data: cowork.status() };
	if (command.type === "sandboxTask") {
		try {
			const task = cowork.runTask(command.command, { cwd: command.cwd, name: command.name });
			return { ok: true, data: task };
		} catch (error) {
			return { ok: false, error: error instanceof Error ? error.message : String(error) };
		}
	}
	if (command.type === "sandboxArtifact") {
		const body = cowork.readArtifact(command.artifactId);
		return body === null ? { ok: false, error: "artifact not found" } : { ok: true, data: { body } };
	}
	if (command.type === "sandboxAllowlist") {
		cowork.setAllowlist(command.domains);
		return { ok: true, data: cowork.status() };
	}
	if (command.type === "sandboxShutdown") {
		await cowork.shutdown();
		return { ok: true, data: cowork.status() };
	}
	if (command.type === "installPackage") {
		try {
			return { ok: true, data: await installPackage(command.path) };
		} catch (error) {
			return { ok: false, error: error instanceof Error ? error.message : String(error) };
		}
	}
	if (command.type === "listInstalled") return { ok: true, data: await listInstalled() };
	if (command.type === "setServerEnabled") {
		try {
			return { ok: true, data: await setServerEnabled(command.name, command.enabled) };
		} catch (error) {
			return { ok: false, error: error instanceof Error ? error.message : String(error) };
		}
	}
	if (command.type === "removePackage") {
		try {
			return { ok: true, data: await removePackage(command.kind, command.name) };
		} catch (error) {
			return { ok: false, error: error instanceof Error ? error.message : String(error) };
		}
	}

	const host = sessionHost;
	if (!host) return { ok: false, error: "session host not ready" };
	return host.runCommand(command);
}