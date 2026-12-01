/**
 * PDF via Chromium headless (sidecar / Tauri path — sem Electron BrowserWindow).
 */
import { execFile } from "node:child_process";
import { mkdirSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const CHROMIUM_CANDIDATES = [
	"chromium",
	"chromium-browser",
	"google-chrome-stable",
	"google-chrome",
	"chrome",
];

export async function exportPdfHeadless(html: string, target: string): Promise<{ path: string; bytes: number }> {
	const htmlPath = join(tmpdir(), `noishi-pdf-${process.pid}-${Date.now()}.html`);
	writeFileSync(htmlPath, html, "utf8");
	mkdirSync(dirname(target), { recursive: true });
	let lastErr: unknown;
	for (const bin of CHROMIUM_CANDIDATES) {
		try {
			await execFileAsync(bin, [
				"--headless=new",
				"--disable-gpu",
				"--no-sandbox",
				`--print-to-pdf=${target}`,
				htmlPath,
			]);
			try {
				unlinkSync(htmlPath);
			} catch {
				// ignore
			}
			return { path: target, bytes: statSync(target).size };
		} catch (err) {
			lastErr = err;
		}
	}
	try {
		unlinkSync(htmlPath);
	} catch {
		// ignore
	}
	const msg = lastErr instanceof Error ? lastErr.message : String(lastErr);
	throw new Error(`exportPdf: install chromium in PATH (headless). Last: ${msg}`);
}