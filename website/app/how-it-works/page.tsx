import type { Metadata } from "next";
import Link from "next/link";

import { DownloadButton } from "@/components/download-button";
import { Reveal } from "@/components/reveal";
import { ScreenshotCrop } from "@/components/screenshot-crop";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { StickyVisual } from "@/components/sticky-visual";
import { site } from "@/lib/site";

export const metadata: Metadata = {
	title: "How it works — Lazify",
	description: "One real bug fix, start to finish, in the window Lazify gives it.",
};

const steps = [
	{
		id: "open",
		title: "Open the project",
		description:
			"Lazify remembers where you left off. Pick a project from the home screen and it opens to the window you'll actually work in, not a blank editor.",
		src: "/showcase/home-dashboard.png",
		alt: "The Lazify home screen with recent projects and the day's clock",
		crop: { x: 0, y: 0, w: 1, h: 1 },
	},
	{
		id: "scripts",
		title: "Start the dev server",
		description: "Every script in package.json gets a Run button. No remembering which terminal tab it's running in.",
		src: "/showcase/project-scripts.png",
		alt: "The scripts list for a project, each with a Run button",
		crop: { x: 0.325, y: 0.092, w: 0.64, h: 0.5 },
	},
	{
		id: "agent",
		title: "Hand the code to an agent",
		description:
			"Select the lines that matter and send them to Claude or Codex. The agent is already running in that project's folder, so there's no path to paste in first.",
		src: "/showcase/code-to-agent.png",
		alt: "Selected code in the editor with a Send to agent button",
		crop: { x: 0.325, y: 0.1, w: 0.44, h: 0.42 },
	},
	{
		id: "monitor",
		title: "Watch both at once",
		description:
			"The live monitor puts the dev server and every agent session side by side, so you see the fix land while it's being made, not after.",
		src: "/showcase/live-monitor.png",
		alt: "The live monitor showing a dev server and Claude side by side",
		crop: { x: 0.07, y: 0.185, w: 0.59, h: 0.405 },
	},
	{
		id: "health",
		title: "Check it didn't leave a mess",
		description:
			"Before you call it done, Project Health shows what the change touched: outdated packages, new advisories, nothing hidden.",
		src: "/showcase/project-health.png",
		alt: "Lazify project health view showing outdated packages and security findings",
		crop: { x: 0.23, y: 0.1, w: 0.72, h: 0.5 },
	},
	{
		id: "ship",
		title: "Open the PR without leaving the window",
		description: "The built-in browser opens GitHub right beside the project, so review happens without a tab switch.",
		src: "/showcase/integrated-browser.png",
		alt: "GitHub repository open inside the Lazify built-in browser",
		crop: { x: 0.1, y: 0.14, w: 0.8, h: 0.5 },
	},
] as const;

export default function HowItWorksPage() {
	return (
		<main className="bg-[#08100e] text-stone-100">
			<SiteHeader />

			<section className="px-5 pb-12 pt-36 sm:px-8 lg:pt-44">
				<div className="mx-auto max-w-7xl">
					<h1 className="max-w-3xl text-balance font-display text-[clamp(2.4rem,5vw,4.2rem)] font-semibold leading-[1.0] tracking-[-.015em] text-[#f4f3ed]">
						One bug fix, start to finish.
					</h1>
					<p className="mt-6 max-w-xl text-base leading-7 text-stone-400 sm:text-lg">
						Not a feature tour. The same six steps a real fix takes, in the one window Lazify gives it.
					</p>
				</div>
			</section>

			<section className="border-t border-white/8 px-5 py-8 sm:px-8">
				<div className="mx-auto max-w-7xl lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
					<ol>
						{steps.map((step, index) => (
							<li
								key={step.id}
								id={step.id}
								className="scroll-mt-28 border-t border-white/10 py-14 first:border-t-0 first:pt-0 last:border-b lg:flex lg:min-h-[66vh] lg:flex-col lg:justify-center lg:py-10"
							>
								<Reveal>
									<span className="font-display text-5xl font-semibold leading-none text-emerald-300">
										{index + 1}
									</span>
									<h2 className="mt-6 font-display text-2xl font-semibold leading-tight text-white sm:text-3xl">
										{step.title}
									</h2>
									<p className="mt-4 max-w-md text-base leading-7 text-stone-400">{step.description}</p>
									<div className="mt-8 lg:hidden">
										<ScreenshotCrop src={step.src} alt={step.alt} {...step.crop} />
									</div>
								</Reveal>
							</li>
						))}
					</ol>

					<StickyVisual steps={steps} />
				</div>
			</section>

			<section className="px-5 py-20 sm:px-8 lg:py-24">
				<div className="mx-auto flex max-w-7xl flex-col items-start gap-8 sm:flex-row sm:items-center sm:justify-between">
					<div>
						<h2 className="font-display text-2xl font-semibold text-white sm:text-3xl">
							That&apos;s the whole loop. No tab you built yourself.
						</h2>
						<Link
							href="/chain"
							className="mt-3 inline-block text-sm font-semibold text-emerald-300 transition-colors hover:text-emerald-200"
						>
							See what it&apos;s built on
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
