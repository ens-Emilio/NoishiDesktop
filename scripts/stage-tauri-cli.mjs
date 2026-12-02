#!/usr/bin/env node
/**
 * Empacota a NoishiCLI para resources/cli do Tauri.
 *
 * Ordem de descoberta da fonte da CLI:
 *  1. NOISHI_CLI_ROOT (env)
 *  2. vendor/noishi-cli (git submodule, se já tiver dist/bundle ou node_modules)
 *  3. ../NoishiCLI (checkout irmão local)
 *  4. vendor/noishi-cli (instala deps e compila automaticamente)
 */
import { cpSync, existsSync, mkdirSync, rmSync, statSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
const cliOut = join(root, "apps/desktop-tauri/src-tauri/resources/cli");

function hasBuiltBundle(dir) {
	return existsSync(join(dir, "packages/coding-agent/dist/bundle/cli.js"));
}

function hasUnbundledDist(dir) {
	return existsSync(join(dir, "packages/coding-agent/dist/cli.js"));
}

function pickCliSource() {
	if (process.env.NOISHI_CLI_ROOT && existsSync(process.env.NOISHI_CLI_ROOT)) {
		return process.env.NOISHI_CLI_ROOT;
	}
	const submodule = join(root, "vendor/noishi-cli");
	const sibling = join(root, "..", "NoishiCLI");
	if (hasBuiltBundle(submodule)) return submodule;
	if (hasBuiltBundle(sibling) || hasUnbundledDist(sibling)) return sibling;
	if (existsSync(join(submodule, "package.json"))) return submodule;
	if (existsSync(join(sibling, "package.json"))) return sibling;
	return null;
}

const cliRoot = pickCliSource();
if (!cliRoot) {
	console.error("stage-tauri-cli: NoishiCLI not found (set NOISHI_CLI_ROOT or init vendor/noishi-cli submodule)");
	process.exit(1);
}

const codingAgentDir = join(cliRoot, "packages/coding-agent");
const bundleDir = join(codingAgentDir, "dist/bundle");
const unbundledCli = join(codingAgentDir, "dist/cli.js");
const bundleCli = join(bundleDir, "cli.js");

const needsBuild =
	process.env.NOISHI_CLI_REBUILD === "1" ||
	!existsSync(bundleCli) ||
	(existsSync(unbundledCli) && statSync(unbundledCli).mtimeMs > statSync(bundleCli).mtimeMs);

if (needsBuild) {
	if (!existsSync(join(cliRoot, "node_modules"))) {
		console.log(`stage-tauri-cli: installing dependencies in ${cliRoot}...`);
		execFileSync("npm", ["ci", "--ignore-scripts"], { cwd: cliRoot, stdio: "inherit" });
	}
	if (!existsSync(unbundledCli) || process.env.NOISHI_CLI_REBUILD === "1") {
		console.log(`stage-tauri-cli: building NoishiCLI in ${cliRoot}...`);
		execFileSync("npm", ["run", "build"], { cwd: cliRoot, stdio: "inherit" });
	} else {
		console.log(`stage-tauri-cli: refreshing coding-agent bundle in ${cliRoot}...`);
		execFileSync(process.execPath, [join(cliRoot, "scripts/build-coding-agent-bundle.mjs")], {
			cwd: codingAgentDir,
			stdio: "inherit",
		});
	}
}

if (!existsSync(bundleCli)) {
	console.error(`stage-tauri-cli: expected bundle at ${bundleCli}`);
	process.exit(1);
}

rmSync(cliOut, { recursive: true, force: true });
mkdirSync(cliOut, { recursive: true });
cpSync(bundleDir, cliOut, { recursive: true });

// Copy optional runtime assets if present
const optionalAssets = [
	[join(codingAgentDir, "dist/modes/interactive/theme"), join(cliOut, "theme")],
	[join(cliRoot, "node_modules/@silvia-odwyer/photon-node/photon_rs_bg.wasm"), join(cliOut, "photon_rs_bg.wasm")],
];
for (const [src, dst] of optionalAssets) {
	if (existsSync(src)) {
		cpSync(src, dst, { recursive: true });
	}
}

console.log(`stage-tauri-cli: bundled CLI staged from ${cliRoot} -> ${cliOut}`);
