import clsx from "clsx";
import {
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
	useSyncExternalStore,
	type FormEvent,
	type ReactNode,
} from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";

import { Logo } from "@/assets/logo";
import { translation } from "@/i18n/translation";
import { createVoiceRecorder } from "@/platform/speech";
import { ASSISTANT_VOCABULARY } from "@/platform/speech-gate";
import { useShortcut } from "@/shared/hooks/use-shortcuts";
import type { SyncedWorkspaceProject } from "@/shared/types/lazify";
import { ContextMenu, type ContextMenuItem } from "@/shared/ui/ContextMenu";
import { TextInput } from "@/shared/ui/form/FormInput";
import { IconButton } from "@/shared/ui/IconButton";
import { LabelButton } from "@/shared/ui/LabelButton";

import { useMonitorPanels } from "../../hooks/use-monitor-panels";
import { useVoiceInput } from "../../hooks/use-voice-input";
import { currentSay, dismissSay, subscribeSay, type Say } from "../../lib/assistant/say/assistant-say";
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

const INFO_CAPTION_MS = 12_000;
const SHOWN_KEY = "lazify.assistant-shown";
const CHIP = "rounded-full border border-border bg-soft px-3 py-1 text-xs text-text shadow-panel";
const ACTION = "size-8 shrink-0 rounded-full! bg-text! text-bg! hover:bg-text/85!";
const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

export async function sendToAssistant(leader: Leader, text: string) {
	if (!isCurrentLeader(leader)) return "assistant-missing";
	return (await sendWorkerInput(leader.runId, text.trim(), false, () => isCurrentLeader(leader)))
		? "sent"
		: "assistant-missing";
}

function PillFrame({
	dock,
	activity,
	notice,
	prompt,
	caption,
	items,
	action,
	onHide,
	children,
}: Readonly<{
	dock: Dock;
	activity?: "working" | "listening" | "speaking";
	notice?: ReactNode;
	prompt?: ReactNode;
	caption?: Say | null;
	items: ContextMenuItem[];
	action: ReactNode;
	onHide: () => void;
	children: ReactNode;
}>) {
	const { t } = useTranslation();
	const frame = useRef<HTMLElement | null>(null);
	const [frameEl, setFrameEl] = useState<HTMLElement | null>(null);
	const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null);
	useLayoutEffect(() => {
		frame.current?.showPopover?.();
	}, []);
	const above = dock.position.y > globalThis.innerHeight / 2;
	const width = Math.min(340, globalThis.innerWidth - 16);
	const centred = (PILL_WIDTH - width) / 2;
	const left = Math.max(8 - dock.position.x, Math.min(centred, globalThis.innerWidth - 8 - width - dock.position.x));
	return (
		<section
			ref={(element) => {
				frame.current = element;
				setFrameEl(element);
			}}
			popover="manual"
			aria-label={t(translation.Agents.AssistantName)}
			className="group fixed inset-auto z-[2147483647] m-0 overflow-visible border-0 bg-transparent p-0 text-text"
			style={{ left: dock.position.x, top: dock.position.y, width: PILL_WIDTH }}
		>
			<div
				style={{ left, width }}
				className={clsx(
					"pointer-events-none absolute flex max-h-[calc(50vh-3rem)] flex-col items-center",
					above ? "bottom-full" : "top-full flex-col-reverse",
				)}
			>
				<div className="pointer-events-none flex w-full flex-col items-center gap-1.5 overflow-y-auto [&>*]:pointer-events-auto [overflow-wrap:anywhere]">
					{activity === "working" && (
						<span role="status" className={CHIP}>
							{t(translation.Agents.AssistantWorking)}
						</span>
					)}
					{caption ? (
						<p
							role={caption.kind === "question" ? "alert" : "status"}
							className={clsx(CHIP, "flex items-start gap-1 pr-1")}
						>
							<span className="py-0.5">{caption.text}</span>
							<IconButton
								icon="xmark"
								className="size-5 shrink-0 rounded-md!"
								aria-label={t(translation.Agents.AssistantCaptionDismiss)}
								onClick={dismissSay}
							/>
						</p>
					) : null}
					{prompt ? (
						<div role="alert" className={clsx(CHIP, "rounded-2xl py-2")}>
							{prompt}
						</div>
					) : null}
					{notice ? (
						<p role="alert" className={clsx(CHIP, "text-error")}>
							{notice}
						</p>
					) : null}
				</div>
				<div
					className={clsx(
						"pointer-events-none w-full max-h-0 overflow-hidden opacity-0 motion-safe:transition-[max-height,opacity]",
						"group-hover:pointer-events-auto group-hover:max-h-14 group-hover:opacity-100",
						"group-focus-within:pointer-events-auto group-focus-within:max-h-14 group-focus-within:opacity-100",
						above ? "pt-1.5" : "pb-1.5",
					)}
				>
					<div
						className={clsx(
							"flex h-10 items-center gap-1 rounded-full border border-border bg-soft p-1 pl-3 shadow-panel",
							above ? "mb-2" : "mt-2",
						)}
					>
						{children}
						<IconButton
							icon="more"
							className="size-7 shrink-0 rounded-full!"
							aria-haspopup="menu"
							aria-label={t(translation.Agents.AssistantMore)}
							onClick={(event) => {
								const box = event.currentTarget.getBoundingClientRect();
								setMenuAt({ x: box.left, y: box.bottom + 4 });
							}}
						/>
						{action}
						<ContextMenu
							position={menuAt}
							container={frameEl}
							onClose={() => setMenuAt(null)}
							items={[
								...items,
								{ key: "hide", label: t(translation.Agents.AssistantHide), icon: "xmark", onSelect: onHide },
							]}
						/>
					</div>
				</div>
			</div>
			<button
				type="button"
				aria-label={t(translation.Agents.AssistantMove)}
				{...dock.handleProps}
				className={clsx(
					"flex size-10 shrink-0 cursor-grab touch-none select-none items-center justify-center rounded-full border border-border",
					"bg-soft shadow-panel active:cursor-grabbing",
					activity && "motion-safe:animate-pulse",
					activity === "working" && "ring-2 ring-accent motion-safe:[animation-duration:1s]",
					activity === "speaking" && "ring-2 ring-success motion-safe:[animation-duration:650ms]",
					activity === "listening" && "ring-1 ring-error",
					FOCUS,
				)}
			>
				<Logo size={26} />
			</button>
		</section>
	);
}

