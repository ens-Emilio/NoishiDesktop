#!/usr/bin/env node
/**
 * Comandos de sistema/diagnóstico via sidecar (sem Electron).
 */
import { withSidecar } from "./sidecar-session.mjs";

await withSidecar(async ({ call }) => {
	const theme = await call({
		type: "saveTheme",
		name: "e2e-sidecar",
		theme: { "--accent": "#ff0000" },
	});
	if (!theme.ok) throw new Error(`saveTheme: ${JSON.stringify(theme)}`);

	const listed = await call({ type: "listThemes" });
	if (!listed.ok || !listed.data?.some((t) => t.name === "e2e-sidecar")) {
		throw new Error("listThemes missing e2e-sidecar");
	}

	const applied = await call({ type: "applyTheme", name: "e2e-sidecar" });
	if (!applied.ok) throw new Error(`applyTheme: ${JSON.stringify(applied)}`);

	const deleted = await call({ type: "deleteTheme", name: "e2e-sidecar" });
	if (!deleted.ok) throw new Error(`deleteTheme: ${JSON.stringify(deleted)}`);

	const telOn = await call({ type: "setTelemetry", enabled: true, endpoint: "https://example.invalid/crash" });
	if (!telOn.ok) throw new Error("setTelemetry on");
	await call({ type: "setTelemetry", enabled: false, endpoint: null });

	const crash = await call({ type: "reportCrash", message: "e2e-sidecar crash" });
	if (!crash.ok) throw new Error("reportCrash");

	const recent = await call({ type: "recentCrashes" });
	if (!recent.ok || !Array.isArray(recent.data)) throw new Error("recentCrashes");

	const diag = await call({ type: "diagnostics" });
	if (!diag.ok || !diag.data?.items?.length) throw new Error("diagnostics");

	const cli = await call({ type: "cliVersionCheck" });
	if (!cli.ok) throw new Error(`cliVersionCheck: ${JSON.stringify(cli).slice(0, 120)}`);

	const shortcuts = await call({
		type: "setShortcuts",
		shortcuts: [
			{ action: "quick-window", accelerator: "CommandOrControl+Shift+Space" },
			{ action: "find", accelerator: "CommandOrControl+F" },
		],
	});
	if (!shortcuts.ok) throw new Error("setShortcuts");

	// Headless stubs — must not error.
	const zoom = await call({ type: "setZoom", level: 0 });
	if (!zoom.ok) throw new Error("setZoom");
	const badge = await call({ type: "trayBadge", count: 0 });
	if (!badge.ok) throw new Error("trayBadge");

	console.log("system-e2e-sidecar OK");
});