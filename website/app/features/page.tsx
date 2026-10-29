import type { Metadata } from "next";
import { ArrowRight } from "lucide-react";
import Link from "next/link";

import { DownloadButton } from "@/components/download-button";
import { FeaturesNav } from "@/components/features-nav";
import { Reveal } from "@/components/reveal";
import { ScreenshotCrop } from "@/components/screenshot-crop";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { site } from "@/lib/site";

export const metadata: Metadata = {
	title: "Features — Lazify",
	description: "Every part of the window: scripts, project health, agents, browser, and templates.",
};

const sections = [
	{
		id: "scripts",
		title: "Scripts, without the terminal hunt.",
		description:
			"Lazify reads the scripts already defined in package.json and puts a Run button beside each one. Output stays attached to the project, not a stray terminal tab you lose track of.",
		src: "/showcase/project-scripts.png",
		alt: "Lazify project scripts view with runnable development and build commands",
		crop: { x: 0.23, y: 0.06, w: 0.72, h: 0.56 },
	},
	{
		id: "health",
		title: "See maintenance before it becomes a blocker.",
		description:
			"Outdated packages and security findings stay visible and organized, with one copy button to hand the whole list to an agent and ask it to work through them.",
		src: "/showcase/project-health.png",
		alt: "Lazify project health view showing outdated packages and security findings",
		crop: { x: 0.23, y: 0.06, w: 0.72, h: 0.56 },
	},
	{
		id: "agents",
		title: "Agents that live inside the project, not beside it.",
		description:
			"Claude and Codex run with the right project already in context. Select code and send it straight into the conversation, no copy-pasting a file path first.",
		src: "/showcase/project-agents.png",
		alt: "Claude and Codex agent sessions open in a Lazify project",
		crop: { x: 0, y: 0.03, w: 1, h: 0.82 },
	},
	{
		id: "templates",
		title: "Start from a stack you already trust.",
		description: "A maintained stack, or a saved project template you built once and shape before generation.",
		src: "/showcase/project-scaffolds.png",
		alt: "Lazify project scaffolds for Expo, Next.js, React Native, and Vite",
		crop: { x: 0.06, y: 0.08, w: 0.88, h: 0.6 },
	},
	{
		id: "browser",
		title: "Research without breaking the workspace.",
		description: "Docs, GitHub, and your localhost preview open beside the project they belong to.",
		src: "/showcase/integrated-browser.png",
		alt: "GitHub repository open inside the Lazify built-in browser",
		crop: { x: 0.08, y: 0.1, w: 0.84, h: 0.58 },
	},
	{
		id: "monitor",
		title: "Watch every running session on one wall.",
		description: "Follow scripts and agents at the same time, expand the one that needs attention, leave the rest running.",
		src: "/showcase/live-monitor.png",
		alt: "Lazify live monitor showing a development process, Claude, and Codex",
		crop: { x: 0.04, y: 0.1, w: 0.92, h: 0.56 },
	},
	{
		id: "environment",
		title: "Manage variables without exposing their values.",
		description: "Review and update .env entries from a focused workspace that keeps sensitive values masked until you choose to reveal them.",
		src: "/showcase/environment-variables.png",
		alt: "Lazify environment variable manager with masked project values",
		crop: { x: 0.08, y: 0.08, w: 0.84, h: 0.58 },
	},
];

export default function FeaturesPage() {
	return (
		<main className="bg-[#08100e] text-stone-100">
			<SiteHeader />

			<section className="px-5 pb-16 pt-36 sm:px-8 lg:pt-44">
				<div className="mx-auto max-w-7xl">
					<h1 className="max-w-3xl text-balance font-display text-[clamp(2.4rem,5vw,4.2rem)] font-semibold leading-[1.0] tracking-[-.015em] text-[#f4f3ed]">
						Everything a project needs, already in the window.
					</h1>
					<p className="mt-6 max-w-xl text-base leading-7 text-stone-400 sm:text-lg">
						Lazify doesn&apos;t add tools. It puts the ones you already use next to each other, so switching
						between them stops costing you anything.
					</p>
				</div>
			</section>

			<section className="border-t border-white/8 px-5 pb-24 sm:px-8">
				<div className="mx-auto grid max-w-7xl gap-x-12 gap-y-14 lg:grid-cols-[200px_minmax(0,1fr)]">
					<FeaturesNav />

					<div className="min-w-0">
						{sections.map((section, index) => (
							<section
								key={section.id}
								id={section.id}
								className="scroll-mt-28 border-t border-white/10 py-14 first:border-t-0 first:pt-0"
							>
								<Reveal>
									<div className="grid gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:items-center lg:gap-14">
										<div className={index % 2 === 1 ? "lg:order-2" : undefined}>
											<h2 className="font-display text-2xl font-semibold leading-tight text-white sm:text-3xl">
												{section.title}
											</h2>
											<p className="mt-4 max-w-sm text-[15px] leading-7 text-stone-400">{section.description}</p>
										</div>
										<ScreenshotCrop src={section.src} alt={section.alt} {...section.crop} />
									</div>
								</Reveal>
							</section>
						))}
					</div>
				</div>
			</section>

			<section className="border-t border-white/8 px-5 py-20 sm:px-8 lg:py-24">
				<div className="mx-auto flex max-w-7xl flex-col items-start gap-8 sm:flex-row sm:items-center sm:justify-between">
					<div>
						<h2 className="font-display text-2xl font-semibold text-white sm:text-3xl">
							See it as one real task, start to finish.
						</h2>
						<Link
							href="/how-it-works"
							className="mt-3 inline-flex items-center gap-2 text-sm font-semibold text-emerald-300 transition-colors hover:text-emerald-200"
						>
							Walk through it <ArrowRight size={15} />
						</Link>
					</div>
					<DownloadButton href={site.macDownloads[0].href} primary>
						Download for macOS
					</DownloadButton>
				</div>
			</section>

			<SiteFooter />
		</main>
	);
}
