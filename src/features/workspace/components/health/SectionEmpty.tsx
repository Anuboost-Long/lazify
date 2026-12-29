import { BodyText } from "@/shared/typography";

export function SectionEmpty({ message }: Readonly<{ message: string }>) {
	return <BodyText className="px-3 py-3 text-xs text-muted">{message}</BodyText>;
}

// ─── Main component ───────────────────────────────────────────────────────────
