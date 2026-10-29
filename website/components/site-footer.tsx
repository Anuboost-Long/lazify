import Link from "next/link";

import { BrandIcon } from "@/components/brand-icon";
import { site } from "@/lib/site";

export function SiteFooter() {
	return (
		<footer className="px-5 pb-10 pt-6 sm:px-8">
			<div className="mx-auto flex max-w-7xl flex-col gap-6 border-t border-white/8 pt-8 sm:flex-row sm:items-center sm:justify-between">
				<Link href="/" className="flex items-center gap-2.5 text-sm font-semibold">
					<BrandIcon size={28} className="rounded-lg" /> Lazify
				</Link>
				<div className="flex flex-wrap items-center gap-5 text-xs text-stone-500">
					<Link href="/features" className="hover:text-white">
						Features
					</Link>
					<Link href="/how-it-works" className="hover:text-white">
						How it works
					</Link>
					<Link href="/chain" className="hover:text-white">
						Chain
					</Link>
					<a href="/#download" className="hover:text-white">
						Download
					</a>
					<a href="/donate" className="text-rose-300/80 hover:text-rose-200">
						Donate
					</a>
					<a href="/privacy" className="hover:text-white">
						Privacy
					</a>
					<a href="/terms" className="hover:text-white">
						Terms
					</a>
					<a href={site.distRepo} target="_blank" rel="noreferrer" className="hover:text-white">
						GitHub
					</a>
				</div>
			</div>
		</footer>
	);
}
