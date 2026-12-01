/**
 * Git panel: status, staging, commit, worktrees and per-session commit.
 */

import { useCallback, useEffect, useState } from "react";
import { FolderGit2, GitBranch, GitCommitHorizontal, Minus, Plus, RefreshCw, Sparkles, Trash2, X } from "lucide-react";
import type { SessionCommand, SessionCommandResult } from "@noishi/rpc-bridge";

type GitFile = { path: string; status: string; staged: boolean };
type GitStatus = {
	isRepo: boolean;
	branch: string | null;
	upstream: string | null;
	ahead: number;
	behind: number;
	files: GitFile[];
	conflicts: string[];
};
type Worktree = { path: string; branch: string | null; head: string | null };

type Run = (command: SessionCommand) => Promise<SessionCommandResult>;

const TONE: Record<string, string> = { M: "warn", A: "ok", D: "danger", U: "danger", "?": "accent" };

const STATUS_LABEL: Record<string, string> = {
	M: "modificado",
	A: "adicionado",
	D: "removido",
	R: "renomeado",
	"?": "novo",
	U: "conflito",
};

export function GitPanel({ run, cwd, sessionId }: { run: Run; cwd: string; sessionId: string }) {
	const [status, setStatus] = useState<GitStatus | null>(null);
	const [worktrees, setWorktrees] = useState<Worktree[]>([]);
	const [message, setMessage] = useState("");
	const [note, setNote] = useState<string | null>(null);
	const [diff, setDiff] = useState<{ path: string; text: string } | null>(null);
	const [confirmDiscard, setConfirmDiscard] = useState<string | null>(null);

	const load = useCallback(async (): Promise<void> => {
		if (!cwd) return;
		const [statusResult, worktreeResult] = await Promise.all([
			run({ type: "gitStatus", cwd }),
			run({ type: "gitWorktrees", cwd }),
		]);
		if (statusResult.ok && statusResult.data) setStatus(statusResult.data as GitStatus);
		if (worktreeResult.ok && Array.isArray(worktreeResult.data)) setWorktrees(worktreeResult.data as Worktree[]);
	}, [cwd, run]);

	useEffect(() => {
		void load();
	}, [load]);

	const stage = useCallback(
		async (path: string, staged: boolean): Promise<void> => {
			await run(staged ? { type: "gitUnstage", cwd, paths: [path] } : { type: "gitStage", cwd, paths: [path] });
			await load();
		},
		[cwd, load, run],
	);

	const discard = useCallback(
		async (path: string): Promise<void> => {
			await run({ type: "gitDiscard", cwd, path });
			await load();
		},
		[cwd, load, run],
	);

	const commit = useCallback(async (): Promise<void> => {
		const text = message.trim();
		if (!text) return;
		const result = await run({ type: "gitCommit", cwd, message: text });
		const data = result.ok ? (result.data as { ok: boolean; hash?: string; error?: string }) : null;
		setNote(data?.ok ? `commit ${data.hash}` : `falhou: ${data?.error ?? (result.ok ? "?" : result.error)}`);
		if (data?.ok) setMessage("");
		await load();
	}, [cwd, load, message, run]);

	const commitSession = useCallback(async (): Promise<void> => {
		const text = message.trim() || "sessão Noishi";
		const result = await run({ type: "gitCommitSession", cwd, message: text, sessionId });
		const data = result.ok ? (result.data as { ok: boolean; hash?: string; error?: string }) : null;
		setNote(data?.ok ? `commit da sessão ${data.hash}` : `falhou: ${data?.error ?? (result.ok ? "?" : result.error)}`);
		await load();
	}, [cwd, message, run, sessionId]);

	const worktree = useCallback(async (): Promise<void> => {
		const result = await run({ type: "gitWorktreeForSession", cwd, sessionId });
		setNote(result.ok ? `worktree: ${(result.data as Worktree).path}` : `falhou: ${result.error}`);
		await load();
	}, [cwd, load, run, sessionId]);

	const showDiff = useCallback(
		async (path: string, staged: boolean): Promise<void> => {
			const result = await run({ type: "gitDiff", cwd, path, staged });
			setDiff({ path, text: result.ok ? String(result.data ?? "") : `erro: ${result.error}` });
		},
		[cwd, run],
	);

	if (status && !status.isRepo) return <div className="panel-empty">Este projeto não é um repositório git.</div>;

	const stagedFiles = status?.files.filter((f) => f.staged) ?? [];
	const unstagedFiles = status?.files.filter((f) => !f.staged) ?? [];

	return (
		<div className="cds-panel">
			<div className="cds-panel-head">
				<GitBranch size={14} style={{ color: "var(--accent)" }} />
				<b>{status?.branch ?? "Git"}</b>
				{status?.upstream ? <span className="cds-badge cds-badge--mono" data-outline>{status.upstream}</span> : null}
				{status && (status.ahead || status.behind) ? (
					<span className="cds-badge cds-badge--mono" data-tone="accent">↑{status.ahead} ↓{status.behind}</span>
				) : null}
				<span className="cds-badge cds-badge--mono" data-outline>{status?.files.length ?? 0} alterados</span>
				<div className="cds-toolbar">
					<button className="btn btn--sm" onClick={() => void worktree()} disabled={!sessionId} type="button">
						<FolderGit2 size={13} /> Worktree
					</button>
					<button className="btn btn--ghost btn--sm" onClick={() => void load()} type="button">
						<RefreshCw size={12} /> Atualizar
					</button>
				</div>
			</div>
			{note ? <div className="panel-note">{note}</div> : null}
			<div className="git-commit">
				<input
					className="field"
					value={message}
					onChange={(e) => setMessage(e.target.value)}
					placeholder={`Mensagem de commit (${stagedFiles.length} em stage)`}
					aria-label="Mensagem do commit"
					onKeyDown={(e) => {
						if (e.key === "Enter") void commit();
					}}
				/>
				<button className="btn btn--sm" onClick={() => void commitSession()} disabled={!sessionId} type="button">
					<Sparkles size={12} /> Commit da sessão
				</button>
				<button className="btn btn--primary btn--sm" onClick={() => void commit()} disabled={!message.trim()} type="button">
					<GitCommitHorizontal size={13} /> Commit
				</button>
			</div>
			<div className="cds-panel-body">
				<div className="git-two-col">
					<section className="git-col">
						<div className="git-col-head">
							<span>Em Stage</span>
							<span className="cds-badge cds-badge--mono" data-outline>{stagedFiles.length}</span>
						</div>
						{stagedFiles.length === 0 ? <div className="cds-empty">Nenhum arquivo em stage.</div> : null}
						{stagedFiles.map((file) => (
							<div key={`s-${file.path}`} className="cds-row">
								<button className="git-path mono cds-row-main" onClick={() => void showDiff(file.path, true)} type="button" title="Ver diff">
									{file.path}
								</button>
								<span className="cds-badge" data-tone={TONE[file.status] ?? "neutral"}>{STATUS_LABEL[file.status] ?? file.status}</span>
								<button className="btn btn--ghost btn--icon btn--sm" onClick={() => void stage(file.path, true)} type="button" title="Remover do stage" aria-label={`Unstage ${file.path}`}>
									<Minus size={12} />
								</button>
							</div>
						))}
					</section>
					<section className="git-col">
						<div className="git-col-head">
							<span>Alterações não preparadas</span>
							<span className="cds-badge cds-badge--mono" data-outline>{unstagedFiles.length}</span>
						</div>
						{unstagedFiles.length === 0 ? <div className="cds-empty">Working tree limpo.</div> : null}
						{unstagedFiles.map((file) => (
							<div key={`u-${file.path}`} className="cds-row">
								<button className="git-path mono cds-row-main" onClick={() => void showDiff(file.path, false)} type="button" title="Ver diff">
									{file.path}
								</button>
								<span className="cds-badge" data-tone={TONE[file.status] ?? "neutral"}>{STATUS_LABEL[file.status] ?? file.status}</span>
								<button className="btn btn--ghost btn--icon btn--sm" onClick={() => void stage(file.path, false)} type="button" title="Adicionar ao stage" aria-label={`Stage ${file.path}`}>
									<Plus size={12} />
								</button>
								{confirmDiscard === file.path ? (
									<>
										<button
											className="btn btn--danger btn--sm"
											onClick={() => {
												setConfirmDiscard(null);
												void discard(file.path);
											}}
											type="button"
										>
											Confirmar
										</button>
										<button className="btn btn--ghost btn--sm" onClick={() => setConfirmDiscard(null)} type="button">Cancelar</button>
									</>
								) : (
									<button className="btn btn--ghost btn--icon btn--sm" onClick={() => setConfirmDiscard(file.path)} type="button" title="Descartar alterações" aria-label={`Descartar ${file.path}`}>
										<Trash2 size={12} />
									</button>
								)}
							</div>
						))}
					</section>
				</div>
				{worktrees.length > 0 ? (
					<div className="cds-section">
						<h4>Worktrees ({worktrees.length})</h4>
						{worktrees.map((tree) => (
							<div key={tree.path} className="cds-row" data-static>
								<span className="mono cds-row-main">{tree.path}</span>
								{tree.head ? <span className="mono" style={{ color: "var(--fg-faint)" }}>{tree.head.slice(0, 7)}</span> : null}
								<span className="cds-badge cds-badge--mono" data-outline>{tree.branch ?? "(detached)"}</span>
							</div>
						))}
					</div>
				) : null}
			</div>
			{diff ? (
				<div className="panel-sheet">
					<div className="panel-head">
						<b className="mono">{diff.path}</b>
						<span className="spacer" />
						<button className="btn btn--ghost btn--icon btn--sm" onClick={() => setDiff(null)} type="button" aria-label="Fechar diff">
							<X size={14} />
						</button>
					</div>
					<pre className="git-diff">{diff.text || "(sem diferenças)"}</pre>
				</div>
			) : null}
		</div>
	);
}
