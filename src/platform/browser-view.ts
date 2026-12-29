import {
	desktop,
	type BrowserViewBounds,
	type BrowserViewCreateOptions,
	type BrowserViewCutout,
	type BrowserViewLoadFailure,
	type BrowserViewNavigationRequest,
	type BrowserViewNewWindow,
	type BrowserViewState,
	type ChainError,
} from "@chain/sdk";

import {
	USER_ACTIVATION_MS,
	decideBrowserNavigation,
	decideBrowserNewWindow,
	decidePreviewNavigation,
	decidePreviewNewWindow,
	type BrowserGuestContext,
	type GuestDecision,
} from "@/shared/lib/browser/guest-policy";
import { siteOf, type BlockedPopup } from "@/shared/lib/browser/popup-policy";
import { BROWSER_SESSION, PREVIEW_SESSION } from "@/shared/lib/browser/preview-guard";
import { logError } from "@/shared/lib/diagnostics/logger";
import { toggleMediaPictureInPicture as toggleIn, type MediaPipResult } from "@/shared/lib/media/media-pip";

import { appDataPath, readTextFile, writeTextFile } from "./folders";
import { isBlockedPopup, startLazyShield } from "./lazy-shield";
import { openExternalUrl } from "./system";

export type GuestSession = "browser" | "preview";

/** Native code measures input when it arrives and Lazify reads it a moment later; one click must not count twice. */
const SAME_INPUT_MS = 50;

/**
 * One embedded page, driven the way the ported renderer drove Electron's
 * `<webview>`: the same methods, and the same events dispatched on it. Every
 * call is queued behind the view's creation, so a page can drive it at once.
 */
export class Guest extends EventTarget {
	readonly #id: Promise<string>;
	#state: BrowserViewState;
	/** The page the view shows, which `state.url` stops being the moment a load starts. */
	#pageUrl: string;
	/**
	 * An address that failed to load. WebKit leaves the view on the page before
	 * it, where Chromium showed an error page at the failed address; this keeps
	 * Chromium's answer, so the address bar and "Try again" mean the failed one.
	 */
	#failedUrl: string | null = null;
	#spentInputAt = 0;
	#closed = false;
	#heardState = false;

	constructor(
		readonly session: GuestSession,
		/** Stands in for Electron's `webContents` id where the bridge passes one. */
		readonly handle: number,
		url: string,
		id: Promise<string>,
		/** In a window of its own above every app, where a popup has no tab to become. */
		readonly floating = false,
	) {
		super();
		this.#state = { id: "", url, title: "", loading: true, canGoBack: false, canGoForward: false };
		this.#pageUrl = url;
		this.#id = id;
	}

