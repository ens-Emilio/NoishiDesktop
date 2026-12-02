#!/usr/bin/env node
/**
 * Syncs the embedded NoishiCLI submodule (vendor/noishi-cli) with upstream
 * and re-stages the bundled CLI for Tauri.
 */
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
const submoduleDir = join(root, "vendor/noishi-cli");

if (existsSync(join(root, ".gitmodules")) && existsSync(submoduleDir)) {
	console.log("sync-cli: updating vendor/noishi-cli from remote...");
	execFileSync("git", ["submodule", "update", "--init", "--remote", "--merge", "vendor/noishi-cli"], {
		cwd: root,
		stdio: "inherit",
	});
} else {
	console.log("sync-cli: vendor/noishi-cli submodule not initialized, skipping git update");
}

console.log("sync-cli: staging bundled CLI...");
execFileSync(process.execPath, [join(root, "scripts/stage-tauri-cli.mjs")], {
	cwd: root,
	stdio: "inherit",
});
