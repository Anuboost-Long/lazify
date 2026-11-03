import clsx from "clsx";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";

import type { EndpointChain as Chain } from "../../lib/endpoint-chain";
import { DetailSection } from "./DetailSection";
import { ConfidenceTag, SourceLink } from "./SourceLink";

const T = translation.CodeAtlas;

const INDENT_REM = 0.875;

interface EndpointChainProps {
	chain: Chain;
	/** Depth of the first hop: 2 below an endpoint (its handler is the first), 1 below a function. */
	firstDepth?: number;
	/** Starts closed, when the same chain is drawn above. */
	folded?: boolean;
	onOpenSource: (path: string, line: number) => void;
}

/** What the handler goes on to call and the data it touches, indented by how far from the handler. */
export function EndpointChain({ chain, firstDepth = 2, folded = false, onOpenSource }: Readonly<EndpointChainProps>) {
	const { t } = useTranslation();
	const steps = chain.steps.filter((step) => step.via !== "handles");
	return (
		<DetailSection title={t(T.SectionChain)} count={steps.length} empty={t(T.NoneChain)} folded={folded}>
			<ul className="flex flex-col">
				{steps.map((step) => {
					const isData = step.via === "reads" || step.via === "writes";
					return (
						<li
							key={`${step.node.id}:${step.depth}`}
							style={{ paddingLeft: `${(step.depth - firstDepth) * INDENT_REM}rem` }}
							className="flex items-baseline gap-2 py-1"
						>
							<span
								className={clsx(
									"min-w-0 flex-1 truncate font-mono text-xs",
									isData ? "text-accent" : "text-text",
									step.confidence === "inferred" && "italic",
								)}
								title={step.note}
							>
								{step.node.name}
							</span>
							{isData ? (
								<span className="shrink-0 text-[10px] font-semibold uppercase tracking-wide text-muted">
									{t(step.via === "writes" ? T.ChainWrites : T.ChainReads)}
								</span>
							) : null}
							<ConfidenceTag confidence={step.confidence} />
							<SourceLink at={step.at} onOpen={onOpenSource} short />
						</li>
					);
				})}
			</ul>
			{chain.truncated ? <p className="mt-1.5 text-[11px] text-muted">{t(T.ChainTruncated)}</p> : null}
		</DetailSection>
	);
}
