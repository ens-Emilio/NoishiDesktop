#!/usr/bin/env node
/**
 * Simula instalação limpa: só o .deb dentro de container Ubuntu (sem repo dev).
 */
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const root = join(import.meta.dirname, "..");

if (process.env.PROBE_DEB_INSTALL !== "1") {
	console.log("deb-install-smoke SKIP (defina PROBE_DEB_INSTALL=1)");
	process.exit(0);
}

try {
	execFileSync("docker", ["version"], { stdio: "ignore" });
} catch {
	console.log("deb-install-smoke SKIP (docker indisponível)");
	process.exit(0);
}

function resolveDeb() {
	if (process.env.NOISHI_DEB && existsSync(process.env.NOISHI_DEB)) return process.env.NOISHI_DEB;
	const bundleDir = join(root, "apps/desktop-tauri/src-tauri/target/release/bundle/deb");
	if (!existsSync(bundleDir)) return null;
	const match = readdirSync(bundleDir).find((n) => n.endsWith(".deb"));
	return match ? join(bundleDir, match) : null;
}

const debPath = resolveDeb();
if (!debPath) {
	console.error("deb-install-smoke FAIL: .deb ausente (npm run build:tauri)");
	process.exit(1);
}

const stage = mkdtempSync(join(tmpdir(), "noishi-deb-install-"));
const smokeOut = join(stage, "smoke.json");
const rendererOut = join(stage, "renderer-smoke.json");

const inner = `
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq ca-certificates curl gnupg xvfb libwebkit2gtk-4.1-0 libayatana-appindicator3-1 libnss3 \\
  libgtk-3-0t64 libasound2t64 2>/dev/null || \\
  apt-get install -y -qq libgtk-3-0 libasound2
curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
apt-get install -y -qq nodejs
dpkg -i /pkg.deb || true
apt-get -f install -y -qq
apt-get install -y -qq build-essential python3
for mod in node-pty better-sqlite3; do
  dir="/usr/lib/Noishi/resources/host/node_modules/$mod"
  if [ -f "$dir/binding.gyp" ]; then
    (cd "$dir" && npx --yes node-gyp@10.2.0 rebuild) || echo "warn: rebuild $mod failed" >&2
  fi
done
export NOISHI_SMOKE_OUT=${smokeOut}
export NOISHI_SMOKE_RENDERER_OUT=${rendererOut}
export NOISHI_SMOKE_EXIT=1
timeout 120 xvfb-run -a /usr/bin/noishi-desktop-tauri
`;

const run = spawnSync(
	"docker",
	[
		"run",
		"--rm",
		"-v",
		`${debPath}:/pkg.deb:ro`,
		"-v",
		`${stage}:${stage}`,
		"ubuntu:24.04",
		"bash",
		"-lc",
		inner,
	],
	{ encoding: "utf8", timeout: 600_000 },
);

if (run.status !== 0) {
	console.error("deb-install-smoke FAIL:", (run.stderr || run.stdout || "").slice(-1200));
	rmSync(stage, { recursive: true, force: true });
	process.exit(1);
}

if (!existsSync(smokeOut) || !existsSync(rendererOut)) {
	console.error("deb-install-smoke FAIL: smoke files missing in", stage);
	rmSync(stage, { recursive: true, force: true });
	process.exit(1);
}

const renderer = JSON.parse(readFileSync(rendererOut, "utf8"));
if (!renderer.ok || !renderer.sseOk || !renderer.httpOk) {
	console.error("deb-install-smoke FAIL: renderer", JSON.stringify(renderer));
	rmSync(stage, { recursive: true, force: true });
	process.exit(1);
}

rmSync(stage, { recursive: true, force: true });
console.log("deb-install-smoke OK", debPath);