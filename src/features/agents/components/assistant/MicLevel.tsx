import type { CSSProperties, Ref } from "react";

const BAR_REACH = [0.5, 0.8, 1, 0.8, 0.5];
const ROOM_NOISE = 0.008;
const FULL_VOICE = 0.1;

export function showMicLevel(meter: HTMLElement | null, level: number) {
	const voice = Math.min(1, Math.max(0, (level - ROOM_NOISE) / (FULL_VOICE - ROOM_NOISE)));
	meter?.style.setProperty("--level", (voice ** 0.6).toFixed(3));
}

export function MicLevel({ ref }: Readonly<{ ref: Ref<HTMLSpanElement> }>) {
	return (
		<span ref={ref} aria-hidden="true" className="flex items-center gap-[3px]">
			{BAR_REACH.map((reach, index) => (
				<span
					key={index}
					style={{ "--reach": reach } as CSSProperties}
					className="mic-level-bar h-4.5 w-[3px] rounded-full bg-text"
				/>
			))}
		</span>
	);
}
