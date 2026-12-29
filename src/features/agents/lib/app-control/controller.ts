import { pendingApprovals, requestApproval } from "../swarm/swarm-approval";
import { act, bindRefSource, sliderProblem, type Action, type Approval } from "./actions";
import { guardAction } from "./approval/adapter";
import { hideCursor, showCursor, wasTakenOver } from "./cursor";
import { listScreens, resolveScreen, type ScreenError, type ScreenInfo, type ScreenTarget } from "./screens";
import { takeScreenshot, type Screenshot, type ScreenshotOptions } from "./screenshot";
import { isCurrent, snapshot, type Ref } from "./snapshot";

export type ActionOutcome =
	"ok" | "stale_ref" | "disabled" | "hidden" | "refused" | "declined" | "timed out" | "interrupted";

export type Screen = Readonly<{ text: string }>;

export type Navigation =
	(Screen & { ok: true; screen: string }) | { ok: false; error: ScreenError; message: string; valid: string[] };

export interface AppControl {
	openTasks?(path: string): Promise<boolean>;
	screens(): ScreenInfo[];
	navigate(target: ScreenTarget): Promise<Navigation>;
	look(): Screen;
	screenshot(options?: ScreenshotOptions): Promise<Screenshot | null>;
	act(ref: Ref, action: Action): Promise<{ outcome: ActionOutcome; reason?: string } & Screen>;
	wait(ms: number): Promise<Screen>;
}

export interface AppControlDeps {
	selectProject?: (path: string) => boolean;
	tasksLabel?: (path: string) => string | undefined;
	root: () => Element;
	goTo: (path: string) => void;
}

const GLIDE_MS = 550;
const PULSE_MS = 650;
const SETTLE_MS = 300;
export const MAX_WAIT_MS = 5_000;

const reducedMotion = () => globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const SLIDER_REASONS: Partial<Record<ActionOutcome, string>> = {
	declined: "The user declined the change.",
	"timed out": "The user didn't answer the approval request in time.",
	interrupted: "The user took over the cursor.",
	stale_ref: "The ref is out of date. Take a new app_snapshot.",
	hidden: "The slider isn't visible.",
	disabled: "The slider is disabled.",
};

const labelOf = (el: Element) =>
	(el.getAttribute("aria-label") ?? el.getAttribute("title") ?? el.textContent ?? "").trim().slice(0, 80);

const captionFor = (action: Action, label: string) => {
	switch (action.kind) {
		case "click":
			return `Clicking ${label || "a control"}`;
		case "type":
			return `Typing in ${label || "a field"}`;
		case "select":
			return `Choosing in ${label || "a list"}`;
		case "slider":
			return `Setting ${label || "a slider"}`;
		case "scroll":
			return `Scrolling ${action.direction}`;
	}
};

export function createAppControl({ root, goTo, selectProject, tasksLabel }: AppControlDeps): AppControl {
	let refs = new Map<Ref, Element>();
	let version = 0;
	let queue: Promise<unknown> = Promise.resolve();

	const look = (): Screen => {
		const view = snapshot(root());
		refs = view.refs;
		version = view.version;
		bindRefSource({ isCurrent, resolve: (ref) => refs.get(ref) });
		return { text: view.text };
	};

	const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
		const turn = queue.then(work, work);
		queue = turn.catch(() => undefined);
		return turn;
	};

	const glideTo = async (el: Element, caption: string) => {
		showCursor(el, caption);
		await pause(reducedMotion() ? 100 : GLIDE_MS);
		return !wasTakenOver();
	};

	// While Lazify is asking the user, its popup is the only thing an action could reach.
	const perform = (ref: Ref, action: Action, approval?: Approval) =>
		action.kind !== "scroll" && pendingApprovals().length > 0 ? "refused" : act(version, ref, action, approval);

	const run = async (ref: Ref, action: Action): Promise<ActionOutcome> => {
		const el = refs.get(ref);
		if (!el?.isConnected) return "stale_ref";
		const caption = captionFor(action, labelOf(el));
		if (!(await glideTo(el, caption))) return "interrupted";

		let result = perform(ref, action);
		if (result === "needs_approval") {
			hideCursor();
			const decision = await guardAction(
				{ role: "control", label: labelOf(el), markedWrite: true },
				action,
				requestApproval,
			);
			if (decision !== "approved") return decision;
			if (!(await glideTo(el, caption))) return "interrupted";
			result = perform(ref, action, { ref, action });
		}
		if (result === "ok") await pause(reducedMotion() ? 100 : PULSE_MS);
		hideCursor();
		return result === "needs_approval" ? "refused" : result;
	};

	return {
		screens: listScreens,
		openTasks: (path) =>
			inTurn(async () => {
				const screen = resolveScreen({ route: "agents" });
				if (!screen.ok || !selectProject?.(path)) return false;
				goTo(`${screen.path}?project=${encodeURIComponent(path)}`);
				await pause(SETTLE_MS);
				const label = tasksLabel?.(path);
				if (!label) return false;
				const buttons = root().querySelectorAll<HTMLButtonElement>('[data-tour="monitor-tools"] button[aria-pressed]');
				const tasks = Array.from(buttons).find((button) => button.getAttribute("aria-label") === label);
				if (!tasks || tasks.disabled) return false;
				if (tasks.getAttribute("aria-pressed") !== "true") tasks.click();
				return true;
			}),
		look,
		screenshot: (options) => inTurn(() => takeScreenshot(root(), options)),
		navigate: (target) =>
			inTurn(async () => {
				const resolved = resolveScreen(target);
				if (!resolved.ok) return resolved;
				goTo(resolved.tab ? `${resolved.path}?section=${resolved.tab}` : resolved.path);
				await pause(SETTLE_MS);
				return { ok: true, screen: resolved.key, ...look() };
			}),
		act: (ref, action) =>
			inTurn(async () => {
				const el = refs.get(ref);
				const problem = action.kind === "slider" && el?.isConnected ? sliderProblem(el, action.value) : undefined;
				const outcome = problem ? "refused" : await run(ref, action);
				const reason = action.kind === "slider" ? (problem ?? SLIDER_REASONS[outcome]) : undefined;
				return { outcome, ...(reason && { reason }), ...look() };
			}),
		wait: (ms) =>
			inTurn(async () => {
				await pause(Math.min(Math.max(ms, 0), MAX_WAIT_MS));
				return look();
			}),
	};
}
