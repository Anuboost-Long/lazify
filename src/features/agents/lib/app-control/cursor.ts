export interface CursorView {
	readonly target: Element | null;
	readonly caption: string;
}

const hidden: CursorView = { target: null, caption: "" };

let view = hidden;
let takenOver = false;
let away = false;
const listeners = new Set<() => void>();

function notify() {
	for (const listener of listeners) listener();
}

function set(next: CursorView) {
	view = next;
	notify();
}

export const subscribeCursor = (listener: () => void) => {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
};

export const cursorView = () => view;

export const cursorAway = () => away;

export function setCursorAway(next: boolean) {
	away = next;
	set(hidden);
}

export const showCursor = (target: Element, caption: string) => {
	takenOver = false;
	set({ target, caption });
};

export const hideCursor = () => set(hidden);

/** The user used the real mouse or keyboard, or pressed Escape, while the agent was acting. */
export function takeOverFromAgent() {
	takenOver = true;
	set(hidden);
}

export const wasTakenOver = () => takenOver;