	/** The view exists now: route its events here, or close it if the page already let go. */
	attach(id: string) {
		guests.set(id, this);
		if (this.#closed) this.close();
		else {
			this.#emit("dom-ready");
			if (!this.#state.loading) return;

			this.#emit("did-start-loading");
			// A page can finish before its view's id arrives here to route its events by.
			void this.#id
				.then(() => desktop.browserView.state(id))
				.then((state) => {
					if (!this.#heardState) this.receiveState(state);
				})
				.catch(() => undefined);
		}
	}

	getURL = () => this.#failedUrl ?? this.#state.url;
	getTitle = () => (this.#failedUrl ? hostOf(this.#failedUrl) : this.#state.title);
	canGoBack = () => this.#state.canGoBack;
	canGoForward = () => this.#state.canGoForward;

	loadURL = (url: string) => this.#id.then((id) => desktop.browserView.load(id, url));
	reload = () =>
		this.#drive((id) =>
			this.#failedUrl ? desktop.browserView.load(id, this.#failedUrl) : desktop.browserView.reload(id),
		);
	stop = () => this.#drive((id) => desktop.browserView.stop(id));
	goBack = () => this.#drive((id) => desktop.browserView.back(id));
	goForward = () => this.#drive((id) => desktop.browserView.forward(id));

	place = (bounds: BrowserViewBounds) => this.#drive((id) => desktop.browserView.setBounds(id, bounds));
	show = (visible: boolean) => this.#drive((id) => desktop.browserView.setVisible(id, visible));
	cutOut = (cutouts: BrowserViewCutout[]) => this.#drive((id) => desktop.browserView.setCutouts(id, cutouts));

	close() {
		this.#closed = true;
		byHandle.delete(this.handle);
		void this.#id
			.then((id) => {
				guests.delete(id);
				return desktop.browserView.close(id);
			})
			.catch(() => undefined);
	}

	/** WebKit has no programmatic inspector; the preview's view is inspectable from its right-click menu. */
	openDevTools = () => undefined;
	closeDevTools = () => undefined;
	isDevToolsOpened = () => false;

	/** Runs an async function body in the page and every nested frame, as if the user had just clicked. */
	runInFrames = (body: string) => this.#id.then((id) => desktop.browserView.runInFrames(id, body));
	getWebContentsId = () => this.handle;

	receiveState(next: BrowserViewState) {
		const previous = this.#state;
		this.#heardState = true;
		this.#state = next;
		if (!next.loading) this.#pageUrl = next.url;

		if (next.loading && !previous.loading) {
			this.#failedUrl = null;
			this.#emit("did-start-loading");
		}
		if (next.title && next.title !== previous.title) this.#emit("page-title-updated", { title: next.title });
		if (!next.loading && (previous.loading || next.url !== previous.url))
			this.#emit("did-navigate", { url: this.getURL() });
		if (!next.loading && previous.loading) this.#emit("did-stop-loading");
	}

	receiveFailure({ url, reason, description, nativeCode }: BrowserViewLoadFailure) {
		this.#failedUrl = url;
		this.#emit("did-fail-load", {
			reason,
			errorCode: nativeCode,
			errorDescription: description,
			validatedURL: url,
			isMainFrame: true,
		});
		this.#emit("did-navigate", { url });
	}

	receiveCrash() {
		this.#emit("crashed");
	}

	/** The user closed the floating window, or the view never came to be. */
	receiveClose(id?: string) {
		this.#closed = true;
		if (id) guests.delete(id);
		byHandle.delete(this.handle);
		this.#emit("closed");
	}

	decideNavigation(request: BrowserViewNavigationRequest) {
		const decision =
			this.session === "browser" ? decideBrowserNavigation(request, this.#context()) : decidePreviewNavigation(request);

		void desktop.browserView.answer(request.requestId, decision.action === "allow").catch(() => undefined);
		carryOut(decision);
	}

	decideNewWindow(request: BrowserViewNewWindow) {
		carryOut(
			this.session === "browser" && !this.floating
				? decideBrowserNewWindow(request, this.#context())
				: decidePreviewNewWindow(request),
		);
	}

	#context(): BrowserGuestContext {
		return {
			pageUrl: this.#pageUrl,
			isOpenerAllowed,
			isBlockedPopup,
			spendUserActivation: (inputAgeMs) => {
				if (inputAgeMs === null || inputAgeMs > USER_ACTIVATION_MS) return false;

				const inputAt = Date.now() - inputAgeMs;
				if (inputAt <= this.#spentInputAt + SAME_INPUT_MS) return false;

				this.#spentInputAt = inputAt;
				return true;
			},
		};
	}

	#drive(call: (id: string) => Promise<void>) {
		void this.#id.then(call).catch(() => undefined);
	}

	#emit(type: string, detail: Record<string, unknown> = {}) {
		this.dispatchEvent(Object.assign(new Event(type), detail));
	}
}

/** What Chromium titled its error page: the host that failed. */
function hostOf(url: string): string {
	try {
		return new URL(url).host;
	} catch {
		return url;
	}
}

/**
 * How long a browser page waits for Lazy Shield before loading anyway. A page
 * whose first scripts arrived unfiltered and whose later ones did not is its
 * own kind of broken, so the first load waits — but not so long that a cold
 * shield is the worse failure of the two.
 */
const SHIELD_WAIT_MS = 5000;

const shieldFirst = () =>
	Promise.race([startLazyShield(), new Promise<void>((resolve) => setTimeout(resolve, SHIELD_WAIT_MS))]);

const guests = new Map<string, Guest>();
const byHandle = new Map<number, Guest>();
let nextHandle = 1;

export function openGuest(session: GuestSession, url: string, bounds: BrowserViewBounds, visible: boolean): Guest {
	return create(session, url, { bounds, visible, decideNavigation: true, allowFullscreen: true });
}

/**
 * The page in a small window that stays above every app. The browser page's
 * floater goes wherever its page goes, as Electron's did; the preview's is
 * still the preview, held to this machine.
 */
export function openFloatingGuest(session: GuestSession, url: string): Guest {
	return create(session, url, { floating: {}, decideNavigation: session === "preview" });
}

function create(
	session: GuestSession,
	url: string,
	placement: Pick<BrowserViewCreateOptions, "bounds" | "floating" | "visible" | "decideNavigation" | "allowFullscreen">,
): Guest {
	listenToViews();

	const id = Promise.all([loadAllowedOpeners(), session === "browser" ? shieldFirst() : undefined]).then(() =>
		desktop.browserView.create({
			url,
			session: session === "browser" ? BROWSER_SESSION : PREVIEW_SESSION,
			...placement,
			swipeNavigation: session === "browser",
			inspectable: session === "preview",
			allowPictureInPicture: true,
		}),
	);
	const guest = new Guest(session, nextHandle++, url, id, placement.floating !== undefined);
	byHandle.set(guest.handle, guest);
	id.then(
		(viewId) => guest.attach(viewId),
		(error) => {
			logError("browser", "A page couldn't be placed in the window", error);
			guest.receiveClose();
		},
	);

	return guest;
}

let listening = false;

/** One subscription per event for every view, each routed to its guest by id. */
function listenToViews() {
	if (listening) return;
	listening = true;

	desktop.browserView.onState((state) => guests.get(state.id)?.receiveState(state));
	desktop.browserView.onLoadFailed((failure) => guests.get(failure.id)?.receiveFailure(failure));
	desktop.browserView.onCrash((crash) => guests.get(crash.id)?.receiveCrash());
	desktop.browserView.onClose(({ id }) => guests.get(id)?.receiveClose(id));
	desktop.browserView.onNavigationRequest((request) => {
		const guest = guests.get(request.id);
		if (guest) guest.decideNavigation(request);
		else void desktop.browserView.answer(request.requestId, false).catch(() => undefined);
	});
	desktop.browserView.onNewWindow((request) => guests.get(request.id)?.decideNewWindow(request));
}

export function toggleMediaPictureInPicture(handle: number): Promise<MediaPipResult> {
	const guest = byHandle.get(handle);
	return guest ? toggleIn(guest.runInFrames) : Promise.resolve("none");
}

const openTabListeners = new Set<(event: { url: string; background: boolean }) => void>();
const blockedPopupListeners = new Set<(blocked: BlockedPopup) => void>();

function carryOut(decision: GuestDecision) {
	switch (decision.action) {
		case "open-tab":
			openTabListeners.forEach((listener) => listener({ url: decision.url, background: decision.background }));
			break;
		case "hold":
			blockedPopupListeners.forEach((listener) => listener(decision.blocked));
			break;
		case "open-externally":
			void openExternalUrl(decision.url).catch(() => undefined);
			break;
		default:
			break;
	}
}

function subscribe<T>(listeners: Set<T>, listener: T): () => void {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

export const onBrowserOpenTab = (callback: (event: { url: string; background: boolean }) => void) =>
	subscribe(openTabListeners, callback);

export const onBrowserPopupBlocked = (callback: (blocked: BlockedPopup) => void) =>
	subscribe(blockedPopupListeners, callback);

// ── Sites trusted with popups ────────────────────────────────────────────────
// Keyed by the site doing the opening, the same thing a browser remembers.
// Electron's `popup-allowlist.json`, carried over by the first-launch import.

const ALLOW_FILE = "popup-allowlist.json";
/** Whether the saved sites are known; false leaves the file alone and has the next caller read it again. */
let allowedOpeners: Promise<boolean> | null = null;
let allowedSites = new Set<string>();

const allowPath = async () => `${await appDataPath()}/${ALLOW_FILE}`;

function savedSites(text: string | null): string[] {
	try {
		const { sites } = JSON.parse(text ?? "{}") as { sites?: unknown };
		return Array.isArray(sites) ? sites.filter((site): site is string => typeof site === "string") : [];
	} catch {
		return [];
	}
}

function loadAllowedOpeners(): Promise<boolean> {
	allowedOpeners ??= allowPath()
		.then(readTextFile)
		.then(
			(text) => {
				allowedSites = new Set([...savedSites(text), ...allowedSites]);
				return true;
			},
			(error: unknown) => {
				if ((error as Partial<ChainError> | null)?.code === "INVALID_ARGUMENT") return true;
				allowedOpeners = null;
				return false;
			},
		);

	return allowedOpeners;
}

function isOpenerAllowed(sourceUrl: string): boolean {
	const site = siteOf(sourceUrl);
	return site !== "" && allowedSites.has(site);
}

/** Remembers that the page's site may open popups from now on. */
export async function allowPopupsFrom(sourceUrl: string): Promise<void> {
	const site = siteOf(sourceUrl);
	if (!site) return;

	const savedSitesKnown = await loadAllowedOpeners();
	if (allowedSites.has(site)) return;
	allowedSites.add(site);
	if (!savedSitesKnown) return;

	try {
		await writeTextFile(await allowPath(), JSON.stringify({ sites: [...allowedSites] }));
	} catch {
		// The allowance still holds for this run; only its memory is lost.
	}
}
