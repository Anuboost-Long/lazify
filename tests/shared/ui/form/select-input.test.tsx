// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, expect, it, vi } from "vitest";
import "@/i18n/i18n";
import { act as assist, bindRefSource } from "@/features/agents/lib/app-control/actions";
import { isCurrent, snapshot } from "@/features/agents/lib/app-control/snapshot";
import { SelectInput } from "@/shared/ui/form/SelectInput";
import { BaseModal } from "@/shared/ui/modal/BaseModal";

import { pickOption } from "./pick-option";

vi.mock("@chain/sdk", () => ({ desktop: {} }));

const options = [
	{ value: "a", label: "Alpha" },
	{ value: "b", label: "Beta", disabled: true },
	{ value: "g", label: "Gamma", group: "More" },
	{ value: "d", label: "Delta", group: "More" },
];
const onChange = vi.fn();

function Picker() {
	const [value, setValue] = useState("a");
	return (
		<label>
			Letter
			<SelectInput
				aria-label="Letter"
				value={value}
				options={options}
				onChange={(next) => {
					onChange(next);
					setValue(next);
				}}
			/>
		</label>
	);
}

const field = () => screen.getByRole<HTMLButtonElement>("combobox", { name: "Letter" });
const press = (key: string) => fireEvent.keyDown(field(), { key });
const activeLabel = () => document.getElementById(field().getAttribute("aria-activedescendant") ?? "")?.textContent;

afterEach(() => {
	cleanup();
	onChange.mockClear();
	bindRefSource(undefined);
});

it("opens its own list, marks the current choice, and closes on a choice even inside a label", () => {
	const { container } = render(<Picker />);
	expect(container.querySelector("select")).toBeNull();
	expect(screen.queryByRole("listbox")).toBeNull();

	fireEvent.click(field());
	expect(screen.getByRole("option", { name: "Alpha" }).getAttribute("aria-selected")).toBe("true");
	expect(screen.getAllByText("More")).toHaveLength(1);
	fireEvent.click(screen.getByRole("option", { name: "Beta" }));
	expect(onChange).not.toHaveBeenCalled();

	fireEvent.click(screen.getByRole("option", { name: "Gamma" }));
	expect(onChange).toHaveBeenCalledExactlyOnceWith("g");
	expect(screen.queryByRole("listbox")).toBeNull();
	expect(field().textContent).toBe("Gamma");

	pickOption(field(), "g");
	expect(onChange).toHaveBeenCalledTimes(1);
});

it("works from the keyboard and skips what can't be chosen", () => {
	render(<Picker />);
	press("ArrowDown");
	expect(activeLabel()).toBe("Alpha");
	press("ArrowDown");
	expect(activeLabel()).toBe("Gamma");
	press("End");
	expect(activeLabel()).toBe("Delta");
	press("ArrowDown");
	expect(activeLabel()).toBe("Delta");
	press("Home");
	press("g");
	press("a");
	expect(activeLabel()).toBe("Gamma");
	press("Enter");
	expect(onChange).toHaveBeenCalledExactlyOnceWith("g");
});

it("closes on Tab, on leaving the field, and on a press outside, without choosing", () => {
	render(<Picker />);
	for (const leave of [() => press("Tab"), () => fireEvent.blur(field()), () => fireEvent.pointerDown(document.body)]) {
		fireEvent.click(field());
		expect(screen.getByRole("listbox")).toBeTruthy();
		leave();
		expect(screen.queryByRole("listbox")).toBeNull();
	}
	expect(onChange).not.toHaveBeenCalled();
});

it("takes Escape for itself, leaving the dialog around it open", () => {
	const onClose = vi.fn();
	render(
		<BaseModal open onClose={onClose}>
			<Picker />
		</BaseModal>,
	);
	fireEvent.click(field());
	press("Escape");
	expect(screen.queryByRole("listbox")).toBeNull();
	expect(onClose).not.toHaveBeenCalled();
	press("Escape");
	expect(onClose).toHaveBeenCalledOnce();
});

it("can be read and chosen from by the assistant while it is closed", () => {
	render(<Picker />);
	const shot = snapshot(document.body);
	bindRefSource({ isCurrent, resolve: (ref) => shot.refs.get(ref) });
	expect(shot.text).toContain('combobox "Letter" value="Alpha" options=["Alpha","Beta","Gamma","Delta"]');

	let results: string[] = [];
	act(() => {
		results = ["Beta", "missing", "Delta"].map((value) => assist(shot.version, "e1", { kind: "select", value }));
	});
	expect(results).toEqual(["refused", "refused", "ok"]);
	expect(onChange).toHaveBeenCalledExactlyOnceWith("d");
});
