import clsx from "clsx";
import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";

import { Logo } from "@/assets/logo";
import { translation } from "@/i18n/translation";
import { createVoiceRecorder } from "@/platform/speech";
import { useShortcut } from "@/shared/hooks/use-shortcuts";
import type { SyncedWorkspaceProject } from "@/shared/types/lazify";
import { ContextMenu } from "@/shared/ui/ContextMenu";
import { fieldChromeClassName, TextInput } from "@/shared/ui/form/FormInput";
import { IconButton } from "@/shared/ui/IconButton";
import UiIcon from "@/shared/ui/icons/UiIcon";

import { useMonitorPanels } from "../../hooks/use-monitor-panels";
import { useVoiceInput } from "../../hooks/use-voice-input";
import { sendWorkerInput } from "../../lib/swarm/swarm-input";
import {
	isCurrentLeader,
	leadershipVersion,
	liveLeaders,
	subscribeLeadership,
	type Leader,
} from "../../lib/swarm/swarm-leaders";
import { AgentGlyph } from "../AgentGlyph";
import { useDock, PILL_WIDTH, type Dock } from "./use-dock";
import { useHandsFree } from "./use-hands-free";
import { useStartAssistant } from "./use-start-assistant";
import { useNoticeText } from "./VoiceNotice";

const SHOWN_KEY = "lazify.assistant-shown";
const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

export async function sendToAssistant(leader: Leader, text: string) {
	if (!isCurrentLeader(leader)) return "assistant-missing";
	return (await sendWorkerInput(leader.runId, text.trim(), false, () => isCurrentLeader(leader)))
		? "sent"
		: "assistant-missing";
}

function PillFrame({
	dock,
	recording = false,
	notice,
	onHide,
	children,
}: Readonly<{ dock: Dock; recording?: boolean; notice?: ReactNode; onHide: () => void; children: ReactNode }>) {
	const { t } = useTranslation();
	return (
		<section
			aria-label="AI assistant"
			className="fixed z-40"
			style={{ left: dock.position.x, top: dock.position.y, width: PILL_WIDTH }}
		>
			{notice ? (
				<p
					role="alert"
					className="absolute bottom-full left-0 mb-2 max-w-full rounded-lg border border-border bg-soft px-3 py-1.5 text-xs text-error"
				>
					{notice}
				</p>
			) : null}
			<div
				className={clsx(
					"flex items-center gap-1.5 rounded-2xl border bg-soft p-1.5 shadow-panel",
					recording ? "border-error/60" : "border-border",
				)}
			>
				<button
					type="button"
					aria-label={t(translation.Agents.AssistantMove)}
					{...dock.handleProps}
					className={clsx(
						"flex size-9 shrink-0 cursor-grab touch-none select-none items-center justify-center rounded-xl",
						"hover:bg-text/5 active:cursor-grabbing",
						recording && "motion-safe:animate-pulse",
						FOCUS,
					)}
				>
					<Logo size={20} />
				</button>
				{children}
				<IconButton
					icon="minus"
					className="size-9 shrink-0 rounded-xl"
					aria-label={t(translation.Agents.AssistantHide)}
					onClick={onHide}
				/>
			</div>
		</section>
	);
}

function LivePill({
	leader,
	dock,
	focusSignal,
	onHide,
}: Readonly<{ leader: Leader; dock: Dock; focusSignal: number; onHide: () => void }>) {
	const { t } = useTranslation();
	const [listening, setListening] = useState(false);
	const [draft, setDraft] = useState("");
	const [typedFailed, setTypedFailed] = useState(false);
	const inputRef = useRef<HTMLInputElement>(null);
	const voiceRef = useRef<ReturnType<typeof useVoiceInput> | null>(null);
	const voice = useVoiceInput({
		recorder: () =>
			createVoiceRecorder({
				onSpeechEnd: (heard) => (heard ? voiceRef.current?.release() : voiceRef.current?.discard()),
			}),
		send: (text) => sendToAssistant(leader, text),
	});
	voiceRef.current = voice;
	const { state, discard } = voice;
	useHandsFree(voice, listening, () => setListening(false));

	useEffect(() => {
		if (focusSignal > 0) inputRef.current?.focus();
	}, [focusSignal]);

	useEffect(() => {
		if (listening || state.phase !== "review") return;
		setDraft(state.text);
		discard();
	}, [listening, state, discard]);

	const toggleMic = () => {
		if (listening && state.phase === "recording") discard();
		else if (state.phase === "failed" || state.phase === "sent") discard();
		setTypedFailed(false);
		setListening(!listening);
	};
	useShortcut("mute-assistant", toggleMic);

	const submit = async (event: FormEvent) => {
		event.preventDefault();
		if (!draft.trim()) return;
		const result = await sendToAssistant(leader, draft);
		setTypedFailed(result !== "sent");
		if (result === "sent") setDraft("");
	};

	const failure = state.phase === "failed" && state.failure.kind !== "nothing-heard";
	const notice = useNoticeText(failure ? state : { phase: "failed", failure: { kind: "assistant-missing" } });
	const placeholder =
		listening && state.phase === "transcribing"
			? t(translation.Agents.AssistantTranscribing)
			: listening
				? t(translation.Agents.AssistantListening)
				: t(translation.Agents.AssistantAsk);

	return (
		<PillFrame
			dock={dock}
			recording={listening && state.phase === "recording"}
			notice={failure || typedFailed ? notice : null}
			onHide={onHide}
		>
			<form className="flex min-w-0 flex-1 items-center gap-1.5" onSubmit={(event) => void submit(event)}>
				<TextInput
					ref={inputRef}
					size="sm"
					aria-label={t(translation.Agents.AssistantAsk)}
					placeholder={placeholder}
					value={draft}
					onChange={(event) => setDraft(event.target.value)}
					className="min-w-0 flex-1"
				/>
				<IconButton
					type="submit"
					icon="arrow-right"
					className="size-9 shrink-0 rounded-xl"
					aria-label={t(translation.Agents.AssistantSend)}
					disabled={!draft.trim()}
				/>
			</form>
			<IconButton
				icon="record"
				aria-pressed={listening}
				className={clsx("size-9 shrink-0 rounded-xl", listening && "bg-error/10 text-error hover:bg-error/15")}
				iconClassName={clsx(listening && "fill-current")}
				aria-label={listening ? t(translation.Agents.AssistantMicOff) : t(translation.Agents.AssistantMicOn)}
				onClick={toggleMic}
			/>
		</PillFrame>
	);
}

