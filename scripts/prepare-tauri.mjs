#!/usr/bin/env node
import { cpSync, existsSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";

const root = join(import.meta.dirname, "..");
const srcDir = join(root, "apps/desktop/build/icons");
const dstDir = join(root, "apps/desktop-tauri/src-tauri/icons");

if (!existsSync(srcDir)) {
	console.error("prepare-tauri: missing apps/desktop/build/icons (run electron build icons or commit assets)");
	process.exit(1);
}

mkdirSync(dstDir, { recursive: true });
for (const name of ["16x16.png", "32x32.png", "48x48.png", "64x64.png", "128x128.png", "256x256.png", "512x512.png"]) {
	cpSync(join(srcDir, name), join(dstDir, name));
}
cpSync(join(root, "apps/desktop/build/icon.png"), join(dstDir, "icon.png"));
console.log("prepare-tauri: icons copied to", dstDir);