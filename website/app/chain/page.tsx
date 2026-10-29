import type { Metadata } from "next";

import { DownloadButton } from "@/components/download-button";
import { Reveal } from "@/components/reveal";
import { ScreenshotCrop } from "@/components/screenshot-crop";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { site } from "@/lib/site";

export const metadata: Metadata = {
	title: "Chain — Lazify",
	description: "Lazify 2.0 runs on Chain, the native desktop framework we built for it.",
};

const layers = [
	{
		name: "Lazify",
		detail: "The app you open. Projects, agents, scripts, the browser, the window itself.",
		accent: "#6ee7b7",
	},
	{
		name: "Chain",
		detail:
			"One stable interface for everything the app needs from the machine it's running on: files, processes, storage, the window.",
		accent: "#67e8f9",
	},
	{
		name: "The operating system",
		detail: "What Chain actually talks to, on your behalf, so Lazify never has to.",
		accent: "#a8a29e",
	},
];

const whyItMatters = [
	{
		title: "Nothing extra to carry",
		detail: "No bundled browser engine shipping inside the app. What you download is what Lazify actually needs to run.",
	},
	{
		title: "One interface, not a patchwork",
		detail: "Every feature in Lazify goes through the same Chain interface, so a change underneath never means rewriting the feature on top of it.",
	},
	{
		title: "Built for what we actually need",
		detail: "Chain doesn't grow speculative capabilities. Every piece of it exists because Lazify needed it first.",
	},
	{
		title: "Ours, end to end",
		detail: "We're not waiting on someone else's roadmap to fix something that's slow or missing. If Lazify needs it, we build it into the layer underneath.",
	},
];

