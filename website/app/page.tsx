import clsx from "clsx";
import { ArrowRight, Boxes, LayoutGrid, Route, Terminal } from "lucide-react";
import Link from "next/link";

import { DownloadSection } from "@/components/download";
import { DownloadButton } from "@/components/download-button";
import { ProductWindow } from "@/components/product-window";
import { Reveal } from "@/components/reveal";
import { ScreenshotCrop } from "@/components/screenshot-crop";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { site } from "@/lib/site";

export default function Home() {
	return (
		<main id="top" className="overflow-hidden bg-[#08100e] text-stone-100">
			<SiteHeader />

			<section className="px-5 pb-24 pt-36 sm:px-8 lg:pt-44">
				<div className="mx-auto max-w-7xl">
					<div className="max-w-4xl">
						<h1 className="reveal reveal-1 text-balance font-display text-[clamp(2.9rem,6.6vw,6.2rem)] font-semibold leading-[.96] tracking-[-.01em] text-[#f4f3ed]">
							Run Claude and Codex inside the project they&apos;re changing.
						</h1>

						<p className="reveal reveal-2 mt-8 max-w-2xl text-base leading-7 text-stone-400 sm:text-lg sm:leading-8">
							Lazify is a desktop app that gives each project one window: its agents, its dev scripts, a browser, and
							the code. You watch the work happen instead of hunting for the right terminal.
						</p>

						<div className="reveal reveal-3 mt-9 flex flex-col items-stretch gap-3 sm:flex-row sm:items-center">
							<DownloadButton href={site.macDownloads[0].href} primary>
								Download for macOS
							</DownloadButton>
							<a
								href="#download"
								className={clsx(
									"inline-flex min-h-12 items-center justify-center gap-3 rounded-xl",
									"bg-white/5 text-white",
									"border border-white/12",
									"px-5 py-3 text-sm font-bold",
									"transition-[transform,background-color] hover:-translate-y-0.5 hover:bg-white/9",
								)}
							>
								<Terminal size={16} className="opacity-70" /> Install from Terminal
							</a>
						</div>
						<p className="reveal reveal-3 mt-4 text-xs text-stone-500">
							For Apple Silicon and Intel Macs. Windows is on the way.
						</p>
					</div>

					<div id="product" className="reveal reveal-4 scroll-mt-28 pt-16 sm:pt-20">
						<ProductWindow />
					</div>
				</div>
			</section>

			<section className="border-y border-white/8 bg-[#0b1411] px-5 py-24 sm:px-8 lg:py-32">
				<div className="mx-auto max-w-7xl">
					<Reveal>
						<h2 className="max-w-2xl font-display text-3xl font-semibold leading-tight text-[#f4f3ed] sm:text-4xl">
							Three ways to see what Lazify actually does.
						</h2>
					</Reveal>

					<div className="mt-14 grid gap-6 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
						<Reveal>
							<Link
								href="/how-it-works"
								className="group block h-full overflow-hidden rounded-2xl border border-white/10 bg-[#0c1715] transition-colors hover:border-emerald-300/30"
							>
								<ScreenshotCrop
									src="/showcase/project-scripts.png"
									alt="The scripts list for a project, each with a Run button"
									x={0.23}
									y={0.06}
									w={0.72}
									h={0.56}
								/>
								<div className="p-7">
									<div className="flex items-center gap-2 text-sm font-medium text-emerald-300">
										<Route size={14} strokeWidth={1.6} /> Walkthrough
									</div>
									<h3 className="mt-3 font-display text-2xl font-semibold text-white">
										One bug fix, start to finish
									</h3>
									<p className="mt-3 max-w-md text-[15px] leading-7 text-stone-400">
										The six real steps a fix takes, in the one window Lazify gives it.
									</p>
									<span className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-emerald-300">
										See how it works{" "}
										<ArrowRight size={14} className="transition-transform group-hover:translate-x-1" />
									</span>
								</div>
							</Link>
						</Reveal>

						<div className="grid gap-6">
							<Reveal delay={90}>
								<Link
									href="/features"
									className="group block overflow-hidden rounded-2xl border border-white/10 bg-[#0c1715] transition-colors hover:border-cyan-300/30"
								>
									<ScreenshotCrop
										src="/showcase/project-health.png"
										alt="Lazify project health view showing outdated packages and security findings"
										x={0.23}
										y={0.06}
										w={0.72}
										h={0.44}
									/>
									<div className="p-6">
										<div className="flex items-center gap-2 text-sm font-medium text-cyan-300">
											<LayoutGrid size={14} strokeWidth={1.6} /> Reference
										</div>
										<h3 className="mt-2 font-display text-xl font-semibold text-white">Every feature, mapped out</h3>
										<p className="mt-2 text-[15px] leading-6 text-stone-400">
											Scripts, health, agents, templates, browser, and the rest.
										</p>
									</div>
								</Link>
							</Reveal>

							<Reveal delay={160}>
								<Link
									href="/chain"
									className="group block rounded-2xl border border-white/10 bg-gradient-to-br from-[#0c1715] to-[#08120f] p-6 transition-colors hover:border-white/25"
								>
									<div className="flex items-center gap-2 text-sm font-medium text-stone-300">
										<Boxes size={14} strokeWidth={1.6} /> Origin story
									</div>
									<h3 className="mt-3 font-display text-xl font-semibold text-white">
										Built on Chain, our native framework
									</h3>
									<p className="mt-2 text-[15px] leading-6 text-stone-400">
										Why Lazify 2.0 stopped carrying a browser just to run on your desktop.
									</p>
									<span className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-stone-300 group-hover:text-white">
										Meet Chain <ArrowRight size={14} className="transition-transform group-hover:translate-x-1" />
									</span>
								</Link>
							</Reveal>
						</div>
					</div>
				</div>
			</section>

			<DownloadSection />

			<section className="px-5 py-16 sm:px-8">
				<div className="mx-auto max-w-7xl">
					<p className="max-w-2xl text-base leading-7 text-stone-400">
						Lazify is built by one developer and is free to download. If it saves you time, you can{" "}
						<a
							href="/donate"
							className="text-rose-200 underline decoration-rose-300/40 underline-offset-4 hover:decoration-rose-200"
						>
							send a coffee with KHQR
						</a>
						.
					</p>
				</div>
			</section>

			<SiteFooter />
		</main>
	);
}
