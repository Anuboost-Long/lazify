import { describe, expect, it } from "vitest";

import { atlasLaunchExtras } from "@/features/code-atlas/lib/atlas-launch";

const address = { url: "http://127.0.0.1:5123/mcp", token: "t0ken" };

describe("atlasLaunchExtras", () => {
	it("gives Claude the server on its command line and the token only in the environment", () => {
		const extras = atlasLaunchExtras("claude", address);
		expect(extras?.args[0]).toBe("--mcp-config");
		expect(JSON.parse(extras?.args[1] ?? "")).toEqual({
			mcpServers: {
				"lazify-atlas": {
					type: "http",
					url: "http://127.0.0.1:5123/mcp",
					headers: { Authorization: "Bearer ${LAZIFY_ATLAS_TOKEN}" },
				},
			},
		});
		expect(extras?.env).toEqual({ LAZIFY_ATLAS_TOKEN: "t0ken" });
		expect(extras?.args.join(" ")).not.toContain("t0ken");
	});

	it("gives Codex config overrides that read the token from the environment", () => {
		const extras = atlasLaunchExtras("codex", address);
		expect(extras?.args).toEqual([
			"-c",
			'mcp_servers.lazify-atlas.url="http://127.0.0.1:5123/mcp"',
			"-c",
			'mcp_servers.lazify-atlas.bearer_token_env_var="LAZIFY_ATLAS_TOKEN"',
		]);
		expect(extras?.env).toEqual({ LAZIFY_ATLAS_TOKEN: "t0ken" });
	});

	it("adds nothing for other agents", () => {
		expect(atlasLaunchExtras("gemini", address)).toBeNull();
	});
});