function StartPill({
	projectPath,
	monitor,
	dock,
	onHide,
}: Readonly<{ projectPath: string; monitor: ReturnType<typeof useMonitorPanels>; dock: Dock; onHide: () => void }>) {
	const { t } = useTranslation();
	const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null);
	const assistant = useStartAssistant(projectPath, monitor);
	const label = assistant.session?.title ?? assistant.agent?.label ?? t(translation.Agents.AssistantChoose);
	const sourceId = assistant.session?.sourceId ?? assistant.agent?.id;

	return (
		<PillFrame
			dock={dock}
			onHide={onHide}
			notice={assistant.failed ? t(translation.Agents.AssistantStartFailed) : null}
		>
			<button
				type="button"
				aria-haspopup="menu"
				disabled={assistant.starting}
				onClick={(event) => {
					const box = event.currentTarget.getBoundingClientRect();
					setMenuAt({ x: box.left, y: box.bottom + 4 });
				}}
				className={clsx(
					"flex min-w-0 flex-1 items-center gap-2 text-left disabled:opacity-60",
					fieldChromeClassName("default", "sm"),
					FOCUS,
				)}
			>
				{sourceId ? <AgentGlyph agentId={sourceId} className="size-4 shrink-0" /> : null}
				<span className="min-w-0 flex-1 truncate">{label}</span>
				<UiIcon name="collapse" className="size-3.5 shrink-0 text-muted" />
			</button>
			<ContextMenu
				position={menuAt}
				onClose={() => setMenuAt(null)}
				items={[
					...assistant.agents.map((agent) => ({
						key: agent.id,
						label: agent.label,
						selected: !assistant.session && agent.id === assistant.agent?.id,
						onSelect: () => assistant.chooseAgent(agent.id),
					})),
					...assistant.sessions.map((session) => ({
						key: session.runId,
						label: t(translation.Agents.AssistantUseSession, { name: session.title }),
						selected: session.runId === assistant.session?.runId,
						onSelect: () => assistant.chooseSession(session.runId),
					})),
				]}
			/>
			<IconButton
				icon="play"
				className="size-9 shrink-0 rounded-xl text-accent"
				aria-label={assistant.starting ? t(translation.Agents.AssistantStarting) : t(translation.Agents.AssistantStart)}
				disabled={!assistant.canStart}
				onClick={() => void assistant.startAssistant()}
			/>
		</PillFrame>
	);
}

function readShown() {
	try {
		return localStorage.getItem(SHOWN_KEY) !== "false";
	} catch {
		return true;
	}
}

export function AssistantPill({ projects }: Readonly<{ projects: SyncedWorkspaceProject[] }>) {
	const [shown, setShown] = useState(readShown);
	const [focusSignal, setFocusSignal] = useState(0);
	const [params] = useSearchParams();
	const monitor = useMonitorPanels();
	const dock = useDock();
	useSyncExternalStore(subscribeLeadership, leadershipVersion);
	const leader = liveLeaders().at(-1);
	const projectPath = params.get("project") ?? projects[0]?.projectPath ?? "";

	const show = (next: boolean) => {
		setShown(next);
		localStorage.setItem(SHOWN_KEY, String(next));
		if (next) setFocusSignal((signal) => signal + 1);
	};
	useShortcut("toggle-assistant", () => show(!shown));

	if (!shown || (!leader && !projectPath)) return null;
	const hide = () => show(false);
	if (leader)
		return <LivePill key={leader.runId} leader={leader} dock={dock} focusSignal={focusSignal} onHide={hide} />;
	return <StartPill projectPath={projectPath} monitor={monitor} dock={dock} onHide={hide} />;
}
