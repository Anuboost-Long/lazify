import clsx from "clsx";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { SectionTitle, SmallText } from "@/shared/typography";
import UiIcon from "@/shared/ui/icons/UiIcon";

/**
 * What a new tab shows before it is pointed anywhere.
 *
 * Native rather than a loaded homepage, which is the cheaper half of the point:
 * an empty tab costs nothing until the user asks for something, where pointing
 * it at a real start page would spin up a whole renderer to sit idle.
 */

interface Shortcut {
	label: string;
	url: string;
	icon: "media-video" | "code" | "chat-question" | "html";
}

const SHORTCUTS: Shortcut[] = [
	{ label: "YouTube", url: "https://www.youtube.com", icon: "media-video" },
	{ label: "GitHub", url: "https://github.com", icon: "code" },
	{ label: "Stack Overflow", url: "https://stackoverflow.com", icon: "chat-question" },
	{ label: "MDN", url: "https://developer.mozilla.org", icon: "html" },
];

interface BrowserStartPageProps {
	/** Takes raw input — a URL or a search phrase, resolved upstream. */
	onGo: (input: string) => void;
}

export function BrowserStartPage({ onGo }: Readonly<BrowserStartPageProps>) {
	const { t } = useTranslation();
	const [query, setQuery] = useState("");

	return (
		<div className="h-full overflow-auto p-4">
			<div className="mx-auto max-w-xl rounded-xl border border-border bg-soft/50">
				<SectionTitle className="px-5 pt-5">{t(translation.Browser.StartTitle)}</SectionTitle>
				<form
					onSubmit={(event) => {
						event.preventDefault();
						if (query.trim()) onGo(query);
					}}
					className="px-5 pb-5 pt-3"
				>
					<div className="relative flex min-w-0 flex-1 items-center">
						<UiIcon name="search" className="pointer-events-none absolute left-3 h-4 w-4 text-muted" />
						<input
							autoFocus
							value={query}
							onChange={(event) => setQuery(event.target.value)}
							spellCheck={false}
							placeholder={t(translation.Browser.AddressPlaceholder)}
							aria-label={t(translation.Browser.StartSearch)}
							className={clsx(
								"w-full rounded-lg border border-border bg-bg min-h-11 py-2 pl-10 pr-4",
								"text-sm text-text outline-hidden",
								"placeholder:text-muted focus:border-accent focus:ring-2 focus:ring-accent/15",
							)}
						/>
					</div>
				</form>

				<div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,112px),1fr))] gap-1 border-t border-border p-2">
					{SHORTCUTS.map((shortcut) => (
						<button
							key={shortcut.url}
							type="button"
							onClick={() => onGo(shortcut.url)}
							className="flex min-h-11 items-center justify-center gap-1.5 rounded-md hover:bg-text/6 focus-visible:ring-2 focus-visible:ring-accent"
						>
							<UiIcon name={shortcut.icon} className="h-3.5 w-3.5 shrink-0 text-muted" />
							<SmallText className="text-text!">{shortcut.label}</SmallText>
						</button>
					))}
				</div>
			</div>
		</div>
	);
}
