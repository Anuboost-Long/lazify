import { ArrowUp } from "iconoir-react";
import { useEffect, useRef, useState } from "react";

import { errorMessage } from "@/platform/error-message";
import { DEFAULT_ACCOUNT_ID, type AgentAccount } from "@/shared/lib/agents/accounts-store";
import type { AgentDescriptor } from "@/shared/lib/agents/agent-registry";
import type { NewConversation as StartInput } from "@/shared/lib/agents/chat/contract";
import { CaptionText, SectionTitle } from "@/shared/typography";
import { SelectInput } from "@/shared/ui/form/SelectInput";
import { IconButton } from "@/shared/ui/IconButton";
import UiIcon from "@/shared/ui/icons/UiIcon";
import { LabelButton } from "@/shared/ui/LabelButton";
import { Tooltip } from "@/shared/ui/Tooltip";

import { useLabels } from "./labels";

type Props = {
	projects: readonly { projectName: string; projectPath: string }[];
	projectPath: string;
	agents: readonly AgentDescriptor[];
	onProjectChange: (path: string) => void;
	onStart: (input: StartInput) => Promise<unknown>;
	/** Missing on the landing screen, where there is no conversation to go back to. */
	onCancel?: () => void;
};

const preference = "lazify.chat.lastAgent";
function lastAgent() {
	try {
		return localStorage.getItem(preference);
	} catch {
		return null;
	}
}

