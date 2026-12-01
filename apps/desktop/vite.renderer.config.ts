import react from "@vitejs/plugin-react";
import { resolve } from "node:path";
import { defineConfig } from "vite";

export default defineConfig({
	root: "src/renderer",
	plugins: [react()],
	resolve: {
		alias: {
			"@noishi/rpc-bridge": resolve("../../packages/rpc-bridge/src/index.ts"),
			"@noishi/noishi-sdk": resolve("../../packages/noishi-sdk/src/index.ts"),
			"@noishi/platform/react": resolve("../../packages/platform/src/react.tsx"),
			"@noishi/platform": resolve("../../packages/platform/src/index.ts"),
			"@noishi/platform-tauri": resolve("../../packages/platform-tauri/src/index.ts"),
		},
	},
	build: {
		outDir: resolve("out/renderer"),
		emptyOutDir: true,
		rollupOptions: {
			input: resolve("src/renderer/index.html"),
		},
	},
});