import clsx from "clsx";
import { Check } from "iconoir-react";
import {
	Fragment,
	useEffect,
	useId,
	useLayoutEffect,
	useRef,
	useState,
	type CSSProperties,
	type KeyboardEvent,
} from "react";

import { useCoverGuests } from "@/shared/ui/GuestView";
import UiIcon, { type UiIconName } from "@/shared/ui/icons/UiIcon";

import { fieldChromeClassName, type FieldSize } from "./FormInput";
import { setSelectHandle } from "./select-handles";

export interface SelectOption {
	value: string;
	label: string;
	disabled?: boolean;
	/** Options in a row with the same group sit under its name. */
	group?: string;
}

interface SelectInputProps {
	value: string;
	options: readonly SelectOption[];
	onChange: (value: string) => void;
	/** Shown while `value` is none of the options. */
	placeholder?: string;
	icon?: UiIconName;
	variant?: "default" | "bare";
	size?: FieldSize;
	disabled?: boolean;
	className?: string;
	title?: string;
	"aria-label"?: string;
	"aria-labelledby"?: string;
}

const LIST_HEIGHT = 320;
const LIST_WIDTH = 360;
const EDGE_GAP = 12;
const LIST_GAP = 4;
const TYPING_PAUSE_MS = 600;
/** In the top layer no scrolling parent clips the list and no dialog covers it. Older WebKit has none. */
const TOP_LAYER = "showPopover" in HTMLElement.prototype;

/** Below the field, or above it when there is more room there. */
function placeBeside(field: Element): CSSProperties {
	const box = field.getBoundingClientRect();
	const { innerWidth, innerHeight } = globalThis;
	const below = innerHeight - box.bottom - LIST_GAP - EDGE_GAP;
	const above = box.top - LIST_GAP - EDGE_GAP;
	const opensUp = below < LIST_HEIGHT && above > below;
	const alignsRight = box.left + LIST_WIDTH > innerWidth - EDGE_GAP && box.left > innerWidth - box.right;

	return {
		minWidth: box.width,
		maxWidth: Math.max(box.width, Math.min(LIST_WIDTH, innerWidth - 2 * EDGE_GAP)),
		maxHeight: Math.min(LIST_HEIGHT, opensUp ? above : below),
		...(opensUp ? { bottom: innerHeight - box.top + LIST_GAP } : { top: box.bottom + LIST_GAP }),
		...(alignsRight ? { right: innerWidth - box.right } : { left: box.left }),
	};
}

/** Picks one of several. The app's own list, so it looks the same everywhere and never opens the system's menu. */
export function SelectInput({
	value,
	options,
	onChange,
	placeholder = "",
	icon,
	variant = "default",
	size = "lg",
	disabled,
	className,
	...labels
}: Readonly<SelectInputProps>) {
	const id = useId();
	const field = useRef<HTMLButtonElement>(null);
	const list = useRef<HTMLDivElement>(null);
	const typed = useRef({ text: "", at: 0 });
	const [place, setPlace] = useState<CSSProperties | null>(null);
	const [active, setActive] = useState(-1);
	const open = place !== null && !disabled;
	const selected = options.find((option) => option.value === value);
	useCoverGuests(open, list);

	const choose = (next: string) => {
		setPlace(null);
		if (next !== value) onChange(next);
	};

	useLayoutEffect(() => {
		if (field.current) setSelectHandle(field.current, { options, value, choose });
	});

	useLayoutEffect(() => {
		if (open && TOP_LAYER) list.current?.showPopover();
	}, [open]);

	useLayoutEffect(() => {
		if (open) document.getElementById(`${id}-${active}`)?.scrollIntoView?.({ block: "nearest" });
	}, [open, active, id]);

	useEffect(() => {
		if (!open) return;

		const close = () => setPlace(null);
		const closeOnScroll = (event: Event) => {
			if (!list.current?.contains(event.target as Node)) close();
		};
		const closeOutside = (event: Event) => {
			if (!field.current?.contains(event.target as Node)) closeOnScroll(event);
		};

		document.addEventListener("pointerdown", closeOutside, true);
		document.addEventListener("scroll", closeOnScroll, true);
		globalThis.addEventListener("resize", close);

		return () => {
			document.removeEventListener("pointerdown", closeOutside, true);
			document.removeEventListener("scroll", closeOnScroll, true);
			globalThis.removeEventListener("resize", close);
		};
	}, [open]);

	const show = () => {
		if (!field.current) return;
		// WebKit leaves focus where it was when a button is clicked, and the keys below need it here.
		field.current.focus();
		typed.current.text = "";
		setActive(options.findIndex((option) => option.value === value && !option.disabled));
		setPlace(placeBeside(field.current));
	};

	/** The first option that can be chosen, looking from `from` in the direction of `by`. */
	const move = (from: number, by: 1 | -1) => {
		for (let index = from; index >= 0 && index < options.length; index += by) {
			if (!options[index].disabled) return setActive(index);
		}
	};

	const jumpToTyped = (key: string) => {
		const now = Date.now();
		const text = (now - typed.current.at < TYPING_PAUSE_MS ? typed.current.text : "") + key.toLowerCase();
		typed.current = { text, at: now };
		const match = options.findIndex((option) => !option.disabled && option.label.toLowerCase().startsWith(text));
		if (match >= 0) setActive(match);
	};

	const onKeyDown = (event: KeyboardEvent) => {
		if (!open) {
			if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
			event.preventDefault();
			show();
			return;
		}

		const typing = typed.current.text !== "" && Date.now() - typed.current.at < TYPING_PAUSE_MS;

		if (event.key === "Tab") return setPlace(null);
		if (event.key === "ArrowDown") move(active + 1, 1);
		else if (event.key === "ArrowUp") move(active < 0 ? options.length - 1 : active - 1, -1);
		else if (event.key === "Home") move(0, 1);
		else if (event.key === "End") move(options.length - 1, -1);
		else if (event.key === "Escape") setPlace(null);
		else if (event.key === "Enter" || (event.key === " " && !typing)) {
			if (options[active]) choose(options[active].value);
			else setPlace(null);
		} else if (event.key.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey) jumpToTyped(event.key);
		else return;

		event.preventDefault();
		// The list takes the key: Escape must not also close the dialog behind it.
		event.stopPropagation();
	};

	return (
		<>
			<button
				{...labels}
				ref={field}
				type="button"
				role="combobox"
				value={value}
				disabled={disabled}
				aria-haspopup="listbox"
				aria-expanded={open}
				aria-controls={open ? id : undefined}
				aria-activedescendant={open && active >= 0 ? `${id}-${active}` : undefined}
				onClick={() => (open ? setPlace(null) : show())}
				onKeyDown={onKeyDown}
				onBlur={() => setPlace(null)}
				className={clsx(
					"flex w-full min-w-0 items-center gap-2 text-left",
					"motion-safe:transition-[background-color,border-color,box-shadow] motion-safe:duration-150",
					"disabled:cursor-not-allowed disabled:opacity-60",
					variant === "bare"
						? "min-h-[34px] rounded-md px-2 text-xs text-text outline-hidden pointer-coarse:min-h-11 enabled:hover:bg-text/6 aria-expanded:bg-text/6 focus-visible:ring-2 focus-visible:ring-accent"
						: fieldChromeClassName("default", size),
					className,
				)}
			>
				{icon ? <UiIcon name={icon} className="h-3.5 w-3.5 shrink-0 text-muted" /> : null}
				<span className={clsx("min-w-0 flex-1 truncate", !selected && "text-muted")}>
					{selected?.label ?? placeholder}
				</span>
				<UiIcon name="arrow-right" className="h-3.5 w-3.5 shrink-0 rotate-90 text-muted" />
			</button>

			{open ? (
				<div
					ref={list}
					id={id}
					role="listbox"
					aria-label={labels["aria-label"]}
					aria-labelledby={labels["aria-labelledby"]}
					popover={TOP_LAYER ? "manual" : undefined}
					style={place}
					// Keeps focus on the field, and a label around it from clicking the field again.
					onMouseDown={(event) => event.preventDefault()}
					onClick={(event) => event.preventDefault()}
					className={clsx(
						"fixed inset-auto z-101 m-0 overflow-y-auto overscroll-contain",
						"rounded-xl border border-border bg-soft p-1 shadow-panel",
						"text-left text-xs font-normal text-text",
					)}
				>
					{options.map((option, index) => (
						<Fragment key={option.value}>
							{option.group && option.group !== options[index - 1]?.group ? (
								<div role="presentation" className="px-2.5 pb-1 pt-2 text-[11px] text-muted">
									{option.group}
								</div>
							) : null}
							<div
								id={`${id}-${index}`}
								role="option"
								data-value={option.value}
								aria-selected={option.value === value}
								aria-disabled={option.disabled}
								onMouseMove={() => {
									if (!option.disabled) setActive(index);
								}}
								onClick={() => {
									if (!option.disabled) choose(option.value);
								}}
								className={clsx(
									"flex min-h-8 items-center gap-3 rounded-lg px-2.5 py-1.5 pointer-coarse:min-h-11",
									option.disabled ? "cursor-not-allowed text-muted opacity-60" : "cursor-default",
									index === active && "bg-accent/12",
								)}
							>
								<span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{option.label}</span>
								<Check
									aria-hidden
									className={clsx("h-3.5 w-3.5 shrink-0 text-accent", option.value !== value && "invisible")}
								/>
							</div>
						</Fragment>
					))}
				</div>
			) : null}
		</>
	);
}
