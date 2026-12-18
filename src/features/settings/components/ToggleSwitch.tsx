import clsx from "clsx";

interface ToggleSwitchProps {
	enabled: boolean;
	disabled?: boolean;
	onChange?: (value: boolean) => void;
}

export function ToggleSwitch({ enabled, disabled, onChange }: Readonly<ToggleSwitchProps>) {
	return (
		<button
			type="button"
			role="switch"
			aria-checked={enabled}
			disabled={disabled}
			onClick={() => onChange?.(!enabled)}
			className={clsx(
				"relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent",
				"transition-colors duration-200 focus:outline-hidden",
				"disabled:cursor-not-allowed disabled:opacity-40",
				enabled ? "bg-accent" : "bg-border",
			)}
		>
			<span
				className={clsx(
					"pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm",
					"transition duration-200",
					enabled ? "translate-x-5" : "translate-x-0",
				)}
			/>
		</button>
	);
}
