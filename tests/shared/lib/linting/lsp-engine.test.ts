import { expect, it, vi } from "vitest";

let changed = (_id: string) => undefined as void;
const launch = vi.hoisted(() => vi.fn());

vi.mock("@/shared/lib/extensions", () => ({
	activeExtensionRoot: async () => "/extension",
	onExtensionChanged: (listener: typeof changed) => {
		changed = listener;
	},
	providerFor: () => ({ launch }),
}));

const { lspEngine } = await import("@/shared/lib/linting/engines/lsp/engine");

const newEngine = () =>
	lspEngine({ extensionId: "x", source: "sonarlint", firstResultTimeoutMs: 1_000, resultTimeoutMs: 1_000 });
const request = { filePath: "/p/a.ts", content: "", projectPath: "/p" };

it("tries again after the extension couldn't be started once", async () => {
	const engine = newEngine();
	launch.mockRejectedValueOnce(new Error("busy")).mockResolvedValueOnce(null);

	await expect(engine.run(request)).rejects.toThrow("busy");

	expect(await engine.run(request)).toBeNull();
});

it("drops a failed start quietly when the extension changes", async () => {
	const stray = vi.fn();
	process.on("unhandledRejection", stray);
	const engine = newEngine();
	let fail = (_error: Error) => undefined as void;
	launch.mockReturnValueOnce(new Promise((_resolve, reject) => (fail = reject)));
	const running = engine.run(request).catch(() => undefined);
	await vi.waitFor(() => expect(launch).toHaveBeenCalled());

	changed("x");
	fail(new Error("removed"));
	await running;
	await new Promise((resolve) => setTimeout(resolve, 10));
	process.off("unhandledRejection", stray);

	expect(stray).not.toHaveBeenCalled();
});
