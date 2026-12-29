// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

class FakeGuest extends EventTarget {
	url: string;
	title = "";
	closed = false;
	cutOut = vi.fn();
	place = vi.fn();
	show = vi.fn();
	reload = vi.fn();
	loadURL = vi.fn((_url: string): Promise<void> => Promise.resolve());
	constructor(url: string) {
		super();
		this.url = url;
	}
	close = () => {
		this.closed = true;
	};
	getURL = () => this.url;
	getTitle = () => this.title;
	canGoBack = () => false;
	canGoForward = () => false;
	getWebContentsId = () => 1;

	fire(type: string, detail: object = {}) {
		act(() => void this.dispatchEvent(Object.assign(new Event(type), detail)));
	}
	arrive(url: string, title: string) {
		this.fire("did-start-loading");
		this.url = url;
		this.title = title;
		if (title) this.fire("page-title-updated", { title });
		this.fire("did-navigate");
		this.fire("did-stop-loading");
	}
	retitle(title: string) {
		this.title = title;
		this.fire("page-title-updated", { title });
	}
}

const guests: FakeGuest[] = [];
vi.mock("@/platform/browser-view", () => ({
	openGuest: (_session: string, url: string) => {
		const guest = new FakeGuest(url);
		guests.push(guest);
		return guest;
	},
}));
vi.mock("react-i18next", async (importOriginal) => ({
	...(await importOriginal<typeof import("react-i18next")>()),
	useTranslation: () => ({ t: (key: string) => key, i18n: { resolvedLanguage: "en", language: "en" } }),
}));
globalThis.ResizeObserver ??= class {
	observe() {}
	disconnect() {}
} as unknown as typeof ResizeObserver;

const TABS_KEY = "lazify-browser-tabs";
const chainError = (message: string) => ({ code: "INTERNAL", message });

let openFromPage: (event: { url: string; background: boolean }) => void;
let lazify: Record<string, ReturnType<typeof vi.fn>>;

async function mount(visible = true) {
	const { BrowserSurface } = await import("@/features/browser/components/BrowserSurface");
	const view = render(<BrowserSurface visible={visible} />);
	await act(async () => {});
	return { ...view, setVisible: (next: boolean) => view.rerender(<BrowserSurface visible={next} />) };
}

const bar = () => screen.getByLabelText("browser.address") as HTMLInputElement;
const go = (address: string) => {
	fireEvent.change(bar(), { target: { value: address } });
	fireEvent.submit(bar().form as HTMLFormElement);
};
const click = (label: string) => fireEvent.click(screen.getByRole("button", { name: label }));
const press = (key: string) => fireEvent.keyDown(document.body, { key });
const isOpen = (label: string) =>
	screen.getAllByLabelText(label).some((element) => element.getAttribute("aria-expanded") === "true");
const savedHistory = () =>
	JSON.parse(localStorage.getItem("lazify-browser-history") ?? "[]") as { url: string; title: string }[];
const storeTabs = (...urls: string[]) =>
	localStorage.setItem(TABS_KEY, JSON.stringify(urls.map((url, index) => ({ id: `t${index}`, url, title: "" }))));

beforeEach(() => {
	localStorage.clear();
	guests.length = 0;
	vi.resetModules();
	const nothing = () => vi.fn().mockReturnValue(() => {});
	lazify = {
		onBrowserOpenTab: vi.fn((callback) => {
			openFromPage = callback;
			return () => {};
		}),
		onBrowserPopupBlocked: nothing(),
		onBrowserSwipeProgress: nothing(),
		onLazyShieldBlocked: nothing(),
		onPictureInPictureChanged: nothing(),
		getPictureInPictureState: vi.fn().mockResolvedValue({ open: false, url: null, source: null }),
		getLazyShieldState: vi.fn().mockResolvedValue({ enabled: false, ready: false, blocked: 0 }),
		setLazyShield: vi.fn(),
		toggleMediaPictureInPicture: vi.fn().mockResolvedValue("none"),
		listSessions: vi.fn().mockResolvedValue([]),
		ptyWrite: vi.fn(),
		openExternalUrl: vi.fn().mockResolvedValue(undefined),
	};
	Object.defineProperty(globalThis, "lazify", { configurable: true, value: lazify });
});

afterEach(() => {
	cleanup();
	vi.useRealTimers();
});

describe("the address bar", () => {
	it("keeps the page when Enter is pressed on an empty bar", async () => {
		storeTabs("https://a.test/");
		await mount();
		guests[0].fire("dom-ready");

		go("  ");

		expect(guests[0].loadURL).not.toHaveBeenCalled();
		expect(bar().value).toBe("https://a.test/");
	});

	it("shows where it is going while the page loads", async () => {
		storeTabs("https://a.test/");
		await mount();

		go("example.com");

		expect(bar().value).toBe("https://example.com");
	});

	it("follows the tab a page opens in front while the user was typing", async () => {
		storeTabs("https://a.test/");
		await mount();
		fireEvent.change(bar(), { target: { value: "half an addr" } });

		act(() => openFromPage({ url: "https://b.test/", background: false }));

		expect(bar().value).toBe("https://b.test/");
	});
});

describe("a page the view refuses", () => {
	it("says so when the view never came to be, and opens a new one on retry", async () => {
		storeTabs("https://a.test/");
		await mount();
		guests[0].fire("closed");
		expect(screen.getByText("browser.error_unknown_title")).toBeTruthy();

		click("browser.error_retry");

		expect(guests).toHaveLength(2);
		expect(screen.queryByText("browser.error_unknown_title")).toBeNull();
		guests[1].fire("dom-ready");
		expect(guests[1].loadURL).not.toHaveBeenCalled();
		guests[1].arrive("https://a.test/", "A");
		expect(screen.getByRole("button", { name: "A" })).toBeTruthy();
	});

	it("can still be sent somewhere else", async () => {
		storeTabs("https://a.test/");
		await mount();
		guests[0].fire("closed");

		go("example.com");

		expect(guests).toHaveLength(2);
		expect(guests[1].url).toBe("https://example.com");
		expect(screen.queryByText("browser.error_unknown_title")).toBeNull();
	});

	it("says why an address was not loaded, and tries that address again", async () => {
		storeTabs("https://a.test/");
		await mount();
		guests[0].fire("dom-ready");
		guests[0].loadURL.mockRejectedValueOnce(chainError("A view may not show this address"));

		await act(async () => go("localhost:1420"));
		expect(screen.getByText("A view may not show this address")).toBeTruthy();

		await act(async () => click("browser.error_retry"));
		expect(guests[0].loadURL).toHaveBeenLastCalledWith("http://localhost:1420");
		expect(guests[0].reload).not.toHaveBeenCalled();
		expect(screen.queryByText("A view may not show this address")).toBeNull();
	});
});

describe("a refusal that arrives late", () => {
	it("is not shown over the page asked for since", async () => {
		storeTabs("https://a.test/");
		await mount();
		guests[0].fire("dom-ready");
		let refuse = (_reason: unknown) => {};
		guests[0].loadURL.mockReturnValueOnce(new Promise((_resolve, reject) => (refuse = reject)));

		go("localhost:1420");
		go("example.com");
		await act(async () => refuse(chainError("Refused")));

		expect(screen.queryByText("Refused")).toBeNull();
	});
});

describe("titles and history", () => {
	it("does not leave the last page's title on a page without one", async () => {
		storeTabs("https://a.test/");
		await mount();
		guests[0].arrive("https://a.test/", "Page A");
		guests[0].arrive("https://b.test/", "");

		expect(screen.queryByText("Page A")).toBeNull();
		expect(screen.getByText("b.test")).toBeTruthy();
	});

	it("logs one visit for each page, however often two tabs change their titles", async () => {
		storeTabs("https://a.test/", "https://b.test/");
		await mount();
		guests[0].arrive("https://a.test/", "A");
		guests[1].arrive("https://b.test/", "B");
		for (let count = 1; count <= 5; count++) {
			guests[0].retitle(`(${count}) A`);
			guests[1].retitle(`(${count}) B`);
		}

		expect(savedHistory().map(({ url, title }) => [url, title])).toEqual([
			["https://b.test/", "(5) B"],
			["https://a.test/", "(5) A"],
		]);
	});

	it("logs a page again when it is visited again", async () => {
		storeTabs("https://a.test/");
		await mount();
		guests[0].arrive("https://a.test/", "A");
		guests[0].arrive("https://b.test/", "B");
		guests[0].arrive("https://a.test/", "A");

		expect(savedHistory().map(({ url }) => url)).toEqual(["https://a.test/", "https://b.test/", "https://a.test/"]);
	});

	it("does not bring back a cleared page when its title changes", async () => {
		storeTabs("https://a.test/");
		await mount();
		guests[0].arrive("https://a.test/", "A");
		click("browser.history");
		click("browser.history_clear");
		guests[0].retitle("(1) A");

		expect(savedHistory()).toEqual([]);
	});
});

