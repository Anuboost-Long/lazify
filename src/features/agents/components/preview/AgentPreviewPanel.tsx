import clsx from "clsx";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import type { Guest } from "@/platform/browser-view";
import { usePictureInPicture } from "@/shared/hooks/use-picture-in-picture";
import { toggleMediaPictureInPicture } from "@/shared/lib/media-pip";
import { MonoText, SmallText } from "@/shared/typography";
import { GuestView } from "@/shared/ui/GuestView";

import { normalizePreviewUrl } from "./preview-url";
import { Control } from "./PreviewControl";

interface AgentPreviewPanelProps {
	detectedUrl: string | null;

	isRunning: boolean;

	visible: boolean;
}

export function AgentPreviewPanel({ detectedUrl, isRunning, visible }: Readonly<AgentPreviewPanelProps>) {
	const { t } = useTranslation();
	const viewRef = useRef<Guest | null>(null);

	const [target, setTarget] = useState<string | null>(null);

	const [address, setAddress] = useState("");
	const [loading, setLoading] = useState(false);
	const [canGoBack, setCanGoBack] = useState(false);
	const [canGoForward, setCanGoForward] = useState(false);

	const [rejected, setRejected] = useState(false);

	const [pipNotice, setPipNotice] = useState<string | null>(null);
	const pagePip = usePictureInPicture("preview");
	const [failedUrl, setFailedUrl] = useState<string | null>(null);

	const [ready, setReady] = useState(false);

	const initialSrc = useRef<string | null>(null);
	if (target && !initialSrc.current) initialSrc.current = target;

	const lastDetected = useRef<string | null>(null);
	useEffect(() => {
		if (!detectedUrl || detectedUrl === lastDetected.current) return;
		lastDetected.current = detectedUrl;
		setTarget(detectedUrl);
		setAddress(detectedUrl);
		setFailedUrl(null);
	}, [detectedUrl]);

	useEffect(() => {
		const view = viewRef.current;
		if (!view || !ready || !target) return;

		try {
			if (view.getURL() === target) return;
			void view.loadURL(target).catch(() => setFailedUrl(target));
		} catch {
			setFailedUrl(target);
		}
	}, [ready, target]);

	useEffect(() => {
		const view = viewRef.current;
		if (!view) return;

		const syncHistory = () => {
			try {
				setCanGoBack(view.canGoBack());
				setCanGoForward(view.canGoForward());
			} catch {
				setCanGoBack(false);
				setCanGoForward(false);
			}
		};
		const onReady = () => {
			setReady(true);
			syncHistory();
		};
		const onNavigate = () => {
			try {
				setAddress(view.getURL());
			} catch {
				return;
			}
			setFailedUrl(null);
			syncHistory();
		};
		const onStart = () => setLoading(true);
		const onStop = () => {
			setLoading(false);
			syncHistory();
		};
		const onFail = (event: Event) => {
			const { validatedURL } = event as Event & { validatedURL?: string };

			setFailedUrl(validatedURL ?? target);
			setLoading(false);
		};

		view.addEventListener("dom-ready", onReady);
		view.addEventListener("did-start-loading", onStart);
		view.addEventListener("did-stop-loading", onStop);
		view.addEventListener("did-navigate", onNavigate);
		view.addEventListener("did-navigate-in-page", onNavigate);
		view.addEventListener("did-fail-load", onFail);

		return () => {
			view.removeEventListener("dom-ready", onReady);
			view.removeEventListener("did-start-loading", onStart);
			view.removeEventListener("did-stop-loading", onStop);
			view.removeEventListener("did-navigate", onNavigate);
			view.removeEventListener("did-navigate-in-page", onNavigate);
			view.removeEventListener("did-fail-load", onFail);
		};
	}, [target]);

	const drive = useCallback(
		(action: (view: Guest) => void) => {
			const view = viewRef.current;
			if (view && ready) action(view);
		},
		[ready],
	);

	const submitAddress = (event: React.FormEvent) => {
		event.preventDefault();
		const normalized = normalizePreviewUrl(address);

		if (!normalized) {
			setRejected(true);
			return;
		}

		setRejected(false);
		setFailedUrl(null);

		if (normalized === target) drive((view) => view.reload());
		else setTarget(normalized);
	};

	const reload = useCallback(() => {
		setFailedUrl(null);
		drive((view) => view.reload());
	}, [drive]);

	const placeholder = (() => {
		if (failedUrl) return t(translation.Agents.PreviewFailed, { url: failedUrl });
		if (!isRunning) return t(translation.Agents.PreviewNoRun);
		return t(translation.Agents.PreviewWaiting);
	})();

	return (
		<div
			aria-hidden={!visible}
			className={clsx(
				"flex min-h-0 min-w-0 flex-col overflow-hidden",
				"bg-text/2",
				visible ? "flex-1" : "pointer-events-none absolute inset-0",
			)}
			style={visible ? undefined : { visibility: "hidden" }}
		>
			<form
				onSubmit={submitAddress}
				className="flex items-center gap-0.5 overflow-x-auto border-b border-border px-1.5 py-1.5"
			>
				<Control
					icon="arrow-left"
					label={t(translation.GlobalTerm.Back)}
					disabled={!canGoBack}
					onClick={() => drive((view) => view.goBack())}
				/>
				<Control
					icon="arrow-right"
					label={t(translation.Agents.PreviewForward)}
					disabled={!canGoForward}
					onClick={() => drive((view) => view.goForward())}
				/>
				<Control
					icon={loading ? "xmark" : "refresh-circle"}
					label={t(loading ? translation.Agents.PreviewStop : translation.GlobalTerm.Refresh)}
					disabled={!target || !ready}
					onClick={() => (loading ? drive((view) => view.stop()) : reload())}
				/>

				<input
					value={address}
					title={address}
					onChange={(event) => {
						setAddress(event.target.value);
						setRejected(false);
					}}
					spellCheck={false}
					placeholder={t(translation.Agents.PreviewAddressPlaceholder)}
					aria-label={t(translation.Agents.PreviewAddress)}
					aria-invalid={rejected}
					className={clsx(
						"min-h-8 min-w-32 flex-1 rounded-md border bg-bg pointer-coarse:min-h-11 px-2.5 py-1",
						"font-mono text-[11px] text-text outline-hidden transition-colors",
						"placeholder:text-muted focus:border-accent",
						rejected ? "border-error" : "border-border",
					)}
				/>

				<Control
					icon="multi-window"
					label={t(translation.Agents.PreviewPipMedia)}
					disabled={!target || !ready}
					onClick={() => {
						const view = viewRef.current;
						if (!view) return;

						setPipNotice(null);
						void toggleMediaPictureInPicture(view).then((result) => {
							if (result === "none") setPipNotice(t(translation.Agents.PreviewPipNoMedia));
							else if (result === "unsupported") {
								setPipNotice(t(translation.Agents.PreviewPipUnsupported));
							}
						});
					}}
				/>
				<Control
					icon="media-video"
					label={t(pagePip.open ? translation.Agents.PreviewPipPageClose : translation.Agents.PreviewPipPage)}
					active={pagePip.open}
					disabled={!target}
					onClick={() => {
						setPipNotice(null);

						void pagePip.toggle(normalizePreviewUrl(address) ?? target);
					}}
				/>

				<Control
					icon="open-new-window"
					label={t(translation.Agents.PreviewOpenExternal)}
					disabled={!target}
					onClick={() => {
						if (target) void globalThis.lazify.openExternalUrl(address || target);
					}}
				/>
			</form>

			{rejected ? (
				<SmallText className="text-error! border-b border-border px-3 py-1.5">
					{t(translation.Agents.PreviewBlocked)}
				</SmallText>
			) : null}

			{pipNotice ? <SmallText className="text-muted! border-b border-border px-3 py-1.5">{pipNotice}</SmallText> : null}

			<div className="relative min-h-0 flex-1">
				{target ? (
					<GuestView
						session="preview"
						url={initialSrc.current ?? target}
						visible={visible && !failedUrl}
						onGuest={(guest) => {
							viewRef.current = guest;
						}}
						className="absolute inset-0"
					/>
				) : null}

				{target && !failedUrl ? null : (
					<div className="absolute inset-0 flex flex-col items-start gap-1 bg-soft/50 p-4">
						<SmallText className="font-medium">{t(translation.Agents.Preview)}</SmallText>
						<MonoText
							className={clsx(
								"max-h-full overflow-auto wrap-anywhere text-left text-xs leading-relaxed",
								failedUrl ? "text-error" : "text-muted",
							)}
						>
							{placeholder}
						</MonoText>
					</div>
				)}
			</div>
		</div>
	);
}
