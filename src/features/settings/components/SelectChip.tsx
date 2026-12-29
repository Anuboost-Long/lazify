import clsx from "clsx";
import { useState } from "react";

interface SelectChipOption {
	id: string;
	label: string;
}

interface SelectChipProps {
	options: ReadonlyArray<SelectChipOption>;
	value?: string;
	onChange?: (id: string) => void;
}

export function SelectChip({ options, value, onChange }: Readonly<SelectChipProps>) {
	const [internalValue, setInternalValue] = useState(options[0]?.id ?? "");

	const selected = value ?? internalValue;

	function handleSelect(id: string) {
		if (onChange) {
			onChange(id);
		} else {
			setInternalValue(id);
		}
	}

	return (
		<div className="flex flex-wrap items-center gap-1 bg-bg p-1 rounded-lg">
			{options.map((option) => (
				<button
					key={option.id}
					title={option.label}
					aria-pressed={selected === option.id}
					type="button"
					onClick={() => handleSelect(option.id)}
					className={clsx(
						"min-h-7 max-w-full truncate rounded-md px-3 py-1 text-xs whitespace-nowrap font-semibold transition-colors duration-100",
						selected === option.id
							? "bg-accentSoft text-accent ring-1 ring-inset ring-accent/30"
							: "text-muted hover:text-text",
					)}
				>
					{option.label}
				</button>
			))}
		</div>
	);
}