export default function ChainPage() {
	return (
		<main className="overflow-hidden bg-[#08100e] text-stone-100">
			<SiteHeader />

			<section className="px-5 pb-16 pt-36 sm:px-8 lg:pt-44">
				<div className="mx-auto max-w-7xl">
					<h1 className="max-w-3xl text-balance font-display text-[clamp(2.4rem,5vw,4.2rem)] font-semibold leading-[1.0] tracking-[-.015em] text-[#f4f3ed]">
						Lazify 2.0 runs on Chain, the native framework we built for it.
					</h1>
					<p className="mt-6 max-w-xl text-base leading-7 text-stone-400 sm:text-lg">
						Not a browser tab pretending to be an app. A real desktop window, built on something we own end to
						end.
					</p>
				</div>
			</section>

			<section className="border-t border-white/8 px-5 py-20 sm:px-8 lg:py-28">
				<div className="mx-auto max-w-7xl">
					<div className="grid gap-10 lg:grid-cols-2 lg:gap-16">
						<Reveal>
							<h2 className="font-display text-3xl font-semibold leading-tight text-white sm:text-4xl">
								The first version carried a browser just to run on your desktop.
							</h2>
							<p className="mt-5 max-w-md text-base leading-7 text-stone-400">
								That's normal for a desktop app built in React. It's also weight that has nothing to do with
								what Lazify actually does: watch a dev server, run an agent, open a file. None of that needs a
								bundled browser engine shipping alongside your app.
							</p>
						</Reveal>
						<Reveal delay={120}>
							<p className="max-w-md text-base leading-7 text-stone-400">
								So before rebuilding Lazify itself, we built the thing underneath it: a framework that gives a
								React interface direct, native access to the machine it's running on, with nothing extra
								carried along to get there.
							</p>
							<p className="mt-5 max-w-md text-base leading-7 text-stone-400">
								That framework is Chain. Lazify 2.0 is the first real thing built on it.
							</p>
						</Reveal>
					</div>
				</div>
			</section>

			<section className="border-t border-white/8 bg-[#0b1411] px-5 py-20 sm:px-8 lg:py-28">
				<div className="mx-auto max-w-7xl">
					<Reveal>
						<h2 className="max-w-2xl font-display text-3xl font-semibold leading-tight text-white sm:text-4xl">
							Three layers, each with one job.
						</h2>
						<p className="mt-5 max-w-xl text-base leading-7 text-stone-400">
							Lazify's interface never talks to the operating system directly. Everything it needs goes
							through Chain, which is the only layer that's allowed to.
						</p>
					</Reveal>

					<div className="relative mx-auto mt-16 max-w-md">
						<div
							className="absolute left-7 top-7 bottom-7 w-px bg-gradient-to-b from-emerald-300/50 via-white/15 to-white/5 sm:left-1/2 sm:-translate-x-1/2"
							aria-hidden="true"
						/>
						<div className="space-y-6">
							{layers.map((layer, index) => (
								<Reveal key={layer.name} delay={index * 110}>
									<div className="relative flex items-start gap-5 rounded-2xl border border-white/12 bg-[#0c1715] p-6 sm:flex-col sm:items-center sm:p-8 sm:text-center">
										<div
											className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border font-display text-sm font-semibold sm:h-10 sm:w-10"
											style={{ borderColor: `${layer.accent}55`, color: layer.accent, backgroundColor: "#08120f" }}
										>
											{index + 1}
										</div>
										<div>
											<h3 className="font-display text-lg font-semibold text-white sm:mt-4 sm:text-xl">
												{layer.name}
											</h3>
											<p className="mt-1.5 text-[15px] leading-7 text-stone-400 sm:mt-2">{layer.detail}</p>
										</div>
									</div>
								</Reveal>
							))}
						</div>
					</div>
				</div>
			</section>

			<section className="border-t border-white/8 px-5 py-20 sm:px-8 lg:py-28">
				<div className="mx-auto max-w-7xl">
					<div className="grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-center lg:gap-16">
						<Reveal>
							<h2 className="font-display text-3xl font-semibold leading-tight text-white sm:text-4xl">
								This window is the proof.
							</h2>
							<p className="mt-5 max-w-md text-base leading-7 text-stone-400">
								What's on the right isn't a mockup. It's Lazify 2.0, open on Chain, on a real Mac. The clock
								is live. The process list underneath it is real. There's no webpage standing in for an app
								here.
							</p>
						</Reveal>
						<Reveal delay={120}>
							<ScreenshotCrop
								src="/showcase/home-dashboard.png"
								alt="The Lazify home screen running natively on Chain, with recent projects and the day's clock"
								x={0}
								y={0}
								w={1}
								h={1}
							/>
						</Reveal>
					</div>
				</div>
			</section>

			<section className="border-t border-white/8 bg-[#0b1411] px-5 py-20 sm:px-8 lg:py-28">
				<div className="mx-auto max-w-7xl">
					<Reveal>
						<h2 className="max-w-2xl font-display text-3xl font-semibold leading-tight text-white sm:text-4xl">
							Why it's worth building this way.
						</h2>
					</Reveal>
					<div className="mt-12 grid gap-x-12 gap-y-10 sm:grid-cols-2">
						{whyItMatters.map((item, index) => (
							<Reveal key={item.title} delay={index * 80}>
								<div className="border-t border-white/10 pt-6">
									<h3 className="font-semibold text-white">{item.title}</h3>
									<p className="mt-2 text-[15px] leading-7 text-stone-400">{item.detail}</p>
								</div>
							</Reveal>
						))}
					</div>
				</div>
			</section>

			<section className="border-t border-white/8 px-5 py-20 sm:px-8 lg:py-24">
				<div className="mx-auto flex max-w-7xl flex-col items-start gap-8 sm:flex-row sm:items-center sm:justify-between">
					<div>
						<h2 className="font-display text-2xl font-semibold text-white sm:text-3xl">
							Try the app this is actually for.
						</h2>
						<p className="mt-3 max-w-md text-[15px] leading-7 text-stone-400">
							Chain is ours, built for Lazify first. Lazify is what you can download today.
						</p>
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
