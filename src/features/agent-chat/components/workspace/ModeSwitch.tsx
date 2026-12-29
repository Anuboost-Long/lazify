import { SegmentedTabs } from "@/shared/ui/SegmentedTabs";

import { useLabels } from "./labels";

export type AgentMode = "monitor" | "chat";
export function ModeSwitch({
	mode,
	onModeChange,
	needsYou,
}: Readonly<{ mode: AgentMode; onModeChange: (mode: AgentMode) => void; needsYou: number }>) {
	const l = useLabels();
	return (
		<div className="[&_button:focus-visible]:outline-2 [&_button:focus-visible]:outline-accent [&_button>span:nth-child(2)]:text-[11px] motion-reduce:[&_button]:transition-none">
			<SegmentedTabs<AgentMode>
				size="compact"
				active={mode}
				onSelect={onModeChange}
				tabs={[
					{ id: "monitor", label: l.monitor },
					{ id: "chat", label: l.chat, badge: needsYou, hint: l["needs-you"] + " · " + needsYou },
				]}
			/>
		</div>
	);
}
