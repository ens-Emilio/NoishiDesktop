import type { ReactNode } from "react";
import { Panel, PanelGroup, PanelResizeHandle } from "react-resizable-panels";

type WorkspaceShellProps = {
	primary: ReactNode;
	secondary: ReactNode;
	showSecondary: boolean;
};

export function WorkspaceShell({ primary, secondary, showSecondary }: WorkspaceShellProps): JSX.Element {
	return (
		<PanelGroup direction="horizontal" className="workspace-shell">
			<Panel order={1} defaultSize={68} minSize={52} className="workspace-panel workspace-panel--main">
				{primary}
			</Panel>
			{showSecondary ? (
				<>
					<PanelResizeHandle className="workspace-split" aria-label="Redimensionar painel de inspeção" />
					<Panel order={2} defaultSize={32} minSize={26} maxSize={48} className="workspace-panel workspace-panel--side">
						{secondary}
					</Panel>
				</>
			) : null}
		</PanelGroup>
	);
}
