import type { SelectOption } from "./SelectInput";

export interface SelectHandle {
	options: readonly SelectOption[];
	value: string;
	choose: (value: string) => void;
}

/** What each `SelectInput` on screen offers, by its element, for the assistant to read and choose from. */
const handles = new WeakMap<Element, SelectHandle>();

export const selectHandleOf = (element: Element) => handles.get(element);

export const setSelectHandle = (element: Element, handle: SelectHandle) => void handles.set(element, handle);
