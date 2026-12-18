// @vitest-environment jsdom
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AgentCursor } from "@/features/agents/components/assistant/agent-cursor/AgentCursor";
import * as actions from "@/features/agents/lib/app-control/actions";

afterEach(() => {
	cleanup();
	document.body.innerHTML = "";
});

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
});
