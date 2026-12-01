import type { NoishiBridge } from "@noishi/rpc-bridge";

const PTY_MARKER = "NOISHI_PTY_STREAM";

export type InteractiveSmokeResult = {
	sessionSseOk: boolean;
	ptyStreamOk: boolean;
	extensionUiOk: boolean;
};

async function waitFor(ms: number, predicate: () => boolean): Promise<boolean> {
	const deadline = Date.now() + ms;
	while (Date.now() < deadline) {
		if (predicate()) return true;
		await new Promise((r) => window.setTimeout(r, 80));
	}
	return false;
}

export async function runTauriInteractiveSmoke(
	bridge: NoishiBridge,
	hostHttp: (method: string, path: string, body?: unknown) => Promise<{ status: number }>,
): Promise<InteractiveSmokeResult> {
	let sessionSseOk = false;
	const offSession = bridge.onSessionEvent((ev) => {
		if (ev.type === "agent_start") sessionSseOk = true;
	});

	const cwd = "/tmp";
	const started = await bridge.runSessionCommand({ type: "startIn", cwd });
	if (started.ok) {
		await bridge.runSessionCommand({ type: "newSession" });
		const promptP = bridge.runSessionCommand({ type: "prompt", message: "probe tauri interactive smoke" });
		await waitFor(25_000, () => sessionSseOk);
		await promptP.catch(() => undefined);
	}
	offSession();

	let ptyBuf = "";
	const offPty = bridge.pty.onData((chunk) => {
		ptyBuf += chunk;
	});
	await bridge.pty.create(cwd, 80, 24);
	await new Promise((r) => window.setTimeout(r, 400));
	bridge.pty.write(`echo ${PTY_MARKER}\n`);
	const ptyStreamOk = await waitFor(8_000, () => ptyBuf.includes(PTY_MARKER));
	offPty();

	let extensionUiOk = false;
	const offUi = bridge.onExtensionUiRequest((req) => {
		if (req.id === "probe-extension-ui") extensionUiOk = true;
		bridge.answerExtensionUi({ id: req.id, confirmed: true });
	});
	const debugRes = await hostHttp("POST", "/v1/debug/extension-ui", {});
	if (debugRes.status >= 200 && debugRes.status < 300) {
		await waitFor(5_000, () => extensionUiOk);
	}
	offUi();

	return { sessionSseOk, ptyStreamOk, extensionUiOk };
}