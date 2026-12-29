interface RangeControlProps {
	label: string;
	value: number;
	min: number;
	max: number;
	step: number;
	display: string;
	onChange: (value: number) => void;
}

export function RangeControl({ label, value, min, max, step, display, onChange }: Readonly<RangeControlProps>) {
	return (
		<div className="flex items-center gap-3">
			<input
				type="range"
				aria-label={label}
				value={value}
				min={min}
				max={max}
				step={step}
				onChange={(event) => onChange(Number(event.target.value))}
				className="h-1.5 min-w-0 w-40 pointer-coarse:h-11 cursor-pointer accent-accent focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
			/>
			<span className="w-12 text-right text-xs font-semibold tabular-nums text-text">{display}</span>
		</div>
	);
}
