import clsx from "clsx";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";

interface VoiceReviewProps {
	text: string;
	onSend: (text: string) => void;
	onDiscard: () => void;
}

const buttonBase = clsx(
	"inline-flex h-11 items-center rounded-xl px-4 text-sm font-medium",
	"focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
);

export function VoiceReview({ text, onSend, onDiscard }: Readonly<VoiceReviewProps>) {
	const { t } = useTranslation();
	const [draft, setDraft] = useState(text);
	const textareaRef = useRef<HTMLTextAreaElement>(null);
	const canSend = draft.trim().length > 0;

	useEffect(() => {
		textareaRef.current?.focus();
	}, []);

	const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
		if (event.key === "Escape") {
			event.preventDefault();
			onDiscard();
		} else if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
			event.preventDefault();
			if (canSend) onSend(draft);
		}
	};

	return (
		<div className="flex flex-col gap-2">
			<label className="flex flex-col gap-1.5">
				<span className="text-xs font-medium text-muted">{t(translation.Agents.VoiceReviewLabel)}</span>
				<textarea
					ref={textareaRef}
					value={draft}
					rows={3}
					onChange={(event) => setDraft(event.target.value)}
					onKeyDown={handleKeyDown}
					className={clsx(
						"w-full resize-y rounded-xl border border-border bg-soft",
						"px-3 py-2 text-sm text-text",
						"focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
					)}
				/>
			</label>
			<div className="flex flex-wrap items-center gap-2">
				<button
					type="button"
					disabled={!canSend}
					onClick={() => onSend(draft)}
					className={clsx(buttonBase, "bg-accent text-white", "disabled:cursor-not-allowed disabled:opacity-50")}
				>
					{t(translation.Agents.VoiceSend)}
				</button>
				<button
					type="button"
					onClick={onDiscard}
					className={clsx(buttonBase, "border border-border text-text hover:border-accent/50")}
				>
					{t(translation.Agents.VoiceDiscard)}
				</button>
			</div>
		</div>
	);
}
