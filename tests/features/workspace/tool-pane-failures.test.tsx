// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { HealthPane } from "@/features/workspace/components/HealthPane";
import { NodeVersionPane } from "@/features/workspace/components/NodeVersionPane";
import { PackageVersionPane } from "@/features/workspace/components/PackageVersionPane";
import { ProjectCodeActions } from "@/features/workspace/components/ProjectCodeActions";
import { FixPhaseModal } from "@/features/workspace/components/sonar-scan/FixPhaseModal";
import type { ScanFileFindings } from "@/shared/lib/linting";
import { useCodeQualityActions } from "@/shared/ui/code/diagnostics/quality-actions";

vi.mock("react-i18next", async (importOriginal) => ({
	...(await importOriginal<typeof import("react-i18next")>()),
	useTranslation: () => ({ t: (key: string) => key, i18n: { resolvedLanguage: "en", language: "en" } }),
}));

vi.mock("react-router-dom", () => ({ useNavigate: () => () => {} }));

vi.mock("@/shared/hooks/use-interface-settings", () => ({
	useInterfaceSettings: () => ({ showTooltips: false, openAgentAfterSend: false }),
}));

vi.mock("@/features/agents/components/send-to-agent", () => ({ SendToAgentDialog: () => null }));
vi.mock("@/features/agents/hooks/agent-terminals", () => ({
	useAgentTerminals: () => ({ availableAgents: [] }),
	useRevealAgentRun: () => () => {},
}));

const noVulnerabilities = {
	vulnerabilities: {},
	metadata: { vulnerabilities: { info: 0, low: 0, moderate: 0, high: 0, critical: 0, total: 0 } },
};

function setBridge(bridge: Record<string, unknown>) {
	Object.defineProperty(globalThis, "lazify", { configurable: true, value: bridge });
}

beforeEach(() => {
	globalThis.requestAnimationFrame ??= (callback) => globalThis.setTimeout(callback, 0) as unknown as number;
	globalThis.cancelAnimationFrame ??= (id) => globalThis.clearTimeout(id);
});

afterEach(() => {
	cleanup();
	Reflect.deleteProperty(globalThis, "lazify");
});

describe("HealthPane when npm cannot answer", () => {
	it("calls nothing healthy, up to date or clean", async () => {
		setBridge({
			getNpmOutdated: vi.fn().mockResolvedValue({ packages: {}, error: "offline: outdated" }),
			getNpmAudit: vi.fn().mockResolvedValue({ ...noVulnerabilities, error: "offline: audit" }),
		});
		render(<HealthPane projectPath="/work/a" />);

		expect(await screen.findByText("offline: outdated")).toBeTruthy();
		expect(screen.getByText("health_pane.score_unknown")).toBeTruthy();
		expect(screen.queryByText("health_pane.outdated_none")).toBeNull();
		expect(screen.queryByText("health_pane.audit_clean")).toBeNull();

		fireEvent.click(screen.getByRole("button", { name: /health_pane\.audit_title/ }));
		expect(await screen.findByText("offline: audit")).toBeTruthy();
		expect(screen.queryByText("health_pane.audit_clean")).toBeNull();
	});

	it("does not keep loading after the call itself fails", async () => {
		setBridge({
			getNpmOutdated: vi.fn().mockRejectedValue(new Error("npm is missing")),
			getNpmAudit: vi.fn().mockRejectedValue(new Error("npm is missing")),
		});
		render(<HealthPane projectPath="/work/a" />);

		expect(await screen.findByText("npm is missing")).toBeTruthy();
		await waitFor(() => expect(screen.queryByText("health_pane.loading")).toBeNull());
	});

	it("is still healthy when both checks pass", async () => {
		setBridge({
			getNpmOutdated: vi.fn().mockResolvedValue({ packages: {} }),
			getNpmAudit: vi.fn().mockResolvedValue(noVulnerabilities),
		});
		render(<HealthPane projectPath="/work/a" />);

		expect(await screen.findByText("health_pane.score_healthy")).toBeTruthy();
	});
});

describe("tool panes when a call fails", () => {
	it("says why the Node versions could not be read", async () => {
		setBridge({ nvmListVersions: vi.fn().mockRejectedValue(new Error("shell did not start")) });
		render(<NodeVersionPane projectPath="/work/a" pinnedVersion={null} onVersionChange={() => {}} />);

		expect(await screen.findByText("shell did not start")).toBeTruthy();
	});

	it("reads the reason out of a Chain error, which is a plain object", async () => {
		setBridge({ nvmListVersions: vi.fn().mockRejectedValue({ code: "UNKNOWN", message: "spawn refused" }) });
		render(<NodeVersionPane projectPath="/work/a" pinnedVersion={null} onVersionChange={() => {}} />);

		expect(await screen.findByText("spawn refused")).toBeTruthy();
	});

	it("says why the package check failed", async () => {
		setBridge({ matchPackageVersions: vi.fn().mockRejectedValue(new Error("registry timed out")) });
		render(<PackageVersionPane projectPath="/work/a" />);
		fireEvent.click(screen.getByRole("button", { name: "package_doctor.run_doctor" }));

		expect(await screen.findByText("registry timed out")).toBeTruthy();
	});

	it("says why the package fix failed", async () => {
		setBridge({
			matchPackageVersions: vi.fn().mockResolvedValue({
				anchorPackage: "react",
				anchorVersion: "19",
				packages: [],
				unresolved: [],
				installPlan: ["react@19"],
			}),
			fixProjectPackageVersions: vi.fn().mockRejectedValue(new Error("install crashed")),
		});
		render(<PackageVersionPane projectPath="/work/a" />);
		fireEvent.click(screen.getByRole("button", { name: "package_doctor.run_doctor" }));
		fireEvent.click(await screen.findByRole("button", { name: "package_doctor.apply_fix" }));

		expect(await screen.findByText("install crashed")).toBeTruthy();
	});
});

describe("tasks made from findings", () => {
	const files = [{ path: "a.ts", findings: [] }] as unknown as ScanFileFindings[];

	it.each([
		["rejects", vi.fn().mockRejectedValue(new Error("disk is full"))],
		["makes nothing", vi.fn().mockResolvedValue([])],
	])("does not claim phase tasks were created when the call %s", async (_case, createPhaseTasks) => {
		setBridge({ createPhaseTasks });
		const onCreated = vi.fn();
		const onClose = vi.fn();
		render(<FixPhaseModal open projectPath="/work/a" files={files} onCreated={onCreated} onClose={onClose} />);
		fireEvent.click(screen.getByRole("button", { name: "sonar_scan.create_tasks" }));

		expect(await screen.findByRole("alert")).toBeTruthy();
		expect(onCreated).not.toHaveBeenCalled();
		expect(onClose).not.toHaveBeenCalled();
	});

	it("says so when a fix task could not be created", async () => {
		setBridge({ createFixTask: vi.fn().mockRejectedValue(new Error("disk is full")) });

		function CreateTask() {
			const actions = useCodeQualityActions();
			return (
				<button type="button" onClick={() => actions?.createTask?.([])}>
					create
				</button>
			);
		}

		render(
			<ProjectCodeActions projectPath="/work/a">
				<CreateTask />
			</ProjectCodeActions>,
		);
		fireEvent.click(screen.getByRole("button", { name: "create" }));

		expect((await screen.findByRole("alert")).textContent).toContain("disk is full");
	});
});