describe("Escape", () => {
	it("closes the panel over the history tab before the tab", async () => {
		storeTabs("https://a.test/");
		await mount();
		click("browser.history");
		click("browser.history_expand");
		click("lazy_shield.title");

		press("Escape");
		expect(isOpen("lazy_shield.title")).toBe(false);
		expect(screen.getAllByText("browser.history").length).toBeGreaterThan(0);

		press("Escape");
		expect(screen.queryByText("browser.history")).toBeNull();
	});

	it("leaves the history tab alone from another screen", async () => {
		const { setVisible } = await mount();
		click("browser.history");
		click("browser.history_expand");
		setVisible(false);

		press("Escape");

		expect(screen.getAllByText("browser.history").length).toBeGreaterThan(0);
	});

	it("closes one panel at a time", async () => {
		storeTabs("https://a.test/");
		await mount();
		click("browser.history");
		click("lazy_shield.title");

		press("Escape");

		expect(isOpen("lazy_shield.title")).toBe(false);
		expect(isOpen("browser.history")).toBe(true);
	});
});

describe("panels", () => {
	it.each(["browser.history", "lazy_shield.title", "browser.send_to_agent"])(
		"closes %s when the user leaves the browser",
		async (label) => {
			storeTabs("https://a.test/");
			const { setVisible } = await mount();
			await act(async () => click(label));
			expect(guests[0].cutOut.mock.lastCall?.[0]).toHaveLength(1);

			setVisible(false);

			expect(isOpen(label)).toBe(false);
			expect(guests[0].cutOut.mock.lastCall?.[0]).toHaveLength(0);
		},
	);

	it("closes on an outside click and on losing the window's focus", async () => {
		await mount();
		click("browser.history");
		fireEvent.mouseDown(document.body);
		expect(isOpen("browser.history")).toBe(false);

		click("browser.history");
		fireEvent(globalThis as unknown as Window, new Event("blur"));
		expect(isOpen("browser.history")).toBe(false);
	});
});

describe("Lazy Shield", () => {
	it("says why it could not be switched, and shows what is really on", async () => {
		await mount();
		lazify.setLazyShield.mockRejectedValue(chainError("The lists could not be fetched"));
		click("lazy_shield.title");

		await act(async () => void fireEvent.click(screen.getByRole("checkbox")));

		expect(screen.getByText("The lists could not be fetched")).toBeTruthy();
		expect(lazify.getLazyShieldState).toHaveBeenCalledTimes(2);
		expect((screen.getByRole("checkbox") as HTMLInputElement).disabled).toBe(false);
	});
});

describe("sending a page to an agent", () => {
	it("does not claim nothing is running when the list could not be read", async () => {
		storeTabs("https://a.test/");
		await mount();
		lazify.listSessions.mockRejectedValue(chainError("Terminals did not answer"));

		await act(async () => click("browser.send_to_agent"));

		expect(screen.getByText("Terminals did not answer")).toBeTruthy();
		expect(screen.queryByText("browser.no_agents_running")).toBeNull();
	});

	it("keeps the tick for the second send its full time", async () => {
		storeTabs("https://a.test/");
		await mount();
		lazify.listSessions.mockResolvedValue([
			{ runId: "one", scriptName: "Claude", projectName: "P", isAgent: true, waiting: false },
		]);
		vi.useFakeTimers();
		const button = () => screen.getByRole("button", { name: "browser.send_to_agent" });
		const send = async () => {
			await act(async () => click("browser.send_to_agent"));
			fireEvent.click(screen.getByText("Claude"));
		};
		await send();
		act(() => void vi.advanceTimersByTime(1500));
		await send();
		act(() => void vi.advanceTimersByTime(1000));

		expect(button().className).toContain("text-accent");
		act(() => void vi.advanceTimersByTime(1000));
		expect(button().className).not.toContain("text-accent");
		expect(lazify.ptyWrite).toHaveBeenLastCalledWith("one", "https://a.test/ ");
	});
});

describe("the picture-in-picture notice", () => {
	it("stays with the tab it is about", async () => {
		storeTabs("https://a.test/", "https://b.test/");
		await mount();
		guests[0].fire("dom-ready");
		await act(async () => click("browser.pip_media"));
		expect(screen.getByText("browser.pip_no_media")).toBeTruthy();

		click("b.test");

		expect(screen.queryByText("browser.pip_no_media")).toBeNull();
	});
});

describe("closing tabs", () => {
	it("closes every view and ignores what a closed page still says", async () => {
		storeTabs("https://a.test/", "https://b.test/");
		await mount();
		for (const _ of guests) fireEvent.click(screen.getAllByRole("button", { name: "global_term.close" })[0]);
		guests[0].arrive("https://late.test/", "Late");

		expect(guests.every((guest) => guest.closed)).toBe(true);
		expect(savedHistory()).toEqual([]);
		expect(screen.queryByText("Late")).toBeNull();
	});
});
