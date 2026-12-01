/**
 * Shared BrowserWindow security hardening: blocks arbitrary navigation and
 * window.open() popups in every Electron surface.
 */

import { shell, type BrowserWindow } from "electron";
import { isSafeExternalUrl } from "./url-safety.js";

export { isSafeExternalUrl } from "./url-safety.js";

export function hardenWindow(win: BrowserWindow): void {
	win.webContents.setWindowOpenHandler(({ url }) => {
		if (isSafeExternalUrl(url)) void shell.openExternal(url);
		return { action: "deny" };
	});
	win.webContents.on("will-navigate", (event, url) => {
		if (url.startsWith("file://")) return;
		event.preventDefault();
		if (isSafeExternalUrl(url)) void shell.openExternal(url);
	});
}