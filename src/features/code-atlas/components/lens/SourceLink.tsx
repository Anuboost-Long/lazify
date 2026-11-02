import clsx from "clsx";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";

import type { Confidence } from "../../lib/atlas-graph";
import type { SourceRef } from "../../lib/lens-model";

const T = translation.CodeAtlas;

interface SourceLinkProps {
	at: SourceRef;
	onOpen: (path: string, line: number) => void;
	/** Shows the file name and line; the whole path is on hover. For rows where the name is what matters. */
	short?: boolean;
}

/** `path:line`, as a button that opens that line. Every claim on the lens views ends in one of these. */
export function SourceLink({ at, onOpen, short = false }: Readonly<SourceLinkProps>) {
	const { t } = useTranslation();
	return (
		<button
			type="button"
			title={short ? `${at.path}:${at.line}` : t(T.OpenSource)}
			onClick={() => onOpen(at.path, at.line)}
			className={clsx(
				"max-w-full truncate rounded px-1 text-left font-mono text-[11px] text-muted",
				"hover:text-accent focus-visible:outline-2 focus-visible:outline-accent",
			)}
		>
			{short ? at.path.slice(at.path.lastIndexOf("/") + 1) : at.path}:{at.line}
		</button>
	);
}

/** Says when something is a guess. Verified is the normal case, so it only speaks up when asked to. */
export function ConfidenceTag({ confidence, always = false }: Readonly<{ confidence: Confidence; always?: boolean }>) {
	const { t } = useTranslation();
	if (confidence === "verified" && !always) return null;
	const labels: Record<Confidence, string> = { verified: T.Verified, inferred: T.Inferred, observed: T.Observed };
	return (
		<span
			className={clsx(
				"shrink-0 rounded border px-1 text-[10px] font-semibold uppercase tracking-wide",
				confidence === "inferred" ? "border-warning/50 text-warning" : "border-border text-muted",
			)}
		>
			{t(labels[confidence])}
		</span>
	);
}
