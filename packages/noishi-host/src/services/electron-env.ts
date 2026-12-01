import { app, shell } from "electron";
import type { DesktopCommandEnv } from "../host/headless-env.js";

export function electronCommandEnv(): DesktopCommandEnv {
	return {
		appVersion: () => app.getVersion(),
		openExternal: (url: string) => {
			void shell.openExternal(url);
		},
	};
}