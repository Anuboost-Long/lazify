import clsx from "clsx";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { CaptionText } from "@/shared/typography";
import { useEscapeLayer } from "@/shared/ui/modal/use-escape-layer";

import { MAX_FOCUS_MINUTES, MIN_FOCUS_MINUTES } from "./use-focus-timer";

const ROW = 32;
const VISIBLE_ROWS = 5;
const PAD = ROW * Math.floor(VISIBLE_ROWS / 2);
const SETTLE_MS = 120;
const WIDTH = 224;
const HEIGHT = 230;
const HOURS = Array.from({ length: 24 }, (_, hour) => hour);
const MINUTES = Array.from({ length: 60 }, (_, minute) => minute);

const clampTotal = (total: number) => Math.min(MAX_FOCUS_MINUTES, Math.max(MIN_FOCUS_MINUTES, total));

interface WheelProps {
	values: number[];
	value: number;
	unit: string;
	onSettle: (value: number) => void;
}

/** A column that snaps to the row in its middle band and reports it once it stops moving. */
function Wheel({ values, value, unit, onSettle }: Readonly<WheelProps>) {
	const wheel = useRef<HTMLDivElement>(null);
	const settle = useRef<ReturnType<typeof setTimeout> | null>(null);
	/** The row a smooth scroll is on its way to; the rows it passes were never chosen. */
	const heading = useRef<number | null>(null);
	const unsettled = useRef<number | null>(null);
	// The other wheel may have settled since this one last moved.
	const latest = useRef({ value, onSettle });
	latest.current = { value, onSettle };
	const [centred, setCentred] = useState(value);

	const scrollTo = (target: number, smooth: boolean) => {
		if (smooth && target !== centred) heading.current = target;
		wheel.current?.scrollTo({ top: values.indexOf(target) * ROW, behavior: smooth ? "smooth" : "auto" });
	};

	useLayoutEffect(() => {
		scrollTo(value, false);
		// Opens on the current value; later moves follow `value` below.
	}, []);

	// A typed value moves the wheel; the wheel's own settling arrives here already centred.
	useEffect(() => {
		if (value === centred) return;
		setCentred(value);
		scrollTo(value, true);
	}, [value]);

	// Closing mid-turn keeps the row it was turned to.
	useEffect(
		() => () => {
			if (settle.current) clearTimeout(settle.current);
			const chosen = heading.current ?? unsettled.current;
			if (chosen !== null && chosen !== latest.current.value) latest.current.onSettle(chosen);
		},
		[],
	);

	function onScroll() {
		const index = Math.round((wheel.current?.scrollTop ?? 0) / ROW);
		const next = values[Math.min(values.length - 1, Math.max(0, index))];
		setCentred(next);
		if (settle.current) clearTimeout(settle.current);
		unsettled.current = next;
		settle.current = setTimeout(() => {
			heading.current = null;
			unsettled.current = null;
			latest.current.onSettle(next);
		}, SETTLE_MS);
	}

	return (
		<div className="relative flex-1">
			<div
				ref={wheel}
				onScroll={onScroll}
				style={{ height: ROW * VISIBLE_ROWS, paddingBlock: PAD }}
				className={clsx(
					"relative snap-y snap-mandatory overflow-y-auto overscroll-contain",
					"scrollbar-none [&::-webkit-scrollbar]:hidden",
					"mask-[linear-gradient(transparent,black_35%,black_65%,transparent)]",
				)}
			>
				{values.map((option) => (
					<button
						key={option}
						type="button"
						tabIndex={-1}
						onClick={() => scrollTo(option, true)}
						style={{ height: ROW }}
						className={clsx(
							"block w-full snap-center pr-7 text-right tabular-nums transition-colors",
							option === centred ? "text-lg font-semibold text-text" : "text-sm text-muted",
						)}
					>
						{option}
					</button>
				))}
			</div>
			<CaptionText
				as="span"
				tone="muted"
				className="pointer-events-none absolute right-1 -translate-y-1/2"
				style={{ top: PAD + ROW / 2 }}
			>
				{unit}
			</CaptionText>
		</div>
	);
}

interface FieldProps {
	label: string;
	value: number;
	max: number;
	onCommit: (value: number) => void;
}

