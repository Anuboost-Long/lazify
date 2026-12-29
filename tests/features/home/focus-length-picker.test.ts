// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FocusLengthPicker } from "@/features/home/desktop/widgets/FocusLengthPicker";

vi.mock("react-i18next", async (importOriginal) => ({
	...(await importOriginal<typeof import("react-i18next")>()),
	useTranslation: () => ({
		t: (key: string) => key,
		i18n: { resolvedLanguage: "en", language: "en" },
	}),
}));

let anchor: HTMLButtonElement;

beforeEach(() => {
	// jsdom does not scroll; the wheel's position is not what is under test.
	Element.prototype.scrollTo = vi.fn();
	anchor = document.body.appendChild(document.createElement("button"));
});

afterEach(() => {
	cleanup();
	anchor.remove();
});

const renderPicker = (minutes = 25) => {
	const onChange = vi.fn();
	const onClose = vi.fn();
	render(createElement(FocusLengthPicker, { minutes, anchor, onChange, onClose }));
	return {
		onChange,
		onClose,
		hours: screen.getByRole("spinbutton", { name: "home.timer_hours" }) as HTMLInputElement,
		minutesField: screen.getByRole("spinbutton", { name: "home.timer_minutes" }) as HTMLInputElement,
	};
};

const retype = async (field: HTMLElement, value: string) => {
	await userEvent.clear(field);
	await userEvent.type(field, `${value}{Enter}`);
};

describe("focus length picker", () => {
	it("opens on the current length split into hours and minutes", () => {
		const { hours, minutesField } = renderPicker(95);

		expect(hours.value).toBe("1");
		expect(minutesField.value).toBe("35");
	});

	it("sets hours and minutes typed separately", async () => {
		const { onChange, hours, minutesField } = renderPicker(25);

		await retype(hours, "2");
		expect(onChange).toHaveBeenLastCalledWith(145);

		await retype(minutesField, "5");
		expect(onChange).toHaveBeenLastCalledWith(125);
	});

	it("keeps each field in range, and never sets no time at all", async () => {
		const { onChange, hours, minutesField } = renderPicker(25);

		await retype(minutesField, "99");
		expect(minutesField.value).toBe("59");

		await retype(hours, "0");
		await retype(minutesField, "0");
		expect(onChange).toHaveBeenLastCalledWith(1);
	});

	it("closes on Esc and on a press outside, but not on its own button", () => {
		const { onClose } = renderPicker();

		fireEvent.pointerDown(anchor);
		expect(onClose).not.toHaveBeenCalled();

		fireEvent.pointerDown(document.body);
		expect(onClose).toHaveBeenCalledTimes(1);

		fireEvent.keyDown(document, { key: "Escape" });
		expect(onClose).toHaveBeenCalledTimes(2);
	});

	it("keeps a typed length when the next press is outside", async () => {
		const { onChange, onClose, minutesField } = renderPicker(25);
		await userEvent.clear(minutesField);
		await userEvent.type(minutesField, "45");

		fireEvent.pointerDown(document.body);

		expect(onChange).toHaveBeenLastCalledWith(45);
		expect(onClose).toHaveBeenCalled();
	});

	it("shows the length it settled on, not the one refused", async () => {
		const { minutesField } = renderPicker(59);
		await retype(minutesField, "99");
		expect(minutesField.value).toBe("59");

		cleanup();
		const { minutesField: shortest } = renderPicker(1);
		await retype(shortest, "0");
		expect(shortest.value).toBe("1");
	});

	it("opens above its button when there is no room beneath", () => {
		anchor.getBoundingClientRect = () => ({ top: 700, bottom: 724, right: 600 }) as DOMRect;
		vi.stubGlobal("innerHeight", 768);
		const { hours } = renderPicker();
		const popover = hours.closest<HTMLElement>(".fixed");
		vi.unstubAllGlobals();

		expect(Number.parseInt(popover?.style.top ?? "", 10)).toBeLessThan(700 - 200);
	});

	describe("on the wheels", () => {
		const wheels = () => [...document.querySelectorAll<HTMLElement>(".snap-y")];
		const turn = (wheel: HTMLElement, value: number) => {
			wheel.scrollTop = value * 32;
			fireEvent.scroll(wheel);
		};

		beforeEach(() => vi.useFakeTimers());
		afterEach(() => vi.useRealTimers());

		it("keeps both when the hours and minutes turn together", () => {
			const { onChange } = renderPicker(25);
			const [hours, minutes] = wheels();

			turn(hours, 2);
			act(() => vi.advanceTimersByTime(20));
			turn(minutes, 40);
			act(() => vi.advanceTimersByTime(110));
			act(() => vi.advanceTimersByTime(200));

			expect(onChange).toHaveBeenLastCalledWith(160);
		});

		it("keeps a typed length when it closes while the wheel is still turning to it", () => {
			const { onChange, minutesField } = renderPicker(25);
			fireEvent.change(minutesField, { target: { value: "45" } });
			fireEvent.keyDown(minutesField, { key: "Enter" });
			turn(wheels()[1], 31);
			cleanup();

			expect(onChange).toHaveBeenLastCalledWith(45);
		});

		it("keeps both choices when it closes before either wheel settles", () => {
			const { onChange } = renderPicker(25);
			turn(wheels()[0], 2);
			turn(wheels()[1], 40);
			cleanup();

			expect(onChange).toHaveBeenLastCalledWith(160);
		});

		it("keeps a wheel's choice when it closes before the wheel settles", () => {
			const { onChange } = renderPicker(25);
			turn(wheels()[1], 40);
			cleanup();

			expect(onChange).toHaveBeenLastCalledWith(40);
		});
	});
});
