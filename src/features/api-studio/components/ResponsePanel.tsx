import clsx from "clsx";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";

import { formattedJson, isValidJson } from "../body-text";
import type { ApiResponseSummary, ApiSendOutcome } from "../types";
import { ResponseBody } from "./ResponseBody";
import { ResponseToolbar, type ResponseTab } from "./ResponseToolbar";

interface ResponsePanelProps {
	outcome: ApiSendOutcome | null;
	restoredAt: string | null;
	sending: boolean;
}

/** A response of ten thousand lines is read from the top, not all at once. */
const FIRST_LINES = 1_000;

function statusTone(status: number) {
	if (status >= 500) return "bg-error/10 text-error";
	if (status >= 400) return "bg-warning/10 text-warning";
	if (status >= 300) return "bg-text/6 text-muted";

	return "bg-success/10 text-success";
}

function readableSize(bytes: number) {
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;

	return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

interface ResponseMetaProps {
	response: ApiResponseSummary;
	restoredAt: string | null;
}

function ResponseMeta({ response, restoredAt }: Readonly<ResponseMetaProps>) {
	const { t } = useTranslation();

	return (
		<div className="flex min-w-0 flex-wrap items-center gap-2 tabular-nums">
			<span
				className={clsx(
					"rounded-md px-1.5 py-0.5 max-w-full wrap-anywhere font-mono text-xs font-semibold",
					statusTone(response.status),
				)}
			>
				{response.status} {response.statusText}
			</span>
			<span className="font-mono text-[11px] text-muted">{response.durationMs} ms</span>
			<span className="font-mono text-[11px] text-muted">{readableSize(response.bodyBytes)}</span>
			{response.mediaType && !response.file ? (
				<span title={response.mediaType} className="max-w-48 truncate font-mono text-[11px] text-muted">
					{response.mediaType}
				</span>
			) : null}
			{response.truncated ? (
				<span className="font-medium text-[11px] text-warning">{t(translation.ApiStudio.ResponseTruncated)}</span>
			) : null}
			{restoredAt ? (
				<span className="text-[11px] text-muted">
					{t(translation.ApiStudio.SavedResponse, {
						when: new Date(restoredAt).toLocaleString(),
					})}
				</span>
			) : null}
		</div>
	);
}

export function ResponsePanel({ outcome, restoredAt, sending }: Readonly<ResponsePanelProps>) {
	const { t } = useTranslation();
	const [tab, setTab] = useState<ResponseTab>("body");
	const [raw, setRaw] = useState(false);
	const [showingAll, setShowingAll] = useState(false);
	/** Both readings are held: switching between them is then a swap, not a parse. */
	const received = outcome?.ok ? outcome.response.body : "";
	const pretty = useMemo(() => (received.trim() && isValidJson(received) ? formattedJson(received) : null), [received]);

	useEffect(() => setShowingAll(false), [received]);

	if (sending) {
		return (
			<p role="status" className="px-4 py-3 text-xs leading-5 text-muted">
				{t(translation.ApiStudio.Sending)}
			</p>
		);
	}

	if (!outcome) {
		return (
			<div className="px-4 py-3">
				<p className="max-w-sm text-xs leading-5 text-muted">{t(translation.ApiStudio.ResponseEmpty)}</p>
			</div>
		);
	}

	if (!outcome.ok) {
		return (
			<div role="alert" className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto px-4 py-3">
				<span className="text-xs font-semibold text-error">{t(translation.ApiStudio.RequestFailed)}</span>
				<p className="wrap-anywhere font-mono text-xs leading-5 text-muted">{outcome.error}</p>
			</div>
		);
	}

	const formattable = pretty !== null;
	const body = raw || !pretty ? received : pretty;
	const lines = body.split("\n");
	const heldBack = !showingAll && lines.length > FIRST_LINES;
	const shown = heldBack ? lines.slice(0, FIRST_LINES).join("\n") : body;

	return (
		<div className="flex min-h-0 flex-1 flex-col">
			<div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-border px-4 py-2">
				<ResponseMeta response={outcome.response} restoredAt={restoredAt} />

				<ResponseToolbar
					tab={tab}
					headerCount={outcome.response.headers.length}
					raw={raw}
					formattable={formattable}
					onRawChange={setRaw}
					onTabChange={setTab}
				/>
			</div>

			{heldBack && tab === "body" ? (
				<button
					type="button"
					onClick={() => setShowingAll(true)}
					className={clsx(
						"flex shrink-0 items-center justify-center gap-2 border-b border-border",
						"bg-warning/6 px-4 py-1.5 text-[11px] text-muted transition-colors",
						"hover:text-text",
					)}
				>
					{t(translation.ApiStudio.ShowingFirstLines, {
						shown: FIRST_LINES,
						total: lines.length,
					})}
					<span className="font-medium text-accent">{t(translation.ApiStudio.ShowAllLines)}</span>
				</button>
			) : null}

			<div
				className={clsx(
					"min-h-0 min-w-0 flex-1",
					tab === "body" && body && !outcome.response.file ? null : "overflow-y-auto overflow-x-hidden px-4 pb-3",
				)}
			>
				<ResponseBody
					tab={tab}
					response={outcome.response}
					body={body}
					shown={shown}
					fileSize={readableSize(outcome.response.bodyBytes)}
				/>
			</div>
		</div>
	);
}
