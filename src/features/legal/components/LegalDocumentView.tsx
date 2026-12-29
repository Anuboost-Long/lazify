import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { BodyText, CardTitle, OverlineText, SmallText, SectionTitle } from "@/shared/typography";
import UiIcon from "@/shared/ui/icons/UiIcon";

import type { LegalBlock, LegalDocument } from "../content/types";

interface LegalDocumentViewProps {
	doc: LegalDocument;
}

function slugify(value: string): string {
	return value
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/(^-|-$)/g, "");
}

function scrollToSection(id: string) {
	window.document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
}

/** The copy itself is the identity: these documents are static and never reorder. */
function blockKey(block: LegalBlock): string {
	return block.kind === "paragraph" ? block.text : block.items.join("|");
}

/** Renders any {@link LegalDocument} as a readable article with a contents rail. */
export function LegalDocumentView({ doc }: Readonly<LegalDocumentViewProps>) {
	const { t } = useTranslation();
	const sections = doc.sections.map((section) => ({
		...section,
		id: slugify(section.heading),
	}));

	return (
		<div className="mx-auto grid max-w-[40rem] gap-6 @3xl:max-w-none @3xl:grid-cols-[minmax(0,1fr)_14rem]">
			<article className="min-w-0 rounded-xl border border-border bg-soft/50 p-4 wrap-anywhere @lg:p-6 @4xl:p-8">
				<header className="border-b border-border pb-6">
					<div className="flex items-center gap-2 text-muted">
						<UiIcon name={doc.icon} className="size-4 shrink-0" />
						<OverlineText>{t(translation.Settings.Legal)}</OverlineText>
					</div>
					<SectionTitle as="h2" className="mt-3 text-balance">
						{t(doc.titleKey)}
					</SectionTitle>
					<SmallText className="mt-1">Effective {doc.effectiveDate}</SmallText>
					<BodyText className="mt-4 leading-6">{doc.summary}</BodyText>
				</header>

				<div className="mt-6 space-y-7">
					{sections.map((section) => (
						<section key={section.id} id={section.id} className="scroll-mt-4">
							<CardTitle as="h3">{section.heading}</CardTitle>
							<div className="mt-2 flex flex-col gap-3">
								{section.blocks.map((block) =>
									block.kind === "paragraph" ? (
										<BodyText key={blockKey(block)} className="leading-6">
											{block.text}
										</BodyText>
									) : (
										<ul key={blockKey(block)} className="list-disc space-y-2 pl-5 text-sm leading-6 marker:text-muted">
											{block.items.map((item) => (
												<li key={item} className="pl-1">
													<BodyText as="span" className="leading-6">
														{item}
													</BodyText>
												</li>
											))}
										</ul>
									),
								)}
							</div>
						</section>
					))}
				</div>
			</article>

			{/* Contents rail */}
			<aside className="hidden @3xl:block">
				<nav className="sticky top-4 flex max-h-[calc(100dvh-8rem)] flex-col gap-0.5 overflow-y-auto p-1">
					<OverlineText className="px-2 pb-2">On this page</OverlineText>
					{sections.map((section) => (
						<button
							key={section.id}
							type="button"
							onClick={() => scrollToSection(section.id)}
							className="shrink-0 rounded-md px-2 py-1.5 text-left text-muted underline-offset-4 hover:bg-soft hover:text-text hover:underline focus-visible:text-text focus-visible:outline-2 focus-visible:outline-accent pointer-coarse:min-h-11"
						>
							<SmallText as="span" tone="inherit" className="leading-5">
								{section.heading}
							</SmallText>
						</button>
					))}
				</nav>
			</aside>
		</div>
	);
}
