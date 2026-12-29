import clsx from "clsx";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import UiIcon from "@/shared/ui/icons/UiIcon";

import type { RequestStorage } from "../types";

interface RequestHeaderProps {
	storageLocation: RequestStorage | null;
	inCollection: boolean;
	unsaved: boolean;
	sending: boolean;
	sendable: boolean;
	hasBaseUrl: boolean;
	onSave: () => void;
	onOpenStorage: () => void;
	onSend: () => void;
}

function storageLabel(location: RequestStorage | null) {
	switch (location) {
		case "app":
			return translation.ApiStudio.StorageOnMachine;
		case "project":
			return translation.ApiStudio.StorageInProject;
		default:
			return translation.ApiStudio.StorageUnset;
	}
}

export function RequestHeader({
	storageLocation,
	inCollection,
	unsaved,
	sending,
	sendable,
	hasBaseUrl,
	onSave,
	onOpenStorage,
	onSend,
}: Readonly<RequestHeaderProps>) {
	const { t } = useTranslation();

	return (
		<div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
			<span className="text-sm font-semibold text-text">{t(translation.ApiStudio.Request)}</span>

			<div className="ml-auto flex flex-wrap items-center justify-end gap-2">
				{inCollection ? (
					<span className="text-[11px] font-medium text-muted">{t(translation.ApiStudio.StorageInCollection)}</span>
				) : (
					<button
						type="button"
						onClick={onOpenStorage}
						className="text-[11px] font-medium text-muted transition-colors hover:text-text"
					>
						{t(storageLabel(storageLocation))}
					</button>
				)}

				<button
					type="button"
					onClick={onSave}
					disabled={!unsaved}
					title={t(translation.ApiStudio.SaveShortcut)}
					className={clsx(
						"flex min-h-8 items-center justify-center whitespace-nowrap pointer-coarse:min-h-11 gap-1.5 rounded-lg border border-border px-2.5",
						"text-xs font-medium text-text transition-colors hover:border-accent/40",
						"disabled:cursor-not-allowed disabled:border-border disabled:text-muted disabled:opacity-55",
					)}
				>
					{unsaved ? <span className="size-1.5 rounded-full bg-accent" aria-hidden /> : null}
					{t(unsaved ? translation.ApiStudio.Save : translation.ApiStudio.Saved)}
				</button>

				<button
					type="button"
					onClick={onSend}
					disabled={!sendable || sending}
					title={hasBaseUrl ? undefined : t(translation.ApiStudio.SetBaseUrl)}
					className={clsx(
						"flex min-h-8 items-center justify-center whitespace-nowrap pointer-coarse:min-h-11 gap-1.5 rounded-lg min-w-24 bg-accent px-3 text-xs font-semibold text-bg",
						"transition-colors hover:bg-accentHover",
						"disabled:cursor-not-allowed disabled:opacity-55 disabled:hover:bg-accent",
					)}
				>
					<UiIcon
						name={sending ? "refresh-circle" : "play"}
						className={clsx("size-3.5", sending && "motion-safe:animate-spin")}
					/>
					{t(sending ? translation.ApiStudio.Sending : translation.ApiStudio.Send)}
				</button>
			</div>
		</div>
	);
}
