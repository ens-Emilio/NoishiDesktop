/**
 * Headless Noishi host: SessionCommand router + PTY over HTTP/SSE for Tauri.
 */
import { randomBytes } from "node:crypto";
import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { streamSSE } from "hono/streaming";
import type { AgentEvent, DesktopEnv, ExtensionUiRequest, ExtensionUiResponse, SessionCommand } from "@noishi/rpc-bridge";
import { resolveCliWithVersion } from "@noishi/noishi-sdk";
import { readPrefs } from "@noishi/host/services/prefs.js";
import { SessionHost } from "@noishi/host/services/session-host.js";
import { CoworkService } from "@noishi/host/services/cowork-service.js";
import { createDesktopCommands } from "@noishi/host/services/desktop-commands.js";
import { routeSessionCommand } from "@noishi/host/host/command-router.js";
import { headlessCommandEnv, headlessDesktopHooks } from "@noishi/host/host/headless-env.js";
import { createPtySession, disposePtySession, resizePtySession, writePtySession } from "@noishi/host/services/terminal-core.js";
import { shutdownAllProcesses } from "@noishi/host/services/process-supervisor.js";

const token = process.env.NOISHI_HOST_TOKEN ?? randomBytes(24).toString("hex");
const port = Number(process.env.NOISHI_HOST_PORT ?? 0);

const cowork = new CoworkService();
const desktopCommand = createDesktopCommands(cowork, headlessDesktopHooks(), headlessCommandEnv());

let sessionHost: SessionHost | null = null;
let cliPath: string | null = null;
let cliVersion: string | null = null;
const sseClients = new Set<(event: string, data: unknown) => void>();

const DEFAULT_PTY_SESSION = "host-default-pty";

let sandboxTty: { write(data: string): void; close(): void } | null = null;

function broadcast(event: string, data: unknown): void {
	for (const send of sseClients) send(event, data);
}

function wireHost(host: SessionHost, subscriberId: number): void {
	host.subscribe(
		subscriberId,
		(event: AgentEvent) => broadcast("session", event),
		(request: ExtensionUiRequest) => broadcast("extension-ui", request),
	);
}

function cliDisplay(resolution: Awaited<ReturnType<typeof resolveCliWithVersion>>): string | null {
	if (resolution.source === "none") return null;
	return `${resolution.command} ${resolution.args.join(" ")}`.trim();
}

async function boot(): Promise<void> {
	const cli = await resolveCliWithVersion(readPrefs().cli);
	cliPath = cliDisplay(cli);
	cliVersion = cli.version;
	sessionHost = new SessionHost(cli);
	wireHost(sessionHost, 1);
	cowork.onEvent((sandboxEvent) => broadcast("sandbox", sandboxEvent));
}

function authorize(c: { req: { header: (name: string) => string | undefined } }): boolean {
	return c.req.header("Authorization") === `Bearer ${token}`;
}

const app = new Hono();

app.use(
	"/*",
	cors({
		origin: (origin) => origin ?? "http://127.0.0.1",
		allowHeaders: ["Authorization", "Content-Type"],
		allowMethods: ["GET", "POST", "OPTIONS"],
	}),
);

app.get("/v1/env", (c) => {
	if (!authorize(c)) return c.json({ error: "unauthorized" }, 401);
	const currentCli = sessionHost?.getCli();
	const env: DesktopEnv = {
		appVersion: process.env.NOISHI_APP_VERSION ?? "0.1.0",
		platform: process.platform,
		theme: "dark",
		cliPath: currentCli ? cliDisplay(currentCli) : cliPath,
		cliVersion: currentCli ? currentCli.version : cliVersion,
	};
	return c.json(env);
});

app.post("/v1/command", async (c) => {
	if (!authorize(c)) return c.json({ error: "unauthorized" }, 401);
	const body = (await c.req.json()) as { command?: SessionCommand };
	if (!body.command) return c.json({ ok: false, error: "missing command" }, 400);
	const result = await routeSessionCommand(body.command, { sessionHost, cowork, desktopCommand });
	return c.json(result);
});

app.post("/v1/pty/create", async (c) => {
	if (!authorize(c)) return c.json({ error: "unauthorized" }, 401);
	const body = (await c.req.json()) as { sessionId?: string; cwd: string; cols: number; rows: number };
	const sessionId = body.sessionId ?? DEFAULT_PTY_SESSION;
	const listener = {
		onData: (data: string) => broadcast("pty-data", { sessionId, data }),
		onExit: (exitCode: number) => broadcast("pty-exit", { sessionId, exitCode }),
	};
	const created = createPtySession(sessionId, body.cwd ?? "~", body.cols, body.rows, listener);
	return c.json({ ok: true, data: created });
});

