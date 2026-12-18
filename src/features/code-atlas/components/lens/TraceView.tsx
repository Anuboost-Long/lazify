import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";

import type { AtlasNode, EdgeKind } from "../../lib/atlas-graph";
import type { ScreenRow, Trace, TraceEnd } from "../../lib/lens-model";
import { DetailHeader, DetailSection } from "./DetailSection";
import { ConfidenceTag, SourceLink } from "./SourceLink";

const T = translation.CodeAtlas;

const KIND_LABELS: Partial<Record<AtlasNode["kind"], string>> = {
	screen: T.KindScreen,
	component: T.KindComponent,
	symbol: T.KindSymbol,
	api_client_call: T.KindApiClientCall,
	http_endpoint: T.KindHttpEndpoint,
	data_access: T.KindDataAccess,
};

const VIA_LABELS: Partial<Record<EdgeKind, string>> = {
	renders: T.EdgeRenders,
	calls: T.EdgeCalls,
	triggers: T.EdgeTriggers,
	requests: T.EdgeRequests,
	routes_to: T.EdgeRoutesTo,
	handles: T.EdgeHandles,
	reads: T.EdgeReads,
	writes: T.EdgeWrites,
};

type Translate = (key: string, options?: Record<string, unknown>) => string;

/** Why a trace stops at the client's code, or what it leaves out of the server's. */
function endReason(end: TraceEnd, t: Translate) {
	switch (end.kind) {
		case "pathUnknown":
			return t(T.TraceReasonPath);
		case "noServer":
			return t(T.TraceReasonNotLinked);
		case "noRoute":
			return t(T.TraceReasonNoRoute);
		case "ambiguous":
			return t(T.TraceReasonAmbiguous);
		case "served":
			return end.truncated ? t(T.TraceServerTruncated) : null;
	}
}

function EndLine({ end }: Readonly<{ end: TraceEnd }>) {
	const { t } = useTranslation();
	const reason = endReason(end, t);
	if (!reason) return null;
	if (end.kind === "served") return <li className="mt-0.5 text-muted">{reason}</li>;
	return (
		<li className="mt-0.5 text-warning">
			<span className="font-semibold">{t(T.TraceEnd)}.</span> {reason}
		</li>
	);
}

interface TraceViewProps {
	screen: ScreenRow;
	traces: Trace[];
	onOpenSource: (path: string, line: number) => void;
}

/** A screen's requests, each followed step by step from the screen to the call, ending where the client's code ends. */
export function TraceView({ screen, traces, onOpenSource }: Readonly<TraceViewProps>) {
	const { t } = useTranslation();
	return (
		<div className="flex flex-col">
			<DetailHeader title={screen.name}>
				<div className="mt-1">
					<SourceLink at={screen.at} onOpen={onOpenSource} />
				</div>
			</DetailHeader>
			<DetailSection title={t(T.TraceTitle)} count={traces.length} empty={t(T.NoneCalls)}>
				<div className="flex flex-col gap-4">
					{traces.map((trace) => (
						<ol key={trace.call.id} className="flex flex-col gap-1 border-l border-border pl-3 text-xs">
							{trace.steps.map((step) => (
								<li
									key={step.node.id}
									style={{ marginLeft: `${(step.depth ?? 0) * 0.75}rem` }}
									className="flex flex-wrap items-baseline gap-x-2"
								>
									{step.via ? <span className="text-muted">{t(VIA_LABELS[step.via] ?? step.via)}</span> : null}
									<span className="text-[10px] uppercase tracking-wide text-muted">
										{t(KIND_LABELS[step.kind] ?? step.kind)}
									</span>
									<span className="font-mono text-text">{step.node.name}</span>
									<SourceLink at={step.at} onOpen={onOpenSource} />
									<ConfidenceTag confidence={step.node.confidence} always={step.via !== null} />
									{step.note ? <span className="basis-full text-[11px] text-muted">{step.note}</span> : null}
								</li>
							))}
							<EndLine end={trace.end} />
						</ol>
					))}
				</div>
			</DetailSection>
		</div>
	);
}
