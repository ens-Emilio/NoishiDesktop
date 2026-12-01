import type { NoishiBridge } from "@noishi/rpc-bridge";
import { createTauriPlatformBridge, readSidecarConfigFromDom, type SidecarConfig } from "@noishi/platform-tauri";

declare global {
	interface Window {
		__TAURI_INTERNALS__?: unknown;
	}
}

function isTauri(): boolean {
	return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

async function invokeHostConfig(): Promise<SidecarConfig | null> {
	if (!isTauri()) return null;
	try {
		const { invoke } = await import("@tauri-apps/api/core");
		const cfg = await invoke<SidecarConfig | null>("host_config");
		return cfg ?? null;
	} catch {
		return null;
	}
}

export async function resolvePlatformBridge(): Promise<NoishiBridge | undefined> {
	const dom = readSidecarConfigFromDom();
	if (dom) return createTauriPlatformBridge(dom);
	const fromHost = await invokeHostConfig();
	if (fromHost) return createTauriPlatformBridge(fromHost);
	return undefined;
}