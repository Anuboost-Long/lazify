import type { ChatItem } from "@/shared/lib/agents/chat/contract";

import type { useLabels } from "./labels";

type Step = Extract<ChatItem, { kind: "reasoning" | "tool" | "file-change" }>;
type Row = { first: ChatItem; steps?: Step[]; showAgent: boolean; day?: number; connected?: boolean };

export function isWork(item: ChatItem) {
	return item.kind === "reasoning" || item.kind === "tool" || item.kind === "file-change" || item.kind === "plan";
}

function foldable(item: ChatItem): item is Step {
	return item.kind === "reasoning" || ((item.kind === "tool" || item.kind === "file-change") && item.status === "done");
}

export function conversationRows(items: readonly ChatItem[]) {
	const rows: Row[] = [];
	let turn: string | undefined;
	let previousDay: string | undefined;
	for (const item of items) {
		const last = rows.at(-1);
		const at = item.at ?? (item.kind === "request" ? item.request.raisedAt : undefined);
		const date = at == null ? undefined : new Date(at).toDateString();
		const changed = !!date && !!previousDay && date !== previousDay;
		if (date) previousDay = date;
		if (
			!changed &&
			foldable(item) &&
			last?.steps &&
			last.first.turnId === item.turnId &&
			last.first.parentId === item.parentId
		) {
			last.steps.push(item);
			continue;
		}
		if (
			!changed &&
			last &&
			last.first.turnId === item.turnId &&
			last.first.parentId === item.parentId &&
			isWork(last.first) &&
			isWork(item)
		)
			last.connected = true;
		const reply = item.kind !== "marker" && (item.kind !== "message" || item.role === "assistant");
		rows.push({
			first: item,
			steps: foldable(item) ? [item] : undefined,
			day: changed ? at : undefined,
			showAgent: reply && (changed || turn !== item.turnId),
		});
		if (reply) turn = item.turnId;
		if (item.kind === "message" && item.role === "user") turn = undefined;
	}
	return rows;
}

export function summary(steps: readonly Step[], l: ReturnType<typeof useLabels>) {
	const counts = new Map<"commands" | "reads" | "edits" | "searches" | "tools" | "thoughts", number>();
	for (const step of steps) {
		const key =
			step.kind === "reasoning"
				? "thoughts"
				: step.kind === "file-change"
					? "edits"
					: step.tool.kind === "command"
						? "commands"
						: step.tool.kind === "read"
							? "reads"
							: step.tool.kind === "search" || step.tool.kind === "web"
								? "searches"
								: "tools";
		counts.set(key, (counts.get(key) ?? 0) + (step.kind === "file-change" ? step.files.length : 1));
	}
	return Array.from(counts, ([key, count], index) => {
		const phrase = l[key].replace("#", String(count)).replace("(s)", count === 1 ? "" : "s");
		return index ? phrase.toLowerCase() : phrase;
	}).join(l.locale === "zh" ? "，" : ", ");
}
