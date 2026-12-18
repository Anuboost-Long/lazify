// @vitest-environment jsdom
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AgentCursor } from "@/features/agents/components/assistant/agent-cursor/AgentCursor";
import { AgentCursorLayer } from "@/features/agents/components/assistant/agent-cursor/AgentCursorLayer";
import * as actions from "@/features/agents/lib/app-control/actions";
import { hideCursor, showCursor } from "@/features/agents/lib/app-control/cursor";
import { clearLeaders, reserveLeader } from "@/features/agents/lib/swarm/swarm-leaders";
import i18n from "@/i18n/i18n";
import { translation } from "@/i18n/translation";

afterEach(() => {
	cleanup();
	hideCursor();
	clearLeaders();
	document.body.innerHTML = "";
});

const placed = (button: HTMLElement, left: number, top: number) => {
	button.getBoundingClientRect = () => ({ left, top, width: 100, height: 20 }) as DOMRect;
	return button;
};
const pointer = (container: HTMLElement) => container.querySelector<HTMLElement>("[style*=translate3d]");
const REST = `translate3d(${globalThis.innerWidth - 40}px, ${globalThis.innerHeight - 40}px, 0)`;

const target = () => {
	const button = document.createElement("button");
	button.textContent = "Save";
	document.body.append(button);
	return button;
};