function LivePill({
	leader,
	dock,
	focusSignal,
	onHide,
}: Readonly<{
	leader: Leader;
	dock: Dock;
	focusSignal: number;
	onHide: () => void;
}>) {
	const { t } = useTranslation();
	const [working, setWorking] = useState(false);
	const [listening, setListening] = useState(false);
	const [draft, setDraft] = useState("");
	const [typedFailed, setTypedFailed] = useState(false);
	const inputRef = useRef<HTMLInputElement>(null);
	const say = useSyncExternalStore(subscribeSay, currentSay);
	const send = async (message: string) => {
		dismissSay();
		setWorking(true);
		const result = await sendToAssistant(leader, message).catch(() => "assistant-missing" as const);
		if (result !== "sent") setWorking(false);
		return result;
	};
	const voiceRef = useRef<ReturnType<typeof useVoiceInput> | null>(null);
	const voice = useVoiceInput({
		recorder: () =>
			createVoiceRecorder({
				vocabulary: ASSISTANT_VOCABULARY,
				onSpeechEnd: (heard) => (heard ? voiceRef.current?.release() : voiceRef.current?.discard()),
			}),
		send,
	});
	voiceRef.current = voice;
	const { state, discard } = voice;
	useHandsFree(voice, listening, () => setListening(false));

	useEffect(() => {
		if (focusSignal > 0 || say?.kind === "question") inputRef.current?.focus();
	}, [focusSignal, say?.kind]);

	useEffect(() => {
		if (!say) return;
		setWorking(false);
		if (say.kind === "question") {
			inputRef.current?.focus();
			return;
		}
		const timer = setTimeout(dismissSay, INFO_CAPTION_MS);
		return () => clearTimeout(timer);
	}, [say]);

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
		const result = await send(draft);
		setTypedFailed(result !== "sent");
		if (result === "sent") setDraft("");
	};

	const failure = state.phase === "failed" && state.failure.kind !== "nothing-heard";
	const notice = useNoticeText(failure ? state : { phase: "failed", failure: { kind: "assistant-missing" } });
	const recording = listening && state.phase === "recording";
	const stopRecording = () => {
		setListening(false);
		voice.release();
	};
	const activity = working
		? "working"
		: say
			? "speaking"
			: listening && state.phase === "recording"
				? "listening"
				: undefined;
	const placeholder = working
		? t(translation.Agents.AssistantWorking)
		: listening && state.phase === "transcribing"
			? t(translation.Agents.AssistantTranscribing)
			: listening && !say && state.phase === "recording"
				? t(translation.Agents.AssistantListening)
				: t(translation.Agents.AssistantAsk);

	return (
		<PillFrame
			dock={dock}
			activity={activity}
			notice={failure || typedFailed ? notice : null}
			caption={say}
			items={[
				{
					key: "mic",
					label: listening ? t(translation.Agents.AssistantMicOff) : t(translation.Agents.AssistantMicOn),
					icon: listening ? "microphone-mute" : "microphone",
					onSelect: toggleMic,
				},
			]}
			action={
				<IconButton
					type={draft.trim() ? "submit" : "button"}
					form="assistant-form"
					aria-pressed={draft.trim() ? undefined : listening}
					icon={draft.trim() ? "arrow-right" : recording ? "stop-circle" : "microphone"}
					className={ACTION}
					aria-label={
						draft.trim()
							? t(translation.Agents.AssistantSend)
							: recording
								? t(translation.Agents.AssistantStopRecording)
								: listening
									? t(translation.Agents.AssistantMicOff)
									: t(translation.Agents.AssistantMicOn)
					}
					onClick={draft.trim() ? undefined : recording ? stopRecording : toggleMic}
				/>
			}
			onHide={onHide}
		>
			<form id="assistant-form" className="flex min-w-0 flex-1 items-center" onSubmit={(event) => void submit(event)}>
				<TextInput
					ref={inputRef}
					size="sm"
					variant="bare"
					aria-label={t(translation.Agents.AssistantAsk)}
					placeholder={placeholder}
					value={draft}
					onChange={(event) => setDraft(event.target.value)}
					className="min-w-0 flex-1"
				/>
			</form>
		</PillFrame>
	);
}

