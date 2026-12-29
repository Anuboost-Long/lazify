import clsx from "clsx";

interface CardShapesProps {
	/** Picks a shape arrangement so neighbouring cards do not look identical. */
	variant?: 0 | 1 | 2;
	className?: string;
}

export function CardShapes({ variant = 0, className }: Readonly<CardShapesProps>) {
	return (
		<div
			aria-hidden="true"
			className={clsx(
				"pointer-events-none absolute grid grid-cols-3 gap-1 text-muted/20",
				variant === 0 && "right-4 top-4",
				variant === 1 && "bottom-4 right-4",
				variant === 2 && "left-4 top-4",
				className,
			)}
		>
			{Array.from({ length: 9 }).map((_, index) => (
				<span key={index} className="size-0.5 rounded-full bg-current" />
			))}
		</div>
	);
}