describe("AgentCursor", () => {
	it("announces the caption and ignores pointer events", () => {
		const { container, getByRole } = render(
			<AgentCursor caption="Opening Settings" target={target()} onTakeover={vi.fn()} />,
		);
		expect(getByRole("status").textContent).toBe("Opening Settings");
		expect(container.firstElementChild?.className).toContain("pointer-events-none");
	});

	it("shortens its animation under prefers-reduced-motion", () => {
		const { container } = render(<AgentCursor caption="Go" target={target()} onTakeover={vi.fn()} />);
		const moving = container.querySelector("[style*=translate3d]");
		expect(moving?.className).toContain("motion-reduce:duration-100");
	});

	it("calls onTakeover on Escape", () => {
		const onTakeover = vi.fn();
		render(<AgentCursor caption="Go" target={target()} onTakeover={onTakeover} />);
		fireEvent.keyDown(globalThis as unknown as Window, { key: "Escape" });
		expect(onTakeover).toHaveBeenCalledOnce();
	});

	it("calls onTakeover on real (trusted) input but not on synthetic input", () => {
		const onTakeover = vi.fn();
		const handlers: EventListener[] = [];
		const add = globalThis.addEventListener.bind(globalThis);
		vi.spyOn(globalThis, "addEventListener").mockImplementation((type, handler, options) => {
			if (type === "pointerdown") handlers.push(handler as EventListener);
			add(type, handler, options);
		});
		render(<AgentCursor caption="Go" target={target()} onTakeover={onTakeover} />);
		fireEvent.pointerDown(document.body);
		expect(onTakeover).not.toHaveBeenCalled();
		const trusted = new Proxy(new Event("pointerdown"), {
			get: (event, key) =>
				key === "isTrusted" ? true : (Reflect.get(event, key).bind?.(event) ?? Reflect.get(event, key)),
		});
		for (const handler of handlers) handler(trusted);
		expect(onTakeover).toHaveBeenCalledOnce();
	});

	it("does not listen for takeover without a target", () => {
		const onTakeover = vi.fn();
		render(<AgentCursor caption="" target={null} onTakeover={onTakeover} />);
		fireEvent.keyDown(globalThis as unknown as Window, { key: "Escape" });
		expect(onTakeover).not.toHaveBeenCalled();
	});

	it("never calls act", () => {
		const spy = vi.spyOn(actions, "act");
		const onTakeover = vi.fn();
		const button = target();
		const onClick = vi.fn();
		button.addEventListener("click", onClick);
		render(<AgentCursor caption="Go" target={button} onTakeover={onTakeover} />);
		fireEvent.keyDown(globalThis as unknown as Window, { key: "Escape" });
		expect(spy).not.toHaveBeenCalled();
		expect(onClick).not.toHaveBeenCalled();
	});

	it("stays hidden until the assistant starts", () => {
		const { container } = render(<AgentCursor caption="" target={null} onTakeover={vi.fn()} />);
		expect(pointer(container)).toBeNull();
	});

	it("rests in the corner, named, once the assistant has started", () => {
		const { container } = render(
			<AgentCursor caption="" name="AI assistant" started target={null} onTakeover={vi.fn()} />,
		);
		expect(pointer(container)?.style.transform).toBe(REST);
		expect(pointer(container)?.className).toContain("opacity-100");
		expect(pointer(container)?.textContent).toBe("AI assistant");
		expect(container.firstElementChild?.className).toContain("pointer-events-none");
	});

	it("moves to the target's centre and stays there once the action ends", () => {
		const button = placed(target(), 200, 300);
		const props = { name: "AI assistant", started: true, onTakeover: vi.fn() };
		const { container, rerender } = render(<AgentCursor caption="" target={null} {...props} />);
		rerender(<AgentCursor caption="Clicking Save" target={button} {...props} />);
		expect(pointer(container)?.style.transform).toBe("translate3d(250px, 310px, 0)");
		expect(pointer(container)?.textContent).toBe("Clicking Save");
		rerender(<AgentCursor caption="" target={null} {...props} />);
		expect(pointer(container)?.style.transform).toBe("translate3d(250px, 310px, 0)");
		expect(pointer(container)?.className).toContain("opacity-100");
		expect(pointer(container)?.textContent).toBe("AI assistant");
	});

	it("moves on to the next target from where it stayed", () => {
		const first = placed(target(), 200, 300);
		const second = placed(target(), 500, 100);
		const props = { started: true, onTakeover: vi.fn() };
		const { container, rerender } = render(<AgentCursor caption="Clicking Save" target={first} {...props} />);
		rerender(<AgentCursor caption="" target={null} {...props} />);
		rerender(<AgentCursor caption="Clicking Usage" target={second} {...props} />);
		expect(pointer(container)?.style.transform).toBe("translate3d(550px, 110px, 0)");
		rerender(<AgentCursor caption="" target={null} {...props} />);
		expect(pointer(container)?.style.transform).toBe("translate3d(550px, 110px, 0)");
	});

	it("stays where it was when the target leaves the screen", () => {
		const button = placed(target(), 200, 300);
		const props = { started: true, onTakeover: vi.fn() };
		const { container, rerender } = render(<AgentCursor caption="Clicking Close" target={button} {...props} />);
		button.remove();
		placed(button, 0, 0);
		fireEvent.scroll(document);
		fireEvent(globalThis as unknown as Window, new Event("resize"));
		expect(pointer(container)?.style.transform).toBe("translate3d(250px, 310px, 0)");
		rerender(<AgentCursor caption="" target={null} {...props} />);
		expect(pointer(container)?.style.transform).toBe("translate3d(250px, 310px, 0)");
		expect(pointer(container)?.className).toContain("opacity-100");
	});

	it("is pulled back inside a window that shrinks past where it stayed", () => {
		const button = placed(target(), 900, 700);
		const props = { started: true, onTakeover: vi.fn() };
		const { container, rerender } = render(<AgentCursor caption="Clicking Save" target={button} {...props} />);
		rerender(<AgentCursor caption="" target={null} {...props} />);
		expect(pointer(container)?.style.transform).toBe("translate3d(950px, 710px, 0)");
		const { innerWidth, innerHeight } = globalThis;
		try {
			Object.assign(globalThis, { innerWidth: 600, innerHeight: 400 });
			fireEvent(globalThis as unknown as Window, new Event("resize"));
			expect(pointer(container)?.style.transform).toBe("translate3d(580px, 380px, 0)");
		} finally {
			Object.assign(globalThis, { innerWidth, innerHeight });
		}
	});
});

describe("AgentCursorLayer", () => {
	it("shows the cursor while a lead is live and follows the action's target", () => {
		const { container } = render(<AgentCursorLayer />);
		expect(pointer(container)).toBeNull();
		act(() => void reserveLeader("k", "claude", true).bind("run", "/p"));
		expect(pointer(container)?.style.transform).toBe(REST);
		expect(pointer(container)?.textContent).toBe(i18n.t(translation.Agents.AssistantName));
		const button = placed(target(), 10, 20);
		act(() => showCursor(button, "Clicking Save"));
		expect(pointer(container)?.style.transform).toBe("translate3d(60px, 30px, 0)");
		act(() => hideCursor());
		expect(pointer(container)?.style.transform).toBe("translate3d(60px, 30px, 0)");
		expect(pointer(container)?.className).toContain("opacity-100");
		act(() => clearLeaders());
		expect(pointer(container)?.className).toContain("opacity-0");
	});
});
