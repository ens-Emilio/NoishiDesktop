import { useMemo } from "react";
import { ChevronRight, Terminal, Wrench } from "lucide-react";
import type { ChatBlock } from "../stores/sessionStore.js";

const TOOL_LABELS: Record<string, string> = {
	read: "Leitura",
	write: "Escrita",
	edit: "Edição",
	bash: "Shell",
	glob: "Glob",
	grep: "Grep",
	ls: "Listagem",
	web_search: "Web",
	web_fetch: "Fetch",
	task: "Tarefa",
	todo: "Todo",
};

type Props = {
	blocks: ChatBlock[];
	isStreaming: boolean;
};

export function ActivityTimeline({ blocks, isStreaming }: Props): JSX.Element | null {
	const toolBlocks = useMemo(() => blocks.filter((b) => b.kind === "tool"), [blocks]);

	return (
		<div className="activity-timeline">
			<p className="inspector-description" role="status">
				{isStreaming ? "Agente em execução" : "Ações de ferramentas nesta conversa"}
			</p>
			{toolBlocks.length === 0 ? <p className="inspector-empty">As ações do agente aparecem aqui.</p> : null}
			<ol className="activity-timeline-list">
				{toolBlocks.map((block, index) => (
					<li key={block.id} className={block.streaming ? "is-live" : undefined}>
						<details className={`activity-item${block.streaming ? " streaming-shimmer" : ""}`}>
							<summary>
								<ChevronRight size={13} className="activity-chevron" />
								{block.toolName === "bash" ? <Terminal size={12} /> : <Wrench size={12} />}
								<span className="grow">
									{index + 1}. {TOOL_LABELS[block.toolName] ?? block.toolName}
								</span>
								{block.streaming ? <small className="activity-live">ativo</small> : null}
							</summary>
							{block.args.trim() ? <pre className="activity-args">{block.args.trim()}</pre> : null}
							{block.output.trim() ? <pre className="activity-output">{block.output.trim()}</pre> : null}
							{!block.args.trim() && !block.output.trim() ? <p className="inspector-empty">Sem detalhes registrados.</p> : null}
						</details>
					</li>
				))}
			</ol>
		</div>
	);
}
