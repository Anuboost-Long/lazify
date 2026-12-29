import { fireEvent, screen } from "@testing-library/react";

/** Opens a `SelectInput` and clicks the option with this value, as a person would. */
export function pickOption(select: HTMLElement, value: string) {
	fireEvent.click(select);
	const option = screen.getAllByRole("option").find((entry) => entry.dataset.value === value);
	if (!option) throw new Error(`No option with the value "${value}"`);
	fireEvent.click(option);
}
