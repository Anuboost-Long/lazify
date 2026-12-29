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

import { Logo } from "@/assets/logo";
import { translation } from "@/i18n/translation";
import { createVoiceRecorder } from "@/platform/speech";
import { ASSISTANT_VOCABULARY } from "@/platform/speech-gate";
import { useShortcut } from "@/shared/hooks/use-shortcuts";
import { ContextMenu, type ContextMenuItem } from "@/shared/ui/ContextMenu";
import { TextInput } from "@/shared/ui/form/FormInput";
import { IconButton } from "@/shared/ui/IconButton";
import UiIcon from "@/shared/ui/icons/UiIcon";
import { LabelButton } from "@/shared/ui/LabelButton";

import { useMonitorPanels } from "../../hooks/use-monitor-panels";
import { useVoiceInput } from "../../hooks/use-voice-input";
import { cursorView, setCursorAway, subscribeCursor } from "../../lib/app-control/cursor";
import { assistantSettings, subscribeAssistantSettings } from "../../lib/assistant/assistant-settings";
import { currentSay, dismissSay, subscribeSay, type Say } from "../../lib/assistant/say/assistant-say";
import { stopSpeaking } from "../../lib/assistant/say/spoken-replies";
import { sendWorkerInput } from "../../lib/swarm/swarm-input";
import {
	isCurrentLeader,
	leadershipVersion,
	liveLeaders,
	subscribeLeadership,
	type Leader,
} from "../../lib/swarm/swarm-leaders";
import { AgentGlyph } from "../AgentGlyph";
import { AssistantLog } from "./AssistantLog";
import { MicLevel, showMicLevel } from "./MicLevel";
import { useDock, PILL_WIDTH, type Dock } from "./use-dock";
import { useHandsFree } from "./use-hands-free";
import { useRequestQueue, type QueuedRequest } from "./use-request-queue";
import { useSpokenReplies } from "./use-spoken-replies";
import { ASSISTANT_FOLDER, useStartAssistant } from "./use-start-assistant";
import { useNoticeText } from "./VoiceNotice";

const INFO_CAPTION_MS = 12_000;
const SHOWN_KEY = "lazify.assistant-shown";
const SURFACE = "shrink-0 border border-border bg-soft px-3 text-text shadow-panel";
const BUBBLE = clsx(SURFACE, "max-w-full rounded-2xl py-2 text-left text-sm leading-khmer");
const ACTION = "size-8 shrink-0 rounded-full! pointer-coarse:size-11 bg-text! text-bg! hover:bg-text/85!";
const MUTED_ACTION = "size-8 shrink-0 rounded-full! pointer-coarse:size-11 border border-border";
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
	orb,
	notice,
	prompt,
	caption,
	items,
	action,
	currentAction,
	queued = [],
	onCancelQueued,
	onHide,
	children,
}: Readonly<{
	dock: Dock;
	activity?: "working" | "listening" | "speaking";
	orb?: ReactNode;
	notice?: ReactNode;
	prompt?: ReactNode;
	caption?: Say | null;
	items: ContextMenuItem[];
	action: ReactNode;
	currentAction?: string;
	queued?: readonly QueuedRequest[];
	onCancelQueued?: (id: number) => void;
	onHide: () => void;
	children: ReactNode;
}>) {
	const { t } = useTranslation();
	const frame = useRef<HTMLElement | null>(null);
	const [frameEl, setFrameEl] = useState<HTMLElement | null>(null);
	const { open, setOpen } = dock;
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
			className="fixed inset-auto z-[2147483647] m-0 overflow-visible border-0 bg-transparent p-0 text-text"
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
						<span
							role="status"
							className={clsx(SURFACE, "max-w-full truncate rounded-full py-1 text-xs whitespace-nowrap")}
						>
							{currentAction ? (
								<span title={currentAction}>{t(translation.Agents.AssistantWorkingOn, { action: currentAction })}</span>
							) : (
								t(translation.Agents.AssistantWorking)
							)}
						</span>
					)}
					{caption ? (
						<p
							role={caption.kind === "question" ? "alert" : "status"}
							className={clsx(BUBBLE, "flex items-start gap-1.5 pr-1.5")}
						>
							<span className="min-w-0 flex-1">{caption.text}</span>
							<IconButton
								icon="xmark"
								className={clsx(
									"size-7 shrink-0 rounded-md! pointer-coarse:size-11 hover:bg-text/10! hover:text-text!",
									FOCUS,
								)}
								aria-label={t(translation.Agents.AssistantCaptionDismiss)}
								onClick={() => {
									stopSpeaking();
									dismissSay();
								}}
							/>
						</p>
					) : null}
					{queued.map((request) => (
						<p key={request.id} className={clsx(BUBBLE, "flex items-start gap-1.5 pr-1.5 text-muted")}>
							<span className="min-w-0 flex-1">
								{t(translation.Agents.AssistantQueued)}: {request.text}
							</span>
							<IconButton
								icon="xmark"
								className={clsx(
									"size-7 shrink-0 rounded-md! pointer-coarse:size-11 hover:bg-text/10! hover:text-text!",
									FOCUS,
								)}
								aria-label={t(translation.Agents.AssistantQueuedCancel)}
								onClick={() => onCancelQueued?.(request.id)}
							/>
						</p>
					))}
					{prompt ? (
						<div role="alert" className={BUBBLE}>
							{prompt}
						</div>
					) : null}
					{notice ? (
						<p role="alert" className={clsx(BUBBLE, "text-error")}>
							{notice}
						</p>
					) : null}
				</div>
				<div
					onFocus={() => setOpen(true)}
					className={clsx(
						"w-full overflow-hidden motion-safe:transition-[max-height,opacity]",
						open
							? "pointer-events-auto max-h-14 opacity-100 pointer-coarse:max-h-20"
							: "pointer-events-none max-h-0 opacity-0",
						above ? "pt-1.5" : "pb-1.5",
					)}
				>
					<div
						className={clsx(
							"flex h-10 items-center gap-1 rounded-full pointer-coarse:h-13 border border-border bg-soft p-1 pl-3 shadow-panel",
							above ? "mb-2" : "mt-2",
						)}
					>
						{children}
						<IconButton
							icon="more"
							className="size-8 shrink-0 rounded-full! pointer-coarse:size-11"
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
				aria-expanded={open}
				onClick={() => {
					if (!dock.wasDragged()) setOpen((current) => !current);
				}}
				className={clsx(
					"flex size-10 shrink-0 cursor-grab touch-none select-none items-center justify-center rounded-full border border-border",
					"bg-soft shadow-panel active:cursor-grabbing",
					activity === "working" && "ring-2 ring-accent motion-safe:animate-pulse motion-safe:[animation-duration:1s]",
					activity === "speaking" &&
						"ring-2 ring-success motion-safe:animate-pulse motion-safe:[animation-duration:650ms]",
					activity === "listening" && "ring-1 ring-error",
					FOCUS,
				)}
			>
				{orb ?? <Logo size={26} />}
			</button>
		</section>
	);
}

function LivePill({
	leader,
	dock,
	focusSignal,
	startsListening,
	onHide,
}: Readonly<{
	leader: Leader;
	dock: Dock;
	focusSignal: number;
	startsListening: boolean;
	onHide: () => void;
}>) {
	const { t } = useTranslation();
	const [working, setWorking] = useState(false);
	const [logOpen, setLogOpen] = useState(false);
	const [listening, setListening] = useState(startsListening);
	const [draft, setDraft] = useState("");
	const sendingDraft = useRef<string | null>(null);
	const [typedFailed, setTypedFailed] = useState(false);
	const [micSilent, setMicSilent] = useState(false);
	const meter = useRef<HTMLSpanElement>(null);
	const inputRef = useRef<HTMLInputElement>(null);
	const say = useSyncExternalStore(subscribeSay, currentSay);
	const spoken = useSpokenReplies();
	const currentAction = useSyncExternalStore(subscribeCursor, () => cursorView().caption);
	const { textReplies } = useSyncExternalStore(subscribeAssistantSettings, assistantSettings);
	const send = async (message: string) => {
		stopSpeaking();
		dismissSay();
		setWorking(true);
		const result = await sendToAssistant(leader, message).catch(() => "assistant-missing" as const);
		if (result !== "sent") setWorking(false);
		return result;
	};
	const addToDraft = (words: string) => setDraft((typed) => (typed.trim() ? `${typed.trimEnd()} ${words}` : words));
	const requests = useRequestQueue(working, send, (undelivered) => {
		setTypedFailed(true);
		addToDraft(undelivered);
	});
	const voiceRef = useRef<ReturnType<typeof useVoiceInput> | null>(null);
	const voice = useVoiceInput({
		recorder: () =>
			createVoiceRecorder({
				vocabulary: ASSISTANT_VOCABULARY,
				onSpeechEnd: (heard) => (heard ? voiceRef.current?.release() : voiceRef.current?.discard()),
				onLevel: (level) => {
					setMicSilent(level === null);
					if (level !== null) showMicLevel(meter.current, level);
				},
			}),
		send: requests.submit,
	});
	voiceRef.current = voice;
	const { state, discard } = voice;
	useHandsFree(voice, listening && !spoken.speaking, () => setListening(false));

	useEffect(() => {
		if (spoken.speaking && state.phase === "recording") discard();
	}, [spoken.speaking, state.phase, discard]);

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
		addToDraft(state.text);
		discard();
	}, [listening, state, discard]);

	const toggleMic = () => {
		if (!listening) stopSpeaking();
		if (listening && state.phase === "recording") discard();
		else if (state.phase === "failed" || state.phase === "sent") discard();
		setTypedFailed(false);
		setListening(!listening);
	};
	useShortcut("mute-assistant", toggleMic);

	const submit = async (event: FormEvent) => {
		event.preventDefault();
		if (!draft.trim() || sendingDraft.current === draft) return;
		sendingDraft.current = draft;
		const result = await requests.submit(draft);
		if (sendingDraft.current === draft) sendingDraft.current = null;
		setTypedFailed(result !== "sent");
		if (result === "sent") setDraft((typed) => (typed === draft ? "" : typed));
	};

	const failure = state.phase === "failed" && state.failure.kind !== "nothing-heard";
	const notice = useNoticeText(failure ? state : { phase: "failed", failure: { kind: "assistant-missing" } });
	const recording = listening && state.phase === "recording";
	const stopWork = () => {
		if (isCurrentLeader(leader)) globalThis.lazify.ptyWrite(leader.runId, "\x1b");
		stopSpeaking();
		setWorking(false);
	};
	const activity = working ? "working" : recording ? "listening" : say ? "speaking" : undefined;
	let orb: ReactNode;
	if (!listening)
		orb = (
			<span className="relative">
				<Logo size={26} />
				<UiIcon
					name="microphone-mute"
					className="absolute -right-2 -bottom-2 size-4 rounded-full bg-soft p-0.5 text-muted"
				/>
			</span>
		);
	else if (recording)
		orb = micSilent ? <UiIcon name="microphone-mute" className="size-5 text-muted" /> : <MicLevel ref={meter} />;
	const placeholder =
		listening && state.phase === "transcribing"
			? t(translation.Agents.AssistantTranscribing)
			: listening && !say && state.phase === "recording"
				? t(translation.Agents.AssistantListening)
				: working
					? t(translation.Agents.AssistantWorking)
					: t(translation.Agents.AssistantAsk);

	return (
		<>
			<PillFrame
				dock={dock}
				activity={activity}
				orb={orb}
				notice={
					failure || typedFailed
						? notice
						: micSilent && recording
							? t(translation.Agents.AssistantMicSilent)
							: spoken.notice
				}
				prompt={spoken.prompt}
				currentAction={currentAction}
				queued={requests.queue}
				onCancelQueued={requests.cancel}
				caption={say?.kind === "question" || textReplies || !spoken.enabled ? say : null}
				items={[
					{
						key: "mic",
						label: listening ? t(translation.Agents.AssistantMicOff) : t(translation.Agents.AssistantMicOn),
						icon: listening ? "microphone-mute" : "microphone",
						onSelect: toggleMic,
					},
					spoken.menuItem,
					{
						key: "log",
						label: t(translation.Agents.AssistantLog),
						icon: "history" as const,
						onSelect: () => setLogOpen(true),
					},
					...(working
						? [
								{
									key: "stop-work",
									label: t(translation.Agents.AssistantStopWork),
									icon: "stop-circle" as const,
									onSelect: stopWork,
								},
							]
						: []),
				]}
				action={
					<IconButton
						type={draft.trim() ? "submit" : "button"}
						form="assistant-form"
						aria-pressed={draft.trim() ? undefined : !listening}
						icon={draft.trim() ? "arrow-right" : listening ? "microphone" : "microphone-mute"}
						className={draft.trim() || listening ? ACTION : MUTED_ACTION}
						aria-label={draft.trim() ? t(translation.Agents.AssistantSend) : t(translation.Agents.AssistantMicOff)}
						onClick={draft.trim() ? undefined : toggleMic}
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
			{logOpen && <AssistantLog runId={leader.runId} onClose={() => setLogOpen(false)} />}
		</>
	);
}

function StartPill({
	caption,
	activity,
	monitor,
	dock,
	onStart,
	onHide,
}: Readonly<{
	caption?: Say | null;
	activity?: "working" | "listening" | "speaking";
	monitor: ReturnType<typeof useMonitorPanels>;
	dock: Dock;
	onStart: () => void;
	onHide: () => void;
}>) {
	const { t } = useTranslation();
	const assistant = useStartAssistant(monitor);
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
								project: ASSISTANT_FOLDER,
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
					onClick={() => {
						onStart();
						void assistant.startAssistant();
					}}
				/>
			}
		>
			<span className="flex min-w-0 flex-1 items-center gap-2 text-sm">
				{sourceId ? <AgentGlyph agentId={sourceId} className="size-4 shrink-0" /> : null}
				<span title={label} className="min-w-0 flex-1 truncate">
					{label}
				</span>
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

export function AssistantPill() {
	const [shown, setShown] = useState(readShown);
	const [focusSignal, setFocusSignal] = useState(0);
	const [startPressed, setStartPressed] = useState(false);
	const monitor = useMonitorPanels();
	const dock = useDock();
	useSyncExternalStore(subscribeLeadership, leadershipVersion);
	const leader = liveLeaders().at(-1);

	const show = (next: boolean) => {
		setShown(next);
		localStorage.setItem(SHOWN_KEY, String(next));
		if (next) setFocusSignal((signal) => signal + 1);
	};
	// Also when it only finishes starting after the bar was hidden, or it would run unseen.
	const unseenRunId = !shown && leader?.assistant ? leader.runId : null;
	const { clear } = monitor;
	useEffect(() => {
		if (unseenRunId) void clear(unseenRunId).catch(() => undefined);
	}, [unseenRunId, clear]);
	useEffect(() => setCursorAway(!shown), [shown]);
	useShortcut("toggle-assistant", () => show(!shown));
	const liveRunId = leader?.runId;
	useEffect(() => {
		if (liveRunId) setStartPressed(false);
	}, [liveRunId]);

	if (!shown) return null;
	const hide = () => show(false);
	if (leader)
		return (
			<LivePill
				key={leader.runId}
				leader={leader}
				dock={dock}
				focusSignal={focusSignal}
				startsListening={startPressed && leader.assistant === true}
				onHide={hide}
			/>
		);
	return <StartPill monitor={monitor} dock={dock} onStart={() => setStartPressed(true)} onHide={hide} />;
}
