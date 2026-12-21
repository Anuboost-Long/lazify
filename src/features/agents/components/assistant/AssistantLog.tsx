import clsx from "clsx";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { readAssistantLog } from "@/features/agents/lib/assistant/log/assistant-log";
import { translation } from "@/i18n/translation";
import { SectionTitle } from "@/shared/typography";
import { IconButton } from "@/shared/ui/IconButton";
import { BaseModal } from "@/shared/ui/modal/BaseModal";

const REFRESH_MS = 2000;

export function AssistantLog({ runId, onClose }: Readonly<{ runId: string; onClose: () => void }>) {
	const { t } = useTranslation();
	const [text, setText] = useState("");
	const endRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		let active = true;

		const refresh = () => {
			readAssistantLog(runId)
				.then((log) => {
					if (active) setText(log);
				})
				.catch(() => undefined);
		};

		refresh();
		const timer = globalThis.setInterval(refresh, REFRESH_MS);

		return () => {
			active = false;
			globalThis.clearInterval(timer);
		};
	}, [runId]);

	useEffect(() => {
		endRef.current?.scrollIntoView({ block: "end" });
	}, [text]);

	return (
		<BaseModal open onClose={onClose}>
			<div
				className={clsx(
					"flex h-[min(36rem,88vh)] w-160 max-w-[calc(100vw-2rem)] flex-col",
					"overflow-hidden rounded-shell border border-border bg-soft shadow-panel",
				)}
			>
				<header className="flex shrink-0 items-center justify-between border-b border-border px-5 py-3">
					<SectionTitle className="text-base">{t(translation.Agents.AssistantLog)}</SectionTitle>
					<IconButton icon="xmark" aria-label={t(translation.Agents.AssistantLogClose)} onClick={onClose} />
				</header>

				<div className="min-h-0 flex-1 overflow-y-auto p-5">
					{text ? (
						<pre className="select-text whitespace-pre-wrap wrap-break-word font-mono text-xs text-text">{text}</pre>
					) : (
						<p className="text-xs text-muted">{t(translation.Agents.AssistantLogEmpty)}</p>
					)}
					<div ref={endRef} />
				</div>
			</div>
		</BaseModal>
	);
}
