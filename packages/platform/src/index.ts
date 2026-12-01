/**
 * Renderer-facing platform API. Shells inject a NoishiBridge implementation.
 */
export type { NoishiBridge, SessionCommand, SessionCommandResult } from "@noishi/rpc-bridge";

import type { NoishiBridge } from "@noishi/rpc-bridge";

let activeBridge: NoishiBridge | null = null;

export function setPlatformBridge(bridge: NoishiBridge): void {
	activeBridge = bridge;
}

export function getPlatformBridge(): NoishiBridge {
	if (!activeBridge) {
		const globalBridge = (globalThis as { noishi?: NoishiBridge }).noishi;
		if (globalBridge) return globalBridge;
		throw new Error("Platform bridge not initialized. Call setPlatformBridge or expose window.noishi.");
	}
	return activeBridge;
}

/** Prefer Electron preload / Tauri adapter when present. */
export function resolveDefaultBridge(): NoishiBridge {
	const globalBridge = (globalThis as { noishi?: NoishiBridge }).noishi;
	if (!globalBridge) throw new Error("No default platform bridge (window.noishi missing).");
	return globalBridge;
}