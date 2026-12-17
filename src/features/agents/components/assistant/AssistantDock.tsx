import { useCallback, useRef, useState, useSyncExternalStore } from "react";

import { createVoiceRecorder } from "@/platform/speech";

import type { useMonitorPanels } from "../../hooks/use-monitor-panels";
import { useVoiceInput, type VoiceState } from "../../hooks/use-voice-input";
import { sendWorkerInput } from "../../lib/swarm/swarm-input";
import {
	isCurrentLeader,
	leadershipVersion,
	liveLeaders,
	subscribeLeadership,
	type Leader,
} from "../../lib/swarm/swarm-leaders";
import { DockFrame } from "./DockFrame";
import { HandsFreePanel } from "./HandsFreePanel";
import { StartAssistant } from "./StartAssistant";
import { useDock, type Dock } from "./use-dock";
import { useHandsFree } from "./use-hands-free";

export async function sendToAssistant(leader: Leader, text: string) {
	if (!isCurrentLeader(leader)) return "assistant-missing";
	return (await sendWorkerInput(leader.runId, text.trim(), false, () => isCurrentLeader(leader)))
		? "sent"
		: "assistant-missing";
}

function statusOf(phase: VoiceState["phase"], listening: boolean) {
	if (!listening) return phase === "review" ? "Review before sending" : "Mic off";
	switch (phase) {
		case "transcribing":
			return "Transcribing…";
		case "review":
			return "Sending…";
		case "sent":
			return "Sent";
		case "failed":
			return "Needs attention";
		default:
			return "Listening…";
	}
}

function LiveAssistant({ leader, dock }: Readonly<{ leader: Leader; dock: Dock }>) {
	const [listening, setListening] = useState(false);
	const [said, setSaid] = useState("");
	const voiceRef = useRef<ReturnType<typeof useVoiceInput> | null>(null);
	const voice = useVoiceInput({
		recorder: () =>
			createVoiceRecorder({
				onSpeechEnd: (heard) => (heard ? voiceRef.current?.release() : voiceRef.current?.discard()),
			}),
		send: (text) => {
			setSaid(text);
			return sendToAssistant(leader, text);
		},
	});
	voiceRef.current = voice;
	const stop = useCallback(() => setListening(false), []);
	useHandsFree(voice, listening, stop);

	const toggle = () => {
		if (listening && voice.state.phase === "recording") voice.discard();
		setListening(!listening);
	};

	return (
		<DockFrame
			dock={dock}
			title="AI assistant"
			status={statusOf(voice.state.phase, listening)}
			recording={listening && voice.state.phase === "recording"}
		>
			<HandsFreePanel voice={voice} listening={listening} onToggle={toggle} said={said} />
		</DockFrame>
	);
}

export function AssistantDock({
	projectPath,
	panels,
	start,
	promote,
}: Readonly<{
	projectPath: string;
	panels: ReturnType<typeof useMonitorPanels>["panels"];
	start: ReturnType<typeof useMonitorPanels>["start"];
	promote: ReturnType<typeof useMonitorPanels>["promote"];
}>) {
	useSyncExternalStore(subscribeLeadership, leadershipVersion);
	const dock = useDock();
	const leader = liveLeaders().at(-1);

	if (leader) return <LiveAssistant key={leader.runId} leader={leader} dock={dock} />;
	return (
		<DockFrame dock={dock} title="AI assistant" status="Not started">
			<StartAssistant
				projectPath={projectPath}
				panels={panels}
				start={start}
				promote={promote}
				onStarted={() => dock.setOpen(false)}
			/>
		</DockFrame>
	);
}