export function NewConversation({
	projects,
	projectPath,
	agents,
	onProjectChange,
	onStart,
	onCancel,
}: Readonly<Props>) {
	const l = useLabels();
	const [message, setMessage] = useState("");
	const [agentId, setAgentId] = useState(lastAgent);
	const [accounts, setAccounts] = useState<AgentAccount[]>();
	const [accountId, setAccountId] = useState(DEFAULT_ACCOUNT_ID);
	const [accountError, setAccountError] = useState(false);
	const [attempt, setAttempt] = useState(0);
	const [error, setError] = useState("");
	const [starting, setStarting] = useState(false);
	const input = useRef<HTMLTextAreaElement>(null);
	const pending = useRef(false);
	const project = projects.find((p) => p.projectPath === projectPath);
	const choices = agents.filter((a) => !a.custom && (a.id === "claude" || a.id === "codex"));
	const agent = choices.find((a) => a.id === agentId && a.available) ?? choices.find((a) => a.available) ?? choices[0];
	const heading = l.heading.replace("{project}", () => project?.projectName ?? l.project);
	const placeholder = l.ask.replace("{project}", () => project?.projectName ?? l.project);

	const suggestions = [
		["journal-page", l.explain],
		["git-branch", l.review],
		["bug", l.fix],
	] as const;
	const typedOwnMessage = !!message.trim() && !suggestions.some(([, prompt]) => prompt === message);

	useEffect(() => {
		let stale = false;
		async function load() {
			try {
				const stored = await globalThis.lazify.listAgentAccounts();
				if (stale) return;
				setAccounts(stored.accounts);
				setAccountId(stored.accounts.some((a) => a.id === stored.activeId) ? stored.activeId : DEFAULT_ACCOUNT_ID);
			} catch {
				if (!stale) setAccountError(true);
			}
		}
		void load();
		return () => {
			stale = true;
		};
	}, [attempt]);

	const ready = !!project && agent?.available && !!accounts && !!message.trim() && !starting;
	async function start() {
		if (!ready || pending.current) return;
		pending.current = true;
		setStarting(true);
		setError("");
		try {
			await onStart({ projectPath, agentId: agent.id, accountId, firstMessage: message });
			try {
				localStorage.setItem(preference, agent.id);
			} catch {
				return;
			}
		} catch (reason) {
			setError(errorMessage(reason, (typeof reason === "string" && reason) || l.startError));
		} finally {
			pending.current = false;
			setStarting(false);
		}
	}

	return (
		<div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-4">
			<div className="m-auto w-full max-w-2xl [&_button:focus-visible]:outline-2 [&_button:focus-visible]:outline-accent motion-reduce:[&_button]:transition-none">
				<div className="relative mb-5">
					<SectionTitle as="h2" className="pr-12 [overflow-wrap:anywhere]">
						{heading}
					</SectionTitle>
					<p className="mt-2 text-sm text-muted">{l.intro}</p>
					{onCancel && (
						<IconButton
							className="absolute right-0 top-0"
							icon="xmark"
							title={l.cancel}
							disabled={starting}
							onClick={onCancel}
						/>
					)}
				</div>
				<div className="rounded-xl border border-border bg-soft/50 p-2 focus-within:border-accent/60 focus-within:ring-2 focus-within:ring-accentSoft">
					<textarea
						ref={input}
						autoFocus
						rows={4}
						className="block w-full p-2 [overflow-wrap:anywhere] resize-none bg-transparent text-sm leading-relaxed text-text outline-none"
						placeholder={placeholder}
						aria-label={placeholder}
						value={message}
						readOnly={starting}
						onChange={(e) => setMessage(e.target.value)}
						onKeyDown={(e) => {
							if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return;
							e.preventDefault();
							if (!e.repeat) void start();
						}}
					/>
					<div className="mt-2 flex items-center gap-1">
						<SelectInput
							variant="bare"
							className="w-fit! max-w-[36%]"
							aria-label={l.project}
							title={projectPath}
							placeholder={l.project}
							value={project?.projectPath ?? ""}
							disabled={starting}
							onChange={onProjectChange}
							options={projects.map((p) => ({
								value: p.projectPath,
								label: projects.some(
									(other) => other.projectName === p.projectName && other.projectPath !== p.projectPath,
								)
									? p.projectPath
									: p.projectName,
							}))}
						/>
						<SelectInput
							variant="bare"
							className="w-fit! max-w-[28%]"
							aria-label={l.agent}
							value={agent?.id ?? ""}
							disabled={starting}
							onChange={setAgentId}
							options={choices.map((a) => ({
								value: a.id,
								label: a.available ? a.label : `${a.label} · ${l.unavailable}`,
								disabled: !a.available,
							}))}
						/>
						<SelectInput
							variant="bare"
							className="w-fit! max-w-[28%]"
							aria-label={l.account}
							value={accountId}
							disabled={starting || !accounts}
							onChange={setAccountId}
							options={[
								{ value: DEFAULT_ACCOUNT_ID, label: l.defaultAccount },
								...(accounts ?? []).map((a) => ({ value: a.id, label: a.label })),
							]}
						/>
						<div className="ml-auto shrink-0">
							<Tooltip content={starting ? l.starting : l.start}>
								<button
									type="button"
									className="grid size-8 any-pointer-coarse:size-11 shrink-0 place-items-center rounded-full bg-accent text-white hover:bg-accentHover disabled:opacity-40"
									aria-label={starting ? l.starting : undefined}
									disabled={!ready}
									onClick={start}
								>
									<ArrowUp aria-hidden="true" className="size-5" />
									{!starting && <span className="sr-only">{l.start}</span>}
								</button>
							</Tooltip>
						</div>
					</div>
				</div>
				<CaptionText className="mt-2 px-2">{starting ? l.starting : l.hint}</CaptionText>
				{accountError && (
					<div role="alert" className="mt-2 flex items-center gap-2 text-sm text-error">
						{l.accountError}
						<LabelButton
							label={l.retry}
							onClick={() => {
								setAccountError(false);
								setAttempt((n) => n + 1);
							}}
						/>
					</div>
				)}
				{error && (
					<p role="alert" className="mt-2 break-words text-sm text-error">
						{error}
					</p>
				)}
				<div className="mt-4 divide-y divide-border/60">
					{suggestions.map(([icon, prompt]) => (
						<button
							key={icon}
							type="button"
							disabled={starting || typedOwnMessage}
							className="flex w-full items-center gap-3 px-2 py-3 text-left text-sm text-text enabled:hover:bg-soft disabled:opacity-40"
							onClick={() => {
								setMessage(prompt);
								input.current?.focus();
							}}
						>
							<UiIcon name={icon} className="size-4 shrink-0 text-muted" />
							{prompt}
						</button>
					))}
				</div>
			</div>
		</div>
	);
}
