import clsx from "clsx";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { CopyButton } from "@/shared/ui/CopyButton";
import { Switch } from "@/shared/ui/Switch";

import { agentServerState, startAtlasServer, stopAtlasServer, subscribeAgentServer } from "../lib/atlas-agent-server";
import { atlasTools } from "../lib/atlas-agent-tools";
import { atlasSession, setAgentsMayEdit, subscribeAtlasSession } from "../lib/atlas-session";

const T = translation.CodeAtlas;

const OUTCOME_CLASS = { done: "text-success", refused: "text-warning", failed: "text-error" } as const;
const OUTCOME_LABELS = { done: T.AgentDone, refused: T.AgentRefused, failed: T.AgentFailed } as const;

const time = (at: number) =>
	new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });

/**
 * Lets a coding agent read the map on screen, the way Mneme lets one read its
 * workspace: a local server only this machine can reach, behind a token, with
 * edits off until the user allows them and every call listed here.
 */
export function AgentAccess() {
	const { t } = useTranslation();
	const server = useSyncExternalStore(subscribeAgentServer, agentServerState);
	const session = useSyncExternalStore(subscribeAtlasSession, atlasSession);
	const [open, setOpen] = useState(false);
	const root = useRef<HTMLDivElement>(null);
	const running = server.status === "running";
	const command = server.url ? `claude mcp add --transport http lazify-atlas "${server.url}"` : "";

	useEffect(() => {
		if (!open) return;
		const close = (event: PointerEvent | KeyboardEvent) => {
			if (event instanceof KeyboardEvent ? event.key === "Escape" : !root.current?.contains(event.target as Node))
				setOpen(false);
		};
		globalThis.addEventListener("pointerdown", close);
		globalThis.addEventListener("keydown", close);
		return () => {
			globalThis.removeEventListener("pointerdown", close);
			globalThis.removeEventListener("keydown", close);
		};
	}, [open]);

	return (
		<div ref={root} className="relative">
			<button
				type="button"
				aria-expanded={open}
				aria-haspopup="true"
				onClick={() => setOpen((shown) => !shown)}
				className={clsx(
					"flex h-7 items-center gap-1.5 rounded-full border border-border bg-soft px-2.5 text-xs text-text",
					"transition-colors hover:border-accent/50 focus-visible:outline-2 focus-visible:outline-accent",
				)}
			>
				<span aria-hidden className={clsx("h-1.5 w-1.5 rounded-full", running ? "bg-success" : "bg-muted/50")} />
				{t(T.AgentTools)}
			</button>

			{open ? (
				<div className="absolute right-0 top-9 z-40 flex w-96 flex-col gap-3 rounded-xl border border-border bg-soft p-4 shadow-panel">
					<div>
						<p className="text-sm font-semibold text-text">{t(T.AgentTools)}</p>
						<p className="mt-1 text-xs leading-relaxed text-muted">
							{t(T.AgentToolsHint, { count: atlasTools.length })}
						</p>
						{running ? <p className="mt-1.5 text-xs leading-relaxed text-muted">{t(T.AgentToolsAuto)}</p> : null}
					</div>

					<button
						type="button"
						disabled={server.status === "starting"}
						onClick={() => void (running ? stopAtlasServer() : startAtlasServer())}
						className={clsx(
							"rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50",
							"focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
							running ? "border border-border text-text hover:bg-text/5" : "bg-accent text-white hover:bg-accentHover",
						)}
					>
						{t(running ? T.StopAgentTools : T.StartAgentTools)}
					</button>
					{server.error !== null && !running ? (
						<p className="text-xs text-error">{t(T.AgentToolsFailed, { error: server.error })}</p>
					) : null}

					{server.url ? (
						<div className="flex flex-col gap-2 border-t border-border pt-3">
							<p className="text-[11px] font-semibold uppercase tracking-wide text-muted">{t(T.ConnectClaude)}</p>
							<div className="flex items-start gap-2">
								<code className="min-w-0 flex-1 break-all rounded-md bg-bg px-2 py-1.5 font-mono text-[11px] text-text">
									{command}
								</code>
								<CopyButton value={command} label={t(T.Copy)} copiedLabel={t(T.Copied)} />
							</div>
							<p className="text-[11px] font-semibold uppercase tracking-wide text-muted">{t(T.ConnectOther)}</p>
							<div className="flex items-start gap-2">
								<code className="min-w-0 flex-1 break-all rounded-md bg-bg px-2 py-1.5 font-mono text-[11px] text-text">
									{server.url}
								</code>
								<CopyButton value={server.url} label={t(T.Copy)} copiedLabel={t(T.Copied)} />
							</div>
						</div>
					) : null}

					<div className="flex items-center gap-3 border-t border-border pt-3">
						<div className="min-w-0 flex-1">
							<p className="text-xs font-medium text-text">{t(T.AgentsMayEdit)}</p>
							<p className="text-[11px] text-muted">{t(T.AgentsMayEditHint)}</p>
						</div>
						<Switch checked={session.agentsMayEdit} label={t(T.AgentsMayEdit)} onChange={setAgentsMayEdit} />
					</div>

					{server.calls.length ? (
						<div className="border-t border-border pt-3">
							<p className="pb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">
								{t(T.AgentActivity)}
							</p>
							<ul className="flex max-h-40 flex-col gap-1 overflow-y-auto">
								{server.calls.map((call) => (
									<li key={`${call.at}:${call.tool}`} className="flex items-baseline gap-2 text-[11px]">
										<span className="tabular-nums text-muted">{time(call.at)}</span>
										<span className="min-w-0 flex-1 truncate font-mono text-text">{call.tool}</span>
										<span className={OUTCOME_CLASS[call.outcome]} title={call.detail}>
											{t(OUTCOME_LABELS[call.outcome])}
										</span>
									</li>
								))}
							</ul>
						</div>
					) : null}
				</div>
			) : null}
		</div>
	);
}
