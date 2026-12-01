import { useEffect, useRef } from "react";
import { usePlatform } from "@noishi/platform/react";
import { panelStore } from "./stores/panelStore.js";

/**
 * Montado só em modo smoke UI (`NOISHI_SMOKE_UI=1`): App completo + checagens leves no WebView.
 */
export function TauriUiSmokeRunner() {
	const platform = usePlatform();
	const ran = useRef(false);

	useEffect(() => {
		if (ran.current) return;
		ran.current = true;
		void (async () => {
			const { invoke } = await import("@tauri-apps/api/core");
			const hostHttp = async (method: string, path: string, body?: unknown) =>
				invoke<{ status: number; body: unknown }>("host_http", { method, path, body });

			const waitFor = async (predicate: () => boolean, ms: number): Promise<boolean> => {
				const deadline = Date.now() + ms;
				while (Date.now() < deadline) {
					if (predicate()) return true;
					await new Promise((r) => window.setTimeout(r, 100));
				}
				return false;
			};

			let platformOk = false;
			let commandOk = false;
			let sseOk = false;
			let httpOk = false;
			try {
				const env = await platform.getEnv();
				platformOk = Boolean(env?.platform);
				const diag = await platform.runSessionCommand({ type: "diagnostics" });
				commandOk = Boolean(diag?.ok);
			} catch {
				platformOk = false;
				commandOk = false;
			}

			const { listen } = await import("@tauri-apps/api/event");
			const unlisten = await listen<{ event: string; data: string }>("host-sse-frame", (ev) => {
				if (ev.payload.event === "ready") sseOk = true;
			});
			await invoke("host_sse_start");
			await waitFor(() => sseOk, 15_000);
			unlisten();

			const pty = await hostHttp("POST", "/v1/pty/create", {
				sessionId: "smoke-pty-ui-isolated",
				cwd: "/tmp",
				cols: 80,
				rows: 24,
			});
			httpOk = pty.status >= 200 && pty.status < 300;
			await hostHttp("POST", "/v1/pty/close", { sessionId: "smoke-pty-ui-isolated" }).catch(() => undefined);

			const uiShellOk = await waitFor(() => Boolean(document.querySelector(".workspace-shell")), 25_000);
			await platform.runSessionCommand({ type: "startIn", cwd: "/tmp" });
			panelStore.setState({ activePanel: "terminal" });
			const terminalPaneOk = await waitFor(
				() => Boolean(document.querySelector(".terminal-pane, .xterm, .xterm-screen")),
				15_000,
			);

			let ptyStreamOk = false;
			if (terminalPaneOk) {
				const offPty = platform.pty.onData((chunk) => {
					if (chunk.includes("NOISHI_PTY_UI")) ptyStreamOk = true;
				});
				await new Promise((r) => window.setTimeout(r, 800));
				platform.pty.write("echo NOISHI_PTY_UI\n");
				await waitFor(() => ptyStreamOk, 10_000);
				offPty();
			}

			let extensionUiOk = false;
			const offUi = platform.onExtensionUiRequest((req) => {
				if (req.id === "probe-extension-ui") extensionUiOk = true;
				platform.answerExtensionUi({ id: req.id, confirmed: true });
			});
			const debugRes = await hostHttp("POST", "/v1/debug/extension-ui", {});
			if (debugRes.status >= 200 && debugRes.status < 300) {
				await waitFor(() => extensionUiOk, 8_000);
			}
			offUi();

			await invoke("smoke_renderer_ready", {
				platformOk,
				commandOk,
				sseOk,
				httpOk,
				sessionSseOk: false,
				ptyStreamOk: terminalPaneOk && ptyStreamOk,
				extensionUiOk,
				uiShellOk,
			});
		})().catch(() => undefined);
	}, [platform]);

	return null;
}