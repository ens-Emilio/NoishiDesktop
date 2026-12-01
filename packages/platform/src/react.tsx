import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { NoishiBridge } from "@noishi/rpc-bridge";
import { getPlatformBridge, resolveDefaultBridge, setPlatformBridge } from "./index.js";

const PlatformContext = createContext<NoishiBridge | null>(null);

export function PlatformProvider({ bridge, children }: { bridge?: NoishiBridge; children: ReactNode }): JSX.Element {
	const value = useMemo(() => {
		const resolved = bridge ?? resolveDefaultBridge();
		setPlatformBridge(resolved);
		return resolved;
	}, [bridge]);
	return <PlatformContext.Provider value={value}>{children}</PlatformContext.Provider>;
}

export function usePlatform(): NoishiBridge {
	const ctx = useContext(PlatformContext);
	return ctx ?? getPlatformBridge();
}