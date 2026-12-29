import clsx from "clsx";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";

export type ResponseTab = "body" | "headers";

interface ResponseToolbarProps {
	tab: ResponseTab;
	headerCount: number;
	raw: boolean;
	/** A body that is not JSON has nothing to pretty-print, so the choice is off. */
	formattable: boolean;
	onRawChange: (raw: boolean) => void;
	onTabChange: (tab: ResponseTab) => void;
}

const BUTTON = "min-h-7 pointer-coarse:min-h-11 rounded-md px-2 py-1 text-[11px] font-medium transition-colors";

export function ResponseToolbar({
	tab,
	headerCount,
	raw,
	formattable,
	onRawChange,
	onTabChange,
}: Readonly<ResponseToolbarProps>) {
	const { t } = useTranslation();

	return (
		<div className="flex flex-wrap items-center gap-1 whitespace-nowrap">
			{tab === "body" ? (
				<div className="mr-1 border-r border-border pr-2 flex flex-wrap items-center gap-1 whitespace-nowrap">
					<button
						type="button"
						onClick={() => onRawChange(false)}
						disabled={!formattable}
						title={formattable ? undefined : t(translation.ApiStudio.CannotFormat)}
						className={clsx(
							BUTTON,
							"disabled:cursor-not-allowed disabled:opacity-40",
							!raw && formattable ? "bg-text/6 text-text" : "text-muted hover:text-text",
						)}
					>
						{t(translation.ApiStudio.BodyPretty)}
					</button>
					<button
						type="button"
						onClick={() => onRawChange(true)}
						className={clsx(BUTTON, raw || !formattable ? "bg-text/6 text-text" : "text-muted hover:text-text")}
					>
						{t(translation.ApiStudio.BodyRaw)}
					</button>
				</div>
			) : null}

			{(["body", "headers"] as ResponseTab[]).map((responseTab) => (
				<button
					key={responseTab}
					aria-pressed={tab === responseTab}
					type="button"
					onClick={() => onTabChange(responseTab)}
					className={clsx(BUTTON, tab === responseTab ? "bg-text/6 text-text" : "text-muted hover:text-text")}
				>
					{t(responseTab === "body" ? translation.ApiStudio.Body : translation.ApiStudio.Headers)}
					{responseTab === "headers" ? (
						<span aria-hidden className="ml-1 tabular-nums">
							{headerCount}
						</span>
					) : null}
				</button>
			))}
		</div>
	);
}
