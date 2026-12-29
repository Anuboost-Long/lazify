// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode, useState } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { CodeContextMenu } from "@/shared/ui/code/menu/CodeContextMenu";
import { CommandPalette } from "@/shared/ui/command-palette/CommandPalette";
import { ContextMenu } from "@/shared/ui/ContextMenu";
import { BaseModal } from "@/shared/ui/modal/BaseModal";

beforeAll(() => {
	Element.prototype.scrollIntoView = () => undefined;
});

afterEach(() => {
	cleanup();
	document.body.style.overflow = "";
});

const escape = (target: Element | Window = window) => fireEvent.keyDown(target, { key: "Escape" });

describe("Escape with dialogs stacked", () => {
	it("closes only the dialog on top, whatever the parents re-render", () => {
		const closeLower = vi.fn();
		const closeUpper = vi.fn();
		const stack = (upper: boolean) => (
			<>
				<BaseModal open onClose={() => closeLower()}>
					lower
				</BaseModal>
				<BaseModal open={upper} onClose={() => closeUpper()}>
					upper
				</BaseModal>
			</>
		);
		const { rerender } = render(stack(false));
		rerender(stack(true));
		rerender(stack(true));

		escape();
		expect(closeUpper).toHaveBeenCalledTimes(1);
		expect(closeLower).not.toHaveBeenCalled();

		rerender(stack(false));
		escape();
		expect(closeLower).toHaveBeenCalledTimes(1);
	});

	it("keeps the dialog below when the one on top can't be cancelled", () => {
		const closeLower = vi.fn();
		render(
			<>
				<BaseModal open onClose={closeLower}>
					lower
				</BaseModal>
				<BaseModal open cancellable={false} onClose={() => undefined}>
					working
				</BaseModal>
			</>,
		);

		escape();
		expect(closeLower).not.toHaveBeenCalled();
	});

	it("closes a menu without closing the dialog it opened over", () => {
		const closeModal = vi.fn();
		const closeMenu = vi.fn();
		const at = { x: 1, y: 1 };
		const view = (Menu: typeof ContextMenu | typeof CodeContextMenu | null) => (
			<>
				<BaseModal open onClose={closeModal}>
					dialog
				</BaseModal>
				{Menu === ContextMenu ? (
					<ContextMenu position={at} items={[{ key: "a", label: "A", onSelect: vi.fn() }]} onClose={closeMenu} />
				) : null}
				{Menu === CodeContextMenu ? (
					<CodeContextMenu position={at} items={[{ id: "a", label: "A", onSelect: vi.fn() }]} onClose={closeMenu} />
				) : null}
			</>
		);
		const { rerender } = render(view(null));

		for (const Menu of [ContextMenu, CodeContextMenu]) {
			rerender(view(Menu));
			escape();
		}

		expect(closeMenu).toHaveBeenCalledTimes(2);
		expect(closeModal).not.toHaveBeenCalled();
	});

	it("leaves the dialog open when a field inside used the key, or an input method is composing", () => {
		const close = vi.fn();
		render(
			<BaseModal open onClose={close}>
				<input aria-label="field" onKeyDown={(event) => event.key === "Escape" && event.preventDefault()} />
				<input aria-label="other" />
			</BaseModal>,
		);

		escape(screen.getByLabelText("field"));
		fireEvent.keyDown(screen.getByLabelText("other"), { key: "Escape", isComposing: true });
		fireEvent.keyDown(screen.getByLabelText("other"), { key: "Escape", keyCode: 229 });
		expect(close).not.toHaveBeenCalled();

		escape(screen.getByLabelText("other"));
		expect(close).toHaveBeenCalledTimes(1);
	});
});