function StartPill({
	caption,
	activity,
	projectPath,
	monitor,
	dock,
	onHide,
}: Readonly<{
	caption?: Say | null;
	activity?: "working" | "listening" | "speaking";
	projectPath: string;
	monitor: ReturnType<typeof useMonitorPanels>;
	dock: Dock;
	onHide: () => void;
}>) {
	const { t } = useTranslation();
	const assistant = useStartAssistant(projectPath, monitor);
	const label = assistant.session?.title ?? assistant.agent?.label ?? t(translation.Agents.AssistantChoose);
	const sourceId = assistant.session?.sourceId ?? assistant.agent?.id;

	return (
		<PillFrame
			dock={dock}
			onHide={onHide}
			caption={caption}
			activity={activity}
			notice={assistant.failed ? t(translation.Agents.AssistantStartFailed) : null}
			prompt={
				assistant.untrusted ? (
					<div className="flex flex-col gap-1.5">
						<span>
							{t(translation.Agents.AssistantTrustAsk, {
								agent: assistant.agent?.label,
								project: projectPath.split("/").at(-1),
							})}
						</span>
						<span className="flex gap-2">
							<LabelButton
								variant="accent"
								label={translation.Agents.AssistantTrustOpen}
								onClick={() => void assistant.confirmTrust()}
							/>
							<LabelButton label={translation.GlobalTerm.Cancel} onClick={assistant.dismissTrust} />
						</span>
					</div>
				) : null
			}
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
			action={
				<IconButton
					icon="play"
					className={ACTION}
					aria-label={
						assistant.starting ? t(translation.Agents.AssistantStarting) : t(translation.Agents.AssistantStart)
					}
					disabled={!assistant.canStart}
					onClick={() => void assistant.startAssistant()}
				/>
			}
		>
			<span className="flex min-w-0 flex-1 items-center gap-2 text-sm">
				{sourceId ? <AgentGlyph agentId={sourceId} className="size-4 shrink-0" /> : null}
				<span className="min-w-0 flex-1 truncate">{label}</span>
			</span>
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
		else if (leader?.assistant) void monitor.clear(leader.runId).catch(() => undefined);
	};
	useShortcut("toggle-assistant", () => show(!shown));

	if (!shown || (!leader && !projectPath)) return null;
	const hide = () => show(false);
	if (leader)
		return <LivePill key={leader.runId} leader={leader} dock={dock} focusSignal={focusSignal} onHide={hide} />;
	return <StartPill projectPath={projectPath} monitor={monitor} dock={dock} onHide={hide} />;
}
