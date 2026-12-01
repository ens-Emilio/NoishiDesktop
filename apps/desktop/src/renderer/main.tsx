import { createRoot } from "react-dom/client";
import { PlatformProvider } from "@noishi/platform/react";
import { App } from "./App.js";
import { TauriUiSmokeRunner } from "./TauriUiSmokeRunner.js";
import { resolvePlatformBridge } from "./platform/bootstrap.js";
import { runTauriInteractiveSmoke } from "./tauri-interactive-smoke.js";
import "./styles/tokens.css";
import "./styles/fonts.css";
import "./styles/base.css";
import "./styles/cds.css";
import "./styles/screens.css";

const mountTarget = document.getElementById("root");
if (!mountTarget) throw new Error("#root missing");
const rootEl = mountTarget;

async function runTauriSmoke(
	bridge: NonNullable<Awaited<ReturnType<typeof resolvePlatformBridge>>>,
	interactive: boolean,
): Promise<void> {
	const { invoke } = await import("@tauri-apps/api/core");
	const hostHttp = async (method: string, path: string, body?: unknown) =>
		invoke<{ status: number; body: unknown }>("host_http", { method, path, body });

	let platformOk = false;
	let commandOk = false;
	let sseOk = false;
	let httpOk = false;
	try {
		const env = await bridge.getEnv();
		platformOk = Boolean(env?.platform);
		const diag = await bridge.runSessionCommand({ type: "diagnostics" });
		commandOk = Boolean(diag?.ok);
	} catch {
		platformOk = false;
		commandOk = false;
	}
	const { listen } = await import("@tauri-apps/api/event");
	const unlisten = await listen<{ event: string; data: string }>("host-sse-frame", (ev) => {
		if (ev.payload.event === "ready") {
			sseOk = true;
		}
	});
	await invoke("host_sse_start");
	const deadline = Date.now() + 8_000;
	while (!sseOk && Date.now() < deadline) {
		await new Promise((r) => window.setTimeout(r, 50));
	}
	unlisten();
	const pty = await hostHttp("POST", "/v1/pty/create", {
		sessionId: "smoke-pty",
		cwd: "/tmp",
		cols: 80,
		rows: 24,
	});
	httpOk = pty.status >= 200 && pty.status < 300;
	await hostHttp("POST", "/v1/pty/close", { sessionId: "smoke-pty" });

	let sessionSseOk = false;
	let ptyStreamOk = false;
	let extensionUiOk = false;
	if (interactive) {
		const interactiveResult = await runTauriInteractiveSmoke(bridge, hostHttp);
		sessionSseOk = interactiveResult.sessionSseOk;
		ptyStreamOk = interactiveResult.ptyStreamOk;
		extensionUiOk = interactiveResult.extensionUiOk;
	}

	await invoke("smoke_renderer_ready", {
		platformOk,
		commandOk,
		sseOk,
		httpOk,
		sessionSseOk,
		ptyStreamOk,
		extensionUiOk,
		uiShellOk: false,
	});
}

async function mount(): Promise<void> {
	const bridge = await resolvePlatformBridge();
	const isTauri = Boolean(bridge && "__TAURI_INTERNALS__" in window);

	if (isTauri && bridge) {
		try {
			const { invoke } = await import("@tauri-apps/api/core");
			const inSmoke = await invoke<boolean>("smoke_mode");
			const smokeUi = await invoke<boolean>("smoke_ui");
			const smokeInteractive = await invoke<boolean>("smoke_interactive");
			if (inSmoke && smokeUi) {
				createRoot(rootEl).render(
					<PlatformProvider bridge={bridge}>
						<App />
						<TauriUiSmokeRunner />
					</PlatformProvider>,
				);
				return;
			}
			if (inSmoke) {
				await runTauriSmoke(bridge, smokeInteractive);
				return;
			}
		} catch {
			// fall through to normal mount
		}
	}

	createRoot(rootEl).render(
		<PlatformProvider bridge={bridge}>
			<App />
		</PlatformProvider>,
	);
}

void mount();