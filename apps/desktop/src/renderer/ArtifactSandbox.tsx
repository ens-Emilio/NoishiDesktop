import React, { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Code2, Eye, Shield, Wrench } from "lucide-react";

export type ArtifactRevision = {
	version: string;
	content: string;
	timestamp: number;
};

export type ArtifactSandboxProps = {
	title: string;
	kind: "html" | "svg" | "mermaid" | "react";
	revisions: ArtifactRevision[];
	onFixError?: (errorMessage: string) => void;
};

function buildSandboxHtml(kind: ArtifactSandboxProps["kind"], content: string): string {
	const errorBridge = `<script>
window.onerror = function(msg, src, line, col, err) {
  window.parent.postMessage({ type: "artifact-error", message: (err && err.stack) ? err.stack : String(msg) + " (" + line + ":" + col + ")" }, "*");
};
window.addEventListener("unhandledrejection", function(e) {
  window.parent.postMessage({ type: "artifact-error", message: e.reason && e.reason.stack ? e.reason.stack : String(e.reason) }, "*");
});
</script>`;

	if (kind === "svg") {
		return `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:;"></head><body style="margin:0;display:flex;align-items:center;justify-content:center;min-height:100vh;">${errorBridge}${content}</body></html>`;
	}

	return `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:;"></head><body>${errorBridge}${content}</body></html>`;
}

export function ArtifactSandbox({ title, kind, revisions, onFixError }: ArtifactSandboxProps): React.JSX.Element {
	const [selectedIdx, setSelectedIdx] = useState(Math.max(0, revisions.length - 1));
	const [showDiff, setShowDiff] = useState(false);
	const [runtimeError, setRuntimeError] = useState<string | null>(null);
	const iframeRef = useRef<HTMLIFrameElement | null>(null);

	const current = revisions[selectedIdx] ?? { version: "v1", content: "", timestamp: Date.now() };
	const previous = selectedIdx > 0 ? revisions[selectedIdx - 1] : null;

	const srcDoc = useMemo(() => buildSandboxHtml(kind, current.content), [kind, current.content]);

	useEffect(() => {
		setRuntimeError(null);
	}, [selectedIdx, current.content]);

	useEffect(() => {
		const handler = (event: MessageEvent): void => {
			if (event.source !== iframeRef.current?.contentWindow) return;
			const data = event.data as { type?: string; message?: string } | null;
			if (data?.type === "artifact-error" && data.message) {
				setRuntimeError(data.message);
			}
		};
		window.addEventListener("message", handler);
		return () => window.removeEventListener("message", handler);
	}, []);

	return (
		<div className="artifact-sandbox">
			<div className="artifact-topbar">
				<div className="artifact-topbar-left">
					<Shield size={14} style={{ color: "var(--accent)" }} />
					<div className="artifact-topbar-meta">
						<strong>{title}</strong>
						<span className="mono artifact-csp">iframe sandbox="allow-scripts" · CSP restritiva · sem acesso ao host_http</span>
					</div>
				</div>
				<div className="artifact-topbar-right">
					<select
						className="field artifact-rev-select"
						aria-label="Versão do Artifact"
						value={selectedIdx}
						onChange={(e) => setSelectedIdx(Number(e.target.value))}
					>
						{revisions.map((rev, idx) => (
							<option key={rev.version} value={idx}>
								{rev.version}
							</option>
						))}
					</select>
					<div className="cds-segmented" role="tablist" aria-label="Modo de visualização do artifact">
						<button type="button" role="tab" aria-selected={!showDiff} aria-pressed={!showDiff} onClick={() => setShowDiff(false)}>
							<Eye size={12} /> Preview
						</button>
						<button
							type="button"
							role="tab"
							aria-selected={showDiff}
							aria-pressed={showDiff}
							disabled={!previous}
							onClick={() => setShowDiff(true)}
						>
							<Code2 size={12} /> Diff
						</button>
					</div>
				</div>
			</div>

			{runtimeError && (
				<div className="banner banner--danger artifact-err" role="alert">
					<AlertTriangle size={15} style={{ color: "var(--danger)", flexShrink: 0 }} />
					<div className="grow">
						<strong>Erro em runtime capturado na sandbox</strong>
						<pre className="artifact-err-pre">{runtimeError}</pre>
					</div>
					{onFixError && (
						<button className="btn btn--danger btn--sm" type="button" onClick={() => onFixError(runtimeError)}>
							<Wrench size={12} />
							<span>Corrigir erro com Noishi</span>
						</button>
					)}
				</div>
			)}

			{showDiff && previous ? (
				<div className="artifact-diff-grid">
					<div className="artifact-diff-col">
						<div className="artifact-diff-head mono">Base: {previous.version}</div>
						<pre>{previous.content}</pre>
					</div>
					<div className="artifact-diff-col">
						<div className="artifact-diff-head mono">Atual: {current.version}</div>
						<pre>{current.content}</pre>
					</div>
				</div>
			) : (
				<iframe
					ref={iframeRef}
					title={title}
					sandbox="allow-scripts"
					srcDoc={srcDoc}
					className="artifact-frame"
				/>
			)}
		</div>
	);
}
