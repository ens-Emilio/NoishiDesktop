#!/usr/bin/env node
/**
 * Empacota o host-sidecar para resources/ do Tauri e gera o binário sidecar.
 */
import { cpSync, mkdirSync, rmSync, writeFileSync, chmodSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import * as esbuild from "esbuild";

const root = join(import.meta.dirname, "..");
const hostOut = join(root, "apps/desktop-tauri/src-tauri/resources/host");
const binariesDir = join(root, "apps/desktop-tauri/src-tauri/binaries");

rmSync(hostOut, { recursive: true, force: true });
mkdirSync(hostOut, { recursive: true });
mkdirSync(binariesDir, { recursive: true });

await esbuild.build({
	entryPoints: [join(root, "apps/host-sidecar/src/index.ts")],
	bundle: true,
	platform: "node",
	format: "esm",
	outfile: join(hostOut, "index.mjs"),
	packages: "bundle",
	external: ["better-sqlite3", "node-pty"],
	logLevel: "warning",
});

const nativePkgs = ["better-sqlite3", "node-pty"];
for (const pkg of nativePkgs) {
	const src = join(root, "node_modules", pkg);
	const dst = join(hostOut, "node_modules", pkg);
	if (!existsSync(src)) {
		console.warn(`stage-tauri-host: missing ${pkg} in node_modules`);
		continue;
	}
	mkdirSync(join(hostOut, "node_modules"), { recursive: true });
	cpSync(src, dst, { recursive: true });
	const nodeGyp = join(root, "node_modules", "node-gyp", "bin", "node-gyp.js");
	if (existsSync(nodeGyp)) {
		try {
			execFileSync(process.execPath, [nodeGyp, "rebuild"], { cwd: dst, stdio: "inherit" });
			console.log(`stage-tauri-host: rebuilt ${pkg} for Node ${process.version}`);
		} catch (err) {
			console.warn(`stage-tauri-host: rebuild ${pkg} failed`, err);
		}
	}
}

const launcher = `#!/usr/bin/env bash
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
if [ -n "\${NOISHI_HOST_DIR:-}" ]; then
  HOST_DIR="$NOISHI_HOST_DIR"
elif [ -d "$HERE/../lib/Noishi/resources/host" ]; then
  HOST_DIR="$HERE/../lib/Noishi/resources/host"
elif [ -d "$HERE/resources/host" ]; then
  HOST_DIR="$HERE/resources/host"
elif [ -d "$HERE/../resources/host" ]; then
  HOST_DIR="$HERE/../resources/host"
else
  echo "noishi-host: bundled host not found (set NOISHI_HOST_DIR)" >&2
  exit 1
fi
export NODE_PATH="$HOST_DIR/node_modules\${NODE_PATH:+:$NODE_PATH}"
if [ -z "\${NOISHI_BUNDLED_CLI:-}" ]; then
  if [ -f "$HOST_DIR/../cli/cli-runtime.js" ]; then
    export NOISHI_BUNDLED_CLI="$HOST_DIR/../cli/cli-runtime.js"
  elif [ -f "$HOST_DIR/../cli/cli.js" ]; then
    export NOISHI_BUNDLED_CLI="$HOST_DIR/../cli/cli.js"
  elif [ -f "$HOST_DIR/../cli/rpc-entry.js" ]; then
    export NOISHI_BUNDLED_CLI="$HOST_DIR/../cli/rpc-entry.js"
  fi
fi
exec node "$HOST_DIR/index.mjs"
`;

for (const triple of ["x86_64-unknown-linux-gnu", "aarch64-unknown-linux-gnu"]) {
	const path = join(binariesDir, `noishi-host-${triple}`);
	writeFileSync(path, launcher, { mode: 0o755 });
	chmodSync(path, 0o755);
}

console.log("stage-tauri-host: host bundle at", hostOut);