/** The typed counterpart of a wheel, and the control keyboard and screen-reader users get. */
function Field({ label, value, max, onCommit }: Readonly<FieldProps>) {
	const id = useId();
	const [draft, setDraft] = useState(String(value));

	useEffect(() => setDraft(String(value)), [value]);

	function commit() {
		const typed = Number.parseInt(draft, 10);
		// Back to the length in use; one that changes arrives through `value`.
		setDraft(String(value));
		if (!Number.isNaN(typed)) onCommit(Math.min(max, Math.max(0, typed)));
	}

	return (
		<label htmlFor={id} className="flex flex-1 items-center gap-1.5">
			<input
				id={id}
				type="number"
				inputMode="numeric"
				min={0}
				max={max}
				value={draft}
				onChange={(event) => setDraft(event.target.value)}
				onBlur={commit}
				onKeyDown={(event) => {
					if (event.key === "Enter") commit();
				}}
				className={clsx(
					"h-8 w-full min-w-0 rounded-lg border border-border bg-bg px-2",
					"text-right text-sm tabular-nums text-text",
					"focus-visible:border-accent focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-accent",
				)}
			/>
			<CaptionText as="span" tone="muted">
				{label}
			</CaptionText>
		</label>
	);
}

interface FocusLengthPickerProps {
	minutes: number;
	/** The control that opened it: the picker opens beneath it, and pressing it again is not "outside". */
	anchor: HTMLElement;
	onChange: (minutes: number) => void;
	onClose: () => void;
}

/** Hours and minutes, on wheels as a timer app has them, or typed. */
export function FocusLengthPicker({ minutes, anchor, onChange, onClose }: Readonly<FocusLengthPickerProps>) {
	const { t } = useTranslation();
	const popover = useRef<HTMLDivElement>(null);
	const [total, setTotal] = useState(minutes);
	// Both wheels can report at once, before either is drawn.
	const chosen = useRef(minutes);
	const hours = Math.floor(total / 60);
	const rest = total % 60;

	useEscapeLayer(true, onClose);

	useEffect(() => {
		function closeOutside(event: PointerEvent) {
			const target = event.target as Node;
			if (popover.current?.contains(target) || anchor.contains(target)) return;
			// A typed length is kept on blur, which never comes once the field is gone.
			if (popover.current?.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
			onClose();
		}
		document.addEventListener("pointerdown", closeOutside);
		return () => document.removeEventListener("pointerdown", closeOutside);
	}, [anchor, onClose]);

	// 0 h 0 m is not a length, so it becomes the shortest one.
	function apply(nextHours: number, nextMinutes: number) {
		const next = clampTotal(nextHours * 60 + nextMinutes);
		chosen.current = next;
		setTotal(next);
		onChange(next);
	}

	const rect = anchor.getBoundingClientRect();
	const left = Math.min(Math.max(rect.right - WIDTH, 12), globalThis.innerWidth - WIDTH - 12);
	const beneath = rect.bottom + 8;
	const top = beneath + HEIGHT <= globalThis.innerHeight ? beneath : Math.max(12, rect.top - 8 - HEIGHT);

	return createPortal(
		<div
			ref={popover}
			style={{ top, left, width: WIDTH }}
			className={clsx("fixed z-60 p-3", "rounded-xl border border-border bg-soft shadow-panel")}
		>
			<div className="flex items-center gap-3">
				<Field
					label={t(translation.Home.TimerHours)}
					value={hours}
					max={23}
					onCommit={(h) => apply(h, chosen.current % 60)}
				/>
				<Field
					label={t(translation.Home.TimerMinutes)}
					value={rest}
					max={59}
					onCommit={(m) => apply(Math.floor(chosen.current / 60), m)}
				/>
			</div>

			<div className="relative mt-3 flex" aria-hidden="true">
				<div
					className="pointer-events-none absolute inset-x-0 rounded-lg bg-accent/10"
					style={{ top: PAD, height: ROW }}
				/>
				<Wheel
					values={HOURS}
					value={hours}
					unit={t(translation.Home.TimerHoursUnit)}
					onSettle={(h) => apply(h, chosen.current % 60)}
				/>
				<Wheel
					values={MINUTES}
					value={rest}
					unit={t(translation.Home.TimerMinutesUnit)}
					onSettle={(m) => apply(Math.floor(chosen.current / 60), m)}
				/>
			</div>
		</div>,
		document.body,
	);
}
