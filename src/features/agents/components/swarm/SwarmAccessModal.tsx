import clsx from "clsx";
import { useState, type ReactNode } from "react";

import type { SyncedWorkspaceProject } from "@/shared/types/lazify";
import { OverlineText, SectionTitle } from "@/shared/typography";
import UiIcon from "@/shared/ui/icons/UiIcon";
import { SegmentedTabs } from "@/shared/ui/SegmentedTabs";

import { setProjectAllowed } from "../../lib/swarm/swarm-approval";
import { startSwarmServer, stopSwarmServer, type SwarmServerState } from "../../lib/swarm/swarm-server";
import { useModalHeight } from "../monitor/use-modal-height";
import { AllowedProjects } from "./AllowedProjects";
import { SwarmActivity } from "./SwarmActivity";
import { SwarmConnect } from "./SwarmConnect";

type Tab = "lead" | "allowed" | "activity" | "connect";

export function SwarmAccessModal({
	server,
	projects,
	allowed,
	leadForm,
	onClose,
}: Readonly<{
	server: SwarmServerState;
	projects: SyncedWorkspaceProject[];
	allowed: readonly string[];
	leadForm: ReactNode;
	onClose: () => void;
}>) {
	const [tab, setTab] = useState<Tab>("lead");
	const running = server.status === "running";
	const busy = server.status === "starting" || server.status === "stopping";
	const allowedCount = projects.filter((project) => allowed.includes(project.projectPath)).length;
	const { bodyRef, headerRef, height } = useModalHeight(true, [
		tab,
		running,
		projects.length,
		allowedCount,
		server.calls.length,
		leadForm,
	]);

	return (
		<div
			className={clsx(
				"flex max-h-[min(46rem,90vh)] w-[600px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden",
				"rounded-2xl border border-border bg-soft shadow-panel",
				"motion-safe:transition-[height] motion-safe:duration-240 motion-safe:ease-[cubic-bezier(0.16,1,0.3,1)]",
				"motion-reduce:transition-none",
			)}
			style={height === null ? undefined : { height }}
		>
			<header ref={headerRef} className="flex shrink-0 flex-col gap-4 border-b border-border px-6 pb-4 pt-5">
				<div className="flex items-start justify-between gap-4">
					<div className="min-w-0">
						<OverlineText className="text-muted">Live Monitor</OverlineText>
						<SectionTitle className="mt-1 text-2xl">Swarm access</SectionTitle>
					</div>
					<button
						type="button"
						onClick={onClose}
						aria-label="Close"
						className={clsx(
							"shrink-0 rounded-lg border border-border bg-bg p-2 text-muted transition-colors",
							"hover:border-accent/30 hover:text-text focus-visible:outline-2 focus-visible:outline-accent",
						)}
					>
						<UiIcon name="xmark" className="h-4 w-4" />
					</button>
				</div>

				<div className="flex items-center gap-4">
					<p className="min-w-0 flex-1 text-xs leading-relaxed text-muted">
						Lets a coding agent start a swarm here, follow its workers and read what they wrote. You approve every start
						and every message.
					</p>
					<div className="flex shrink-0 items-center gap-3">
						<span className="flex items-center gap-1.5 text-xs text-muted">
							<span aria-hidden className={clsx("h-1.5 w-1.5 rounded-full", running ? "bg-success" : "bg-muted/50")} />
							{running ? "On" : "Off"}
						</span>
						<button
							type="button"
							disabled={busy}
							onClick={() => void (running ? stopSwarmServer() : startSwarmServer())}
							className={clsx(
								"min-h-9 rounded-lg px-3.5 text-xs font-semibold transition-colors disabled:opacity-50",
								"focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
								running
									? "border border-border text-text hover:bg-text/5"
									: "bg-accent text-white hover:bg-accentHover",
							)}
						>
							{running ? "Stop" : "Start"}
						</button>
					</div>
				</div>
				{server.error !== null && !running ? (
					<p className="text-xs text-error">Swarm access didn't start. {server.error}</p>
				) : null}

				<SegmentedTabs
					tabs={[
						{ id: "lead", label: "Lead", icon: "network" },
						{ id: "allowed", label: "Allowed", icon: "shield-check", badge: allowedCount || undefined },
						{ id: "activity", label: "Activity", icon: "activity", badge: server.calls.length || undefined },
						{ id: "connect", label: "Connect", icon: "key" },
					]}
					active={tab}
					onSelect={setTab}
				/>
			</header>

			<div ref={bodyRef} className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
				<div key={tab} className="motion-safe:animate-monitorStageIn motion-reduce:animate-none">
					{tab === "lead" ? (
						running ? (
							leadForm
						) : (
							<p className="text-xs text-muted">Start swarm access to launch a lead.</p>
						)
					) : null}
					{tab === "allowed" ? (
						<AllowedProjects projects={projects} allowed={allowed} onChange={setProjectAllowed} />
					) : null}
					{tab === "activity" ? <SwarmActivity calls={server.calls} /> : null}
					{tab === "connect" ? <SwarmConnect running={running} /> : null}
				</div>
			</div>
		</div>
	);
}