describe("focus around a dialog", () => {
	function Host({ autoFocus = false }: { autoFocus?: boolean }) {
		const [open, setOpen] = useState(false);
		return (
			<>
				<textarea aria-label="terminal" onKeyDown={(event) => event.key === "F1" && setOpen(true)} />
				<BaseModal open={open} onClose={() => setOpen(false)}>
					{open ? (
						<>
							<input aria-label="name" autoFocus={autoFocus} />
							<button type="button">Save</button>
						</>
					) : null}
				</BaseModal>
			</>
		);
	}

	it("takes focus from what is behind it and gives it back", () => {
		render(<Host />);
		const terminal = screen.getByLabelText("terminal");
		terminal.focus();
		fireEvent.keyDown(terminal, { key: "F1" });

		expect(document.activeElement).not.toBe(terminal);
		expect(document.activeElement?.contains(screen.getByLabelText("name"))).toBe(true);

		escape();
		expect(document.activeElement).toBe(terminal);
	});

	it("leaves an autofocused field alone, in strict mode too, and still returns focus", () => {
		render(
			<StrictMode>
				<Host autoFocus />
			</StrictMode>,
		);
		const terminal = screen.getByLabelText("terminal");
		terminal.focus();
		fireEvent.keyDown(terminal, { key: "F1" });
		expect(document.activeElement).toBe(screen.getByLabelText("name"));

		escape();
		expect(document.activeElement).toBe(terminal);
	});

	it("returns focus when the whole dialog is unmounted while open", () => {
		const view = (dialog: boolean) => (
			<>
				<textarea aria-label="terminal" />
				{dialog ? (
					<BaseModal open>
						<input aria-label="name" autoFocus />
					</BaseModal>
				) : null}
			</>
		);
		const { rerender } = render(view(false));
		screen.getByLabelText("terminal").focus();
		rerender(view(true));
		expect(document.activeElement).toBe(screen.getByLabelText("name"));
		rerender(view(false));
		expect(document.activeElement).toBe(screen.getByLabelText("terminal"));
	});

	it("does not pull focus back from where the closing action put it", () => {
		const view = (open: boolean) => (
			<>
				<textarea aria-label="terminal" />
				<input aria-label="next" />
				<BaseModal open={open}>body</BaseModal>
			</>
		);
		const { rerender } = render(view(false));
		screen.getByLabelText("terminal").focus();
		rerender(view(true));
		screen.getByLabelText("next").focus();
		rerender(view(false));
		expect(document.activeElement).toBe(screen.getByLabelText("next"));
	});

	it("keeps Tab inside, both ways", async () => {
		const user = userEvent.setup();
		render(
			<>
				<input aria-label="behind" />
				<BaseModal open onClose={() => undefined}>
					<input aria-label="name" autoFocus />
					<button type="button">Save</button>
				</BaseModal>
				<input aria-label="after" />
			</>,
		);
		const visited = new Set<Element | null>();
		for (const shift of [false, true]) {
			for (let press = 0; press < 5; press += 1) {
				await user.tab({ shift });
				visited.add(document.activeElement);
			}
		}

		expect(visited.has(screen.getByLabelText("behind"))).toBe(false);
		expect(visited.has(document.body)).toBe(false);
		expect(visited.has(screen.getByLabelText("name"))).toBe(true);
	});

	it("leaves Tab to a field that uses it", () => {
		render(
			<BaseModal open>
				<input aria-label="first" />
				<textarea aria-label="code" autoFocus onKeyDown={(event) => event.key === "Tab" && event.preventDefault()} />
			</BaseModal>,
		);
		fireEvent.keyDown(screen.getByLabelText("code"), { key: "Tab" });
		expect(document.activeElement).toBe(screen.getByLabelText("code"));
	});

	it("brings focus back when the browser's own Tab skips past the last field", async () => {
		render(
			<>
				<input aria-label="behind" />
				<BaseModal open>
					<input aria-label="name" autoFocus />
					<button type="button">Save</button>
				</BaseModal>
			</>,
		);
		// WebKit skips buttons unless keyboard navigation is on, so Tab from the last input leaves the dialog.
		fireEvent.keyDown(screen.getByLabelText("name"), { key: "Tab" });
		screen.getByLabelText("behind").focus();

		await waitFor(() => expect(document.activeElement).not.toBe(screen.getByLabelText("behind")));
	});
});

it("releases the page's scrolling once every dialog is closed, in any order", () => {
	const stack = (first: boolean, second: boolean) => (
		<>
			{first ? <BaseModal open>one</BaseModal> : null}
			{second ? <BaseModal open>two</BaseModal> : null}
		</>
	);
	const { rerender } = render(stack(true, false));
	rerender(stack(true, true));
	expect(document.body.style.overflow).toBe("hidden");
	rerender(stack(false, true));
	expect(document.body.style.overflow).toBe("hidden");
	rerender(stack(false, false));
	expect(document.body.style.overflow).not.toBe("hidden");
});

describe("command palette", () => {
	const palette = (props: Partial<Parameters<typeof CommandPalette<string>>[0]> = {}) => (
		<CommandPalette<string>
			open
			query=""
			placeholder="Search"
			emptyLabel="None"
			items={["one", "two", "three"]}
			getKey={(item) => item}
			renderItem={(item, active) => <span data-active={active}>{item}</span>}
			onQueryChange={() => undefined}
			onSelect={() => undefined}
			onClose={() => undefined}
			{...props}
		/>
	);
	const field = () => screen.getByPlaceholderText("Search");

	it("lets Enter and Escape finish a composition instead of acting on the list", () => {
		const onSelect = vi.fn();
		const onClose = vi.fn();
		render(palette({ onSelect, onClose }));

		fireEvent.keyDown(field(), { key: "Enter", isComposing: true });
		fireEvent.keyDown(field(), { key: "Enter", keyCode: 229 });
		fireEvent.keyDown(field(), { key: "Escape", isComposing: true });
		expect(onSelect).not.toHaveBeenCalled();
		expect(onClose).not.toHaveBeenCalled();
	});

	it("closes on Escape from a result row, and gives focus back", () => {
		const onClose = vi.fn();
		const view = (open: boolean) => (
			<>
				<textarea aria-label="editor" />
				{palette({ open, onClose })}
			</>
		);
		const { rerender } = render(view(false));
		screen.getByLabelText("editor").focus();
		rerender(view(true));
		expect(document.activeElement).toBe(field());

		escape(screen.getByText("two").closest("button")!);
		expect(onClose).toHaveBeenCalledTimes(1);

		rerender(view(false));
		expect(document.activeElement).toBe(screen.getByLabelText("editor"));
	});

	it("moves from the row that is lit after the list got shorter", () => {
		const { rerender } = render(palette());
		fireEvent.keyDown(field(), { key: "ArrowUp" });
		rerender(palette({ items: ["one", "two"] }));
		expect(screen.getByText("two").dataset.active).toBe("true");

		fireEvent.keyDown(field(), { key: "ArrowUp" });
		expect(screen.getByText("one").dataset.active).toBe("true");
	});
});