app.post("/v1/pty/write", async (c) => {
	if (!authorize(c)) return c.json({ error: "unauthorized" }, 401);
	const body = (await c.req.json()) as { sessionId?: string; data: string };
	writePtySession(body.sessionId ?? DEFAULT_PTY_SESSION, body.data);
	return c.json({ ok: true });
});

app.post("/v1/pty/resize", async (c) => {
	if (!authorize(c)) return c.json({ error: "unauthorized" }, 401);
	const body = (await c.req.json()) as { sessionId?: string; cols: number; rows: number };
	resizePtySession(body.sessionId ?? DEFAULT_PTY_SESSION, body.cols, body.rows);
	return c.json({ ok: true });
});

app.post("/v1/pty/close", async (c) => {
	if (!authorize(c)) return c.json({ error: "unauthorized" }, 401);
	const body = (await c.req.json()) as { sessionId?: string };
	disposePtySession(body.sessionId ?? DEFAULT_PTY_SESSION);
	return c.json({ ok: true });
});

app.post("/v1/sandbox-tty/open", async (c) => {
	if (!authorize(c)) return c.json({ error: "unauthorized" }, 401);
	try {
		sandboxTty?.close();
		sandboxTty = cowork.openTty((chunk) => broadcast("sandbox-tty-data", { data: chunk }));
		return c.json({ ok: true });
	} catch (error) {
		return c.json({ ok: false, error: error instanceof Error ? error.message : String(error) });
	}
});

app.post("/v1/sandbox-tty/write", async (c) => {
	if (!authorize(c)) return c.json({ error: "unauthorized" }, 401);
	const body = (await c.req.json()) as { data: string };
	sandboxTty?.write(body.data);
	return c.json({ ok: true });
});

app.post("/v1/sandbox-tty/close", async (c) => {
	if (!authorize(c)) return c.json({ error: "unauthorized" }, 401);
	sandboxTty?.close();
	sandboxTty = null;
	return c.json({ ok: true });
});

app.post("/v1/extension-ui-response", async (c) => {
	if (!authorize(c)) return c.json({ error: "unauthorized" }, 401);
	const response = (await c.req.json()) as ExtensionUiResponse;
	sessionHost?.answerExtensionUi(response);
	return c.json({ ok: true });
});

app.get("/v1/events", (c) => {
	const qToken = c.req.query("token");
	if (qToken !== token) return c.text("unauthorized", 401);
	return streamSSE(c, async (stream) => {
		const send = (event: string, data: unknown) => {
			void stream.writeSSE({ event, data: JSON.stringify(data) });
		};
		sseClients.add(send);
		await stream.writeSSE({ event: "ready", data: "{}" });
		const abort = c.req.raw.signal;
		await new Promise<void>((resolve) => {
			abort.addEventListener("abort", () => resolve(), { once: true });
		});
		sseClients.delete(send);
	});
});

app.post("/v1/debug/extension-ui", (c) => {
	if (!authorize(c)) return c.json({ error: "unauthorized" }, 401);
	if (process.env.NOISHI_ALLOW_DEBUG !== "1") {
		return c.json({ ok: false, error: "debug disabled" }, 403);
	}
	const request: ExtensionUiRequest = {
		id: "probe-extension-ui",
		method: "confirm",
		title: "Probe",
		message: "extension-ui path OK",
	};
	broadcast("extension-ui", request);
	return c.json({ ok: true, data: request });
});

app.get("/health", (c) => c.json({ ok: true }));

await boot();

let shuttingDown = false;
async function gracefulShutdown(signal: string): Promise<void> {
	if (shuttingDown) return;
	shuttingDown = true;
	console.error(`host-sidecar: ${signal}`);
	await cowork.shutdown().catch(() => undefined);
	await shutdownAllProcesses();
	process.exit(0);
}
process.on("SIGTERM", () => void gracefulShutdown("SIGTERM"));
process.on("SIGINT", () => void gracefulShutdown("SIGINT"));

serve({ fetch: app.fetch, hostname: "127.0.0.1", port }, (info) => {
	const baseUrl = `http://${info.address}:${info.port}`;
	console.log(`NOISHI_HOST_URL=${baseUrl}`);
	console.log(`NOISHI_HOST_TOKEN=${token}`);
});