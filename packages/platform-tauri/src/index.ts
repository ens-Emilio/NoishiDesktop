import type {
	AgentEvent,
	DeepLinkPayload,
	DesktopEnv,
	ExtensionUiRequest,
	ExtensionUiResponse,
	NoishiBridge,
	SessionCommand,
	SessionCommandResult,
} from "@noishi/rpc-bridge";

export type SidecarConfig = {
	baseUrl: string;
	token: string;
};

type SseHandlers = {
	session: Set<(event: AgentEvent) => void>;
	extension: Set<(request: ExtensionUiRequest) => void>;
	sandbox: Set<(event: { type: string; detail?: string }) => void>;
};

function authHeaders(token: string): HeadersInit {
	return { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
}

function isTauriWebview(): boolean {
	return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

function createTauriFindApi(): NoishiBridge["find"] {
	let lastQuery = "";
	const openListeners = new Set<() => void>();
	const resultListeners = new Set<(result: { query: string; matches: number; active: number }) => void>();
	if (typeof window !== "undefined" && !(window as { __noishiFindWired?: boolean }).__noishiFindWired) {
		(window as { __noishiFindWired?: boolean }).__noishiFindWired = true;
		window.addEventListener("keydown", (e) => {
			if (e.ctrlKey && e.key.toLowerCase() === "f") {
				for (const listener of openListeners) listener();
			}
		});
	}
	const emitResult = (found: boolean): void => {
		const payload = { query: lastQuery, matches: found ? 1 : 0, active: found ? 1 : 0 };
		for (const listener of resultListeners) listener(payload);
	};
	return {
		query: (text: string, forward = true) => {
			lastQuery = text;
			if (!text) {
				window.getSelection()?.removeAllRanges();
				emitResult(false);
				return;
			}
			const winFind = (window as Window & { find?: (a: string, ...b: boolean[]) => boolean }).find;
			const found = winFind ? winFind.call(window, text, false, forward, true, false, true, false) : false;
			emitResult(found);
		},
		clear: () => {
			lastQuery = "";
			window.getSelection()?.removeAllRanges();
			emitResult(false);
		},
		onOpen: (listener) => {
			openListeners.add(listener);
			return () => openListeners.delete(listener);
		},
		onResult: (listener) => {
			resultListeners.add(listener);
			return () => resultListeners.delete(listener);
		},
	};
}

type HostHttpResult = { status: number; body: unknown };

async function sidecarHttp(
	config: SidecarConfig,
	method: string,
	path: string,
	body?: unknown,
): Promise<HostHttpResult> {
	if (isTauriWebview()) {
		const { invoke } = await import("@tauri-apps/api/core");
		return invoke<HostHttpResult>("host_http", {
			method,
			path,
			body: body ?? null,
		});
	}
	const res = await fetch(new URL(path, config.baseUrl), {
		method,
		headers: authHeaders(config.token),
		body: body != null ? JSON.stringify(body) : undefined,
	});
	let parsed: unknown = null;
	try {
		parsed = await res.json();
	} catch {
		parsed = null;
	}
	return { status: res.status, body: parsed };
}

export function createTauriPlatformBridge(config: SidecarConfig): NoishiBridge {
	const handlers: SseHandlers = {
		session: new Set(),
		extension: new Set(),
		sandbox: new Set(),
	};

	let eventSource: EventSource | null = null;
	let sseTauriUnlisten: (() => void) | null = null;
	let sseTauriStarted = false;

	const dispatchSse = (event: string, rawData: string): void => {
		if (event === "session") {
			try {
				const payload = JSON.parse(rawData) as AgentEvent;
				for (const listener of handlers.session) listener(payload);
			} catch {
				// ignore
			}
			return;
		}
		if (event === "extension-ui") {
			try {
				const payload = JSON.parse(rawData) as ExtensionUiRequest;
				for (const listener of handlers.extension) listener(payload);
			} catch {
				// ignore
			}
			return;
		}
		if (event === "sandbox") {
			try {
				const payload = JSON.parse(rawData) as { type: string; detail?: string };
				for (const listener of handlers.sandbox) listener(payload);
			} catch {
				// ignore
			}
			return;
		}
		if (event === "pty-data") {
			try {
				const payload = JSON.parse(rawData) as { sessionId?: string; data: string };
				if (payload.sessionId !== PTY_SESSION) return;
				for (const listener of ptyListeners.data) listener(payload.data);
			} catch {
				// ignore
			}
			return;
		}
		if (event === "pty-exit") {
			try {
				const payload = JSON.parse(rawData) as { sessionId?: string; exitCode: number };
				if (payload.sessionId !== PTY_SESSION) return;
				for (const listener of ptyListeners.exit) listener(payload.exitCode);
			} catch {
				// ignore
			}
			return;
		}
		if (event === "sandbox-tty-data") {
			try {
				const payload = JSON.parse(rawData) as { data: string };
				for (const listener of sandboxTtyListeners) listener(payload.data);
			} catch {
				// ignore
			}
		}
	};

	const connectSse = async (): Promise<void> => {
		if (isTauriWebview()) {
			if (!sseTauriStarted) {
				const { invoke } = await import("@tauri-apps/api/core");
				await invoke("host_sse_start");
				sseTauriStarted = true;
			}
			if (!sseTauriUnlisten) {
				const { listen } = await import("@tauri-apps/api/event");
				sseTauriUnlisten = await listen<{ event: string; data: string }>("host-sse-frame", (ev) => {
					dispatchSse(ev.payload.event, ev.payload.data);
				});
			}
			return;
		}
		if (eventSource) return;
		const url = new URL("/v1/events", config.baseUrl);
		url.searchParams.set("token", config.token);
		eventSource = new EventSource(url.toString());
		eventSource.addEventListener("session", (ev) => {
			dispatchSse("session", (ev as MessageEvent).data as string);
		});
		eventSource.addEventListener("extension-ui", (ev) => {
			dispatchSse("extension-ui", (ev as MessageEvent).data as string);
		});
		eventSource.addEventListener("sandbox", (ev) => {
			dispatchSse("sandbox", (ev as MessageEvent).data as string);
		});
		eventSource.addEventListener("pty-data", (ev) => {
			dispatchSse("pty-data", (ev as MessageEvent).data as string);
		});
		eventSource.addEventListener("pty-exit", (ev) => {
			dispatchSse("pty-exit", (ev as MessageEvent).data as string);
		});
		eventSource.addEventListener("sandbox-tty-data", (ev) => {
			dispatchSse("sandbox-tty-data", (ev as MessageEvent).data as string);
		});
	};

	const sub =
		<T>(set: Set<(arg: T) => void>) =>
		(listener: (arg: T) => void): (() => void) => {
			void connectSse();
			set.add(listener);
			return () => set.delete(listener);
		};

	const PTY_SESSION = "webview-pty";
	const ptyListeners = {
		data: new Set<(data: string) => void>(),
		exit: new Set<(code: number) => void>(),
	};
	const sandboxTtyListeners = new Set<(data: string) => void>();

	const wirePtySse = (): void => {
		void connectSse();
	};

	const bridge: NoishiBridge = {
		getEnv: async (): Promise<DesktopEnv> => {
			if (isTauriWebview()) {
				const { invoke } = await import("@tauri-apps/api/core");
				return invoke<DesktopEnv>("host_env");
			}
			const res = await fetch(new URL("/v1/env", config.baseUrl), { headers: { Authorization: `Bearer ${config.token}` } });
			if (!res.ok) throw new Error(`getEnv failed: ${res.status}`);
			return (await res.json()) as DesktopEnv;
		},
		getTheme: async (): Promise<"dark" | "light"> => {
			const env = await bridge.getEnv();
			return env.theme;
		},
		onThemeChange: () => () => undefined,
		onThemeTokens: () => () => undefined,
		sandboxTty: {
			open: async (cols, rows) => {
				wirePtySse();
				const res = await sidecarHttp(config, "POST", "/v1/sandbox-tty/open", { cols, rows });
				if (res.status < 200 || res.status >= 300) {
					return { ok: false, error: `sandbox-tty open HTTP ${res.status}` };
				}
				return res.body as { ok: boolean; error?: string };
			},
			write: (data) => {
				void sidecarHttp(config, "POST", "/v1/sandbox-tty/write", { data });
			},
			close: () => {
				void sidecarHttp(config, "POST", "/v1/sandbox-tty/close", {});
			},
			onData: (listener) => {
				wirePtySse();
				sandboxTtyListeners.add(listener);
				return () => sandboxTtyListeners.delete(listener);
			},
		},
		pty: {
			create: async (cwd, cols, rows) => {
				wirePtySse();
				const res = await sidecarHttp(config, "POST", "/v1/pty/create", {
					sessionId: PTY_SESSION,
					cwd,
					cols,
					rows,
				});
				const body = res.body as { ok?: boolean; data?: { id: string; cwd: string; reused?: boolean; history?: string } };
				if (res.status < 200 || res.status >= 300 || !body?.data) return { id: 0, cwd };
				return { id: 1, cwd: body.data.cwd, reused: body.data.reused, history: body.data.history };
			},
			write: (data) => {
				void sidecarHttp(config, "POST", "/v1/pty/write", { sessionId: PTY_SESSION, data });
			},
			resize: (cols, rows) => {
				void sidecarHttp(config, "POST", "/v1/pty/resize", { sessionId: PTY_SESSION, cols, rows });
			},
			onData: (listener) => {
				wirePtySse();
				ptyListeners.data.add(listener);
				return () => ptyListeners.data.delete(listener);
			},
			onExit: (listener) => {
				wirePtySse();
				ptyListeners.exit.add(listener);
				return () => ptyListeners.exit.delete(listener);
			},
		},
		runSessionCommand: async (command: SessionCommand): Promise<SessionCommandResult> => {
			if (isTauriWebview()) {
				if (command.type === "windowControl") {
					try {
						const { getCurrentWindow } = await import("@tauri-apps/api/window");
						const win = getCurrentWindow();
						if (command.action === "minimize") await win.minimize();
						else if (command.action === "maximize") await win.toggleMaximize();
						else if (command.action === "close") await win.close();
						return { ok: true, data: { maximized: await win.isMaximized().catch(() => false) } };
					} catch (error) {
						return { ok: false, error: error instanceof Error ? error.message : String(error) };
					}
				}
				const { invoke } = await import("@tauri-apps/api/core");
				const result = await invoke<SessionCommandResult>("host_run_command", { command });
				if (command.type === "trayBadge") {
					const count = "count" in command && typeof command.count === "number" ? command.count : 0;
					await invoke("tray_badge", { count }).catch(() => undefined);
				}
				return result;
			}
			const res = await fetch(new URL("/v1/command", config.baseUrl), {
				method: "POST",
				headers: authHeaders(config.token),
				body: JSON.stringify({ command }),
			});
			if (!res.ok) return { ok: false, error: `command failed: ${res.status}` };
			return (await res.json()) as SessionCommandResult;
		},
		onSessionEvent: sub(handlers.session),
		onSandboxEvent: sub(handlers.sandbox),
		onExtensionUiRequest: sub(handlers.extension),
		answerExtensionUi: (response: ExtensionUiResponse): void => {
			void sidecarHttp(config, "POST", "/v1/extension-ui-response", response);
		},
		onDeepLinkRoute: () => () => undefined,
		openMainWindow: () => undefined,
		find: createTauriFindApi(),
	};

	return bridge;
}

/** Parse sidecar config injected by Tauri (`data-noishi-host` on documentElement). */
export function readSidecarConfigFromDom(): SidecarConfig | null {
	const root = document.documentElement;
	const raw = root.getAttribute("data-noishi-host");
	if (!raw) return null;
	try {
		return JSON.parse(raw) as SidecarConfig;
	} catch {
		return null;
	}
}

export function readDeepLinkFromDom(): DeepLinkPayload | null {
	const raw = document.documentElement.getAttribute("data-noishi-deep-link");
	if (!raw) return null;
	try {
		return JSON.parse(raw) as DeepLinkPayload;
	} catch {
		return null;
	}
}