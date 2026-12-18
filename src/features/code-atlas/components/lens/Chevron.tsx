/** The open/closed cue for a `<summary>`; the browser's own marker is lost once the summary is a flex row. The `<details>` needs `group`. */
export function Chevron() {
	return (
		<span
			aria-hidden
			className="inline-block w-3 shrink-0 text-[10px] text-muted transition-transform group-open:rotate-90 motion-reduce:transition-none"
		>
			▸
		</span>
	);
}
