export type TimingStage = "speech-end" | "transcript-ready" | "first-token" | "tool-call" | "reply-shown";

export interface TimingMark {
	stage: TimingStage;
	detail?: string;
	atMs: number;
}

const MAX_REQUESTS = 50;
const requests: TimingMark[][] = [];
let open: TimingMark[] | null = null;

/**
 * A voice or typed request runs from its first mark to "reply-shown". A
 * "speech-end" (or a mark with nothing open) starts a new request.
 */
export function markStage(stage: TimingStage, detail?: string) {
	const atMs = performance.now();
	if (!open || stage === "speech-end") {
		open = [];
		requests.push(open);
		if (requests.length > MAX_REQUESTS) requests.shift();
	}
	open.push({ stage, detail, atMs });

	if (stage === "reply-shown") {
		console.info("[assistant-timing]", formatRequest(open));
		open = null;
	}
}

export function formatRequest(marks: readonly TimingMark[]) {
	const start = marks[0]?.atMs ?? 0;
	return marks
		.map((mark, index) => {
			const since = Math.round(mark.atMs - (marks[index - 1]?.atMs ?? start));
			const label = mark.detail ? `${mark.stage}(${mark.detail})` : mark.stage;
			return `${label} +${since}ms`;
		})
		.concat(`total ${Math.round((marks.at(-1)?.atMs ?? start) - start)}ms`)
		.join(" → ");
}

export const timingLog = () => requests.map((marks) => formatRequest(marks));
