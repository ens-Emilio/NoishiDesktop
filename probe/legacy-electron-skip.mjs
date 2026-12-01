#!/usr/bin/env node
/**
 * Probes CDP legados (window.noishi + Electron). Após remoção do shell, saem 0 com SKIP.
 */
import { existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

export function exitIfLegacyElectronRemoved() {
	if (process.env.PROBE_LEGACY_ELECTRON === "1") return;
	if (existsSync(join(repoRoot, "apps/electron-legacy"))) return;
	const name = process.argv[1]?.replace(/.*\//, "") ?? "probe";
	console.log(`${name} SKIP (sem Electron no monorepo; use probe:*-sidecar ou probe:tauri-app)`);
	process.exit(0);
}