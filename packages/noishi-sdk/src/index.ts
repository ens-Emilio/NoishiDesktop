/**
 * Resolve the noishi CLI binary for session spawning.
 *
 * Resolution order (mode = "auto"):
 *  1. NOISHI_DESKTOP_CLI env override
 *  2. Bundled CLI (NOISHI_BUNDLED_CLI or Tauri resources/cli/cli.js)
 *  3. Local checkout (NOISHI_CLI_ROOT, vendor/noishi-cli, or ../NoishiCLI)
 *  4. ~/.noishi/bin/noishi (installer layout)
 *  5. PATH (noishi)
 */

import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";

export type CliEngineMode = "auto" | "bundled" | "checkout" | "system" | "custom";

export type CliSource = "env" | "bundled" | "custom" | "checkout" | "install-dir" | "path" | "none";

export type CliResolution = {
	command: string;
	args: string[];
	version: string | null;
	/** How the CLI was found, for the About window and Settings. */
	source: CliSource;
};

export type CliResolveOptions = {
	mode?: CliEngineMode;
	customPath?: string | null;
};

export type CliCandidate = {
	mode: Exclude<CliEngineMode, "auto">;
	label: string;
	command: string;
	args: string[];
	displayPath: string;
	source: CliSource;
	available: boolean;
	version: string | null;
};

function nodeCommand(): string {
	return process.env.ELECTRON_RUN_AS_NODE ? process.execPath : "node";
}

function makeResolution(targetPath: string, source: CliSource): CliResolution {
	const isJs = targetPath.endsWith(".js") || targetPath.endsWith(".mjs") || targetPath.endsWith(".cjs");
	return {
		command: isJs ? nodeCommand() : targetPath,
		args: isJs ? [targetPath] : [],
		version: null,
		source,
	};
}

export function formatCliDisplay(resolution: Pick<CliResolution, "command" | "args" | "source">): string {
	if (resolution.source === "none") return "";
	return `${resolution.command} ${resolution.args.join(" ")}`.trim();
}

function fromBundled(): CliResolution | null {
	const envBundled = process.env.NOISHI_BUNDLED_CLI;
	if (envBundled && existsSync(envBundled)) {
		return makeResolution(envBundled, "bundled");
	}
	const base = import.meta.dirname ?? process.cwd();
	const candidates = [
		join(base, "../../apps/desktop-tauri/src-tauri/resources/cli/cli-runtime.js"),
		join(base, "../../../apps/desktop-tauri/src-tauri/resources/cli/cli-runtime.js"),
		join(process.cwd(), "apps/desktop-tauri/src-tauri/resources/cli/cli-runtime.js"),
		join(base, "../cli/cli-runtime.js"),
		join(base, "../../apps/desktop-tauri/src-tauri/resources/cli/cli.js"),
		join(base, "../../../apps/desktop-tauri/src-tauri/resources/cli/cli.js"),
		join(process.cwd(), "apps/desktop-tauri/src-tauri/resources/cli/cli.js"),
		join(base, "../cli/cli.js"),
	];
	for (const entry of candidates) {
		if (existsSync(entry)) return makeResolution(entry, "bundled");
	}
	return null;
}

function fromCheckout(): CliResolution | null {
	const envRoot = process.env.NOISHI_CLI_ROOT;
	const base = import.meta.dirname ?? process.cwd();
	const roots = [
		...(envRoot ? [envRoot] : []),
		join(process.cwd(), "vendor/noishi-cli"),
		join(base, "../../vendor/noishi-cli"),
		join(base, "../../../vendor/noishi-cli"),
		join(process.cwd(), "..", "NoishiCLI"),
		join(base, "..", "NoishiCLI"),
		join(base, "../../..", "NoishiCLI"),
	];
	for (const root of roots) {
		for (const rel of ["packages/coding-agent/dist/cli.js", "packages/coding-agent/dist/bundle/cli.js"]) {
			const entry = join(root, rel);
			if (existsSync(entry)) return makeResolution(entry, "checkout");
		}
	}
	return null;
}

function fromInstallDir(): CliResolution | null {
	for (const dir of [join(homedir(), ".noishi", "bin")]) {
		for (const name of ["noishi", "noushi"]) {
			const bin = join(dir, name);
			if (existsSync(bin)) return { command: bin, args: [], version: null, source: "install-dir" };
		}
	}
	return null;
}

function fromPath(): CliResolution {
	return { command: "noishi", args: [], version: null, source: "path" };
}

function fromCustom(customPath?: string | null): CliResolution | null {
	const trimmed = customPath?.trim();
	if (!trimmed || !existsSync(trimmed)) return null;
	return makeResolution(trimmed, "custom");
}

export function resolveCli(options?: CliResolveOptions): CliResolution {
	const envOverride = process.env.NOISHI_DESKTOP_CLI;
	if (envOverride && existsSync(envOverride)) {
		return makeResolution(envOverride, "env");
	}

	const mode = options?.mode ?? "auto";
	if (mode === "custom") {
		return fromCustom(options?.customPath) ?? fromBundled() ?? fromCheckout() ?? fromInstallDir() ?? fromPath();
	}
	if (mode === "bundled") {
		return fromBundled() ?? fromCheckout() ?? fromInstallDir() ?? fromPath();
	}
	if (mode === "checkout") {
		return fromCheckout() ?? fromBundled() ?? fromInstallDir() ?? fromPath();
	}
	if (mode === "system") {
		return fromInstallDir() ?? fromPath();
	}

	return fromBundled() ?? fromCheckout() ?? fromInstallDir() ?? fromPath();
}

export function readVersion(resolution: CliResolution): Promise<string | null> {
	if (resolution.source === "none") return Promise.resolve(null);
	let versionResolve: (value: string | null) => void = () => {};
	const promise = new Promise<string | null>((resolve) => {
		versionResolve = resolve;
	});
	execFile(
		resolution.command,
		[...resolution.args, "--version"],
		{ timeout: 10_000 },
		(error, stdout) => versionResolve(error ? null : stdout.trim() || null),
	);
	return promise;
}

export async function resolveCliWithVersion(options?: CliResolveOptions): Promise<CliResolution> {
	const resolution = resolveCli(options);
	resolution.version = await readVersion(resolution);
	return resolution;
}

export async function discoverCliCandidates(customPath?: string | null): Promise<CliCandidate[]> {
	const raw: Array<{ mode: Exclude<CliEngineMode, "auto">; label: string; res: CliResolution | null }> = [
		{ mode: "bundled", label: "Noishi CLI Embutida", res: fromBundled() },
		{ mode: "checkout", label: "Checkout Local (Dev)", res: fromCheckout() },
		{ mode: "system", label: "Sistema (PATH / ~/.noishi/bin)", res: fromInstallDir() ?? fromPath() },
		{ mode: "custom", label: "Caminho Personalizado", res: fromCustom(customPath) },
	];

	return Promise.all(
		raw.map(async ({ mode, label, res }) => {
			if (!res) {
				return {
					mode,
					label,
					command: "",
					args: [],
					displayPath: "",
					source: "none" as const,
					available: false,
					version: null,
				};
			}
			const version = await readVersion(res);
			const available = res.source === "path" ? version !== null : true;
			return {
				mode,
				label,
				command: res.command,
				args: res.args,
				displayPath: formatCliDisplay(res),
				source: res.source,
				available,
				version,
			};
		}),
	);
}
