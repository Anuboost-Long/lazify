import clsx from "clsx";
import type { RefObject } from "react";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { CaptionText, CardTitle, MonoText } from "@/shared/typography";
import UiIcon from "@/shared/ui/icons/UiIcon";
import { Tooltip } from "@/shared/ui/Tooltip";

import { useToolbarPanel } from "../hooks/use-toolbar-panel";

/**
 * Lazy Shield's toolbar control.
 *
 * A shield in the toolbar that carries the count, and a panel behind it with
 * the switch — the shape browsers have settled on for this, because the state
 * has to be readable at a glance and changeable in one click without leaving
 * the page.
 */

interface LazyShieldPanelProps {
	enabled: boolean;
	ready: boolean;
	blocked: number;
	busy: boolean;
	/** Why the last switch did not happen. */
	error: string | null;
	onToggle: (next: boolean) => void;
}

function descriptionOf(enabled: boolean, ready: boolean): string {
	if (enabled && !ready) return translation.LazyShield.Loading;
	if (enabled) return translation.LazyShield.Description;

	return translation.LazyShield.OffDescription;
}

/** The popover behind the toolbar shield: the switch, the count, the caveat. */
function ShieldCard({
	ref,
	enabled,
	ready,
	busy,
	error,
	onToggle,
}: Readonly<LazyShieldPanelProps & { ref: RefObject<HTMLDivElement | null> }>) {
	const { t } = useTranslation();

	return (
		<div
			ref={ref}
			className={clsx(
				"absolute right-0 top-9 z-30 w-72 max-h-[65vh] overflow-y-auto rounded-xl",
				"border border-border bg-bg shadow-panel",
			)}
		>
			<div className="flex items-center gap-3 border-b border-border px-4 py-3">
				<div className="min-w-0 flex-1">
					<CardTitle className="text-base!">{t(translation.LazyShield.Title)}</CardTitle>
					<CaptionText tone="muted">{t(enabled ? translation.LazyShield.On : translation.LazyShield.Off)}</CaptionText>
				</div>

				{/* Switch. Native checkbox underneath so it is focusable and
            announced, with the track and knob drawn over it. */}
				<label className="relative inline-flex pointer-coarse:min-h-11 shrink-0 cursor-pointer items-center">
					<input
						type="checkbox"
						checked={enabled}
						disabled={busy}
						onChange={(event) => onToggle(event.target.checked)}
						className="peer sr-only"
						aria-label={t(translation.LazyShield.Toggle)}
					/>
					<span
						className={clsx(
							"h-6 w-11 rounded-full border",
							"peer-focus-visible:ring-2 peer-focus-visible:ring-accent/40",
							busy && "opacity-60",
							enabled ? "border-accent/40 bg-accent/30" : "border-border bg-text/8",
						)}
					/>
					<span
						className={clsx(
							"pointer-events-none absolute left-0.5 h-5 w-5 rounded-full",
							"transition-transform duration-300",
							enabled ? "translate-x-5 bg-accent" : "translate-x-0 bg-muted",
						)}
					/>
				</label>
			</div>

			{/* No count: WebKit doesn't say when its rules block something. */}
			<div className="px-4 py-3">
				<CaptionText tone="muted" className="block leading-relaxed">
					{t(descriptionOf(enabled, ready))}
				</CaptionText>
				{error ? (
					<CaptionText tone="error" role="alert" className="mt-2 block break-words leading-relaxed">
						{error}
					</CaptionText>
				) : null}
			</div>

			{/* The one thing worth saying explicitly: this never touches the
          agent preview, so a dev server's requests are always left alone. */}
			<div className="border-t border-border bg-soft px-4 py-2.5">
				<CaptionText tone="muted" className="block leading-relaxed">
					{t(translation.LazyShield.ScopeNote)}
				</CaptionText>
			</div>
		</div>
	);
}

export function LazyShieldPanel({
	surfaceVisible,
	enabled,
	ready,
	blocked,
	busy,
	error,
	onToggle,
}: Readonly<LazyShieldPanelProps & { surfaceVisible: boolean }>) {
	const { t } = useTranslation();
	const { open, setOpen, rootRef, panelRef } = useToolbarPanel(surfaceVisible);

	return (
		<div ref={rootRef} className="relative shrink-0">
			<Tooltip content={t(translation.LazyShield.Title)} side="bottom">
				<button
					type="button"
					onClick={() => setOpen((current) => !current)}
					aria-label={t(translation.LazyShield.Title)}
					aria-expanded={open}
					className={clsx(
						"flex h-7 min-w-7 justify-center items-center gap-1 rounded-lg px-1.5",
						"hover:bg-text/6",
						enabled ? "text-accent" : "text-muted",
						open && "bg-text/8",
					)}
				>
					<UiIcon name={enabled ? "shield-check" : "shield-off"} className="h-3.5 w-3.5" />
					{/* The count is the whole reason the icon earns toolbar space. */}
					{enabled && blocked > 0 ? (
						<MonoText as="span" className="text-[11px] text-accent">
							{blocked > 999 ? "999+" : blocked}
						</MonoText>
					) : null}
				</button>
			</Tooltip>

			{open ? (
				<ShieldCard
					ref={panelRef}
					enabled={enabled}
					ready={ready}
					blocked={blocked}
					busy={busy}
					error={error}
					onToggle={onToggle}
				/>
			) : null}
		</div>
	);
}
