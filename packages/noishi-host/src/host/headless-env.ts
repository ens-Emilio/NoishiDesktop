import { execFile } from "node:child_process";
import type { DesktopHooks } from "../services/desktop-commands.js";
import { exportPdfHeadless } from "../services/headless-pdf.js";
import { readPrefs } from "../services/prefs.js";

export type DesktopCommandEnv = {
	appVersion: () => string;
	openExternal: (url: string) => void;
};

export function headlessDesktopHooks(): DesktopHooks {
	return {
		setZoom: () => undefined,
		getZoom: () => readPrefs().zoomLevel,
		trayBadge: () => undefined,
		applyTheme: () => undefined,
		exportPdf: (html, target) => exportPdfHeadless(html, target),
		refreshShortcuts: () => undefined,
		windowControl: () => undefined,
		windowState: () => ({ maximized: false, fullscreen: false }),
	};
}

export function headlessCommandEnv(): DesktopCommandEnv {
	return {
		appVersion: () => process.env.NOISHI_APP_VERSION ?? "0.1.0",
		openExternal: (url: string) => {
			if (process.platform === "darwin") execFile("open", [url]);
			else if (process.platform === "win32") execFile("cmd", ["/c", "start", "", url]);
			else execFile("xdg-open", [url]);
		},
	};
}