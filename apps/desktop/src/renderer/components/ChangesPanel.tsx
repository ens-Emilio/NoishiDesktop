import { useMemo } from "react";
import { ArrowRight, FileDiff } from "lucide-react";
import type { ChatBlock } from "../stores/sessionStore.js";

type ToolChange = {
	id: number;
	toolName: string;
	file: string;
	basename: string;
	summary: string;
};

function readFileFromArgs(args: string): string {
	try {
		const parsed = JSON.parse(args.trim()) as Record<string, unknown>;
		const path = typeof parsed.path === "string" ? parsed.path : typeof parsed.file_path === "string" ? parsed.file_path : "";
		return path;
	} catch {
		return "";
	}
}

type Props = {
	blocks: ChatBlock[];
	onOpenReview?: () => void;
};

export function ChangesPanel({ blocks, onOpenReview }: Props): JSX.Element {
	const changes = useMemo((): ToolChange[] => {
		return blocks
			.filter((b): b is Extract<ChatBlock, { kind: "tool" }> => b.kind === "tool" && (b.toolName === "edit" || b.toolName === "write"))
			.map((b) => {
				const file = readFileFromArgs(b.args);
				const basename = file.split("/").filter(Boolean).at(-1) || file || "(caminho ausente)";
				return {
					id: b.id,
					toolName: b.toolName,
					file,
					basename,
					summary: b.output.trim().slice(0, 160),
				};
			});
	}, [blocks]);

	return (
		<div className="changes-panel">
			<div className="changes-panel-head">
				<span className="inspector-description">{changes.length === 1 ? "1 operação em arquivo" : `${changes.length} operações em arquivos`}</span>
				{onOpenReview ? (
					<button className="btn btn--primary btn--sm" type="button" onClick={onOpenReview}>
						<span>Abrir revisão</span>
						<ArrowRight size={12} />
					</button>
				) : null}
			</div>
			{changes.length === 0 ? (
				<p className="inspector-empty">Nenhuma escrita ou edição nesta conversa ainda.</p>
			) : (
				<ul className="changes-list">
					{changes.map((change) => (
						<li key={change.id} className="changes-item">
							<button
								type="button"
								className="changes-item-btn"
								onClick={onOpenReview}
								title={change.file || "Abrir revisão"}
							>
								<div className="changes-item-top">
									<FileDiff size={13} />
									<span className="changes-basename">{change.basename}</span>
									<span className={`changes-badge changes-badge--${change.toolName}`}>{change.toolName === "write" ? "Escrita" : "Edição"}</span>
								</div>
								{change.file && change.file !== change.basename ? (
									<span className="mono changes-file">{change.file}</span>
								) : null}
							</button>
						</li>
					))}
				</ul>
			)}
		</div>
	);
}
