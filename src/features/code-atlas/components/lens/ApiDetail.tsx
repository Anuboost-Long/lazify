import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";

import type { ApiDetail as Detail } from "../../lib/lens-model";
import { DetailHeader, DetailSection } from "./DetailSection";
import { EndpointChain } from "./EndpointChain";
import { EndpointFlow } from "./EndpointFlow";
import { hostLabel } from "./host-label";
import { ServerRoute } from "./ServerRoute";
import { ConfidenceTag, SourceLink } from "./SourceLink";

const T = translation.CodeAtlas;

const AUTH_LABELS = { required: T.AuthRequired, anonymous: T.AuthAnonymous, none: T.AuthNone } as const;

interface ApiDetailProps {
	detail: Detail;
	/** False when the flow is drawn elsewhere, as the hologram behind the panel. */
	showFlow?: boolean;
	onOpenSource: (path: string, line: number) => void;
	onConfirmLink: (from: string, to: string) => void;
	onRemoveLink: (from: string, to: string) => void;
}

/** One API call or endpoint: where it is written, who makes it, which screens reach it. */
export function ApiDetail({
	detail,
	showFlow = true,
	onOpenSource,
	onConfirmLink,
	onRemoveLink,
}: Readonly<ApiDetailProps>) {
	const { t } = useTranslation();

	if (detail.kind === "job")
		return (
			<div className="flex flex-col">
				<DetailHeader title={detail.job.name}>
					<div className="mt-1">
						<SourceLink at={detail.job.at} onOpen={onOpenSource} />
					</div>
					{detail.summary ? <p className="mt-1 text-xs text-muted">{detail.summary}</p> : null}
				</DetailHeader>
			</div>
		);

	if (detail.kind === "endpoint") {
		const { endpoint, handlerAt } = detail;
		return (
			<div className="flex flex-col">
				<DetailHeader title={endpoint.name}>
					<div className="mt-1 flex flex-wrap items-center gap-2">
						<SourceLink at={endpoint.at} onOpen={onOpenSource} />
						<ConfidenceTag confidence={endpoint.confidence} />
					</div>
					{detail.summary ? <p className="mt-1 text-xs text-muted">{detail.summary}</p> : null}
				</DetailHeader>
				<p className="flex flex-wrap items-baseline gap-x-2 border-b border-border py-3 text-xs">
					<span className="text-muted">{t(T.HandlerLabel)}</span>
					<span className="font-mono text-text">{endpoint.handler}</span>
					{handlerAt ? <SourceLink at={handlerAt} onOpen={onOpenSource} /> : null}
				</p>
				<p className="border-b border-border py-3 text-xs text-text">{t(AUTH_LABELS[endpoint.auth ?? "none"])}</p>
				{showFlow ? <EndpointFlow chain={detail.chain} root={endpoint} onOpenSource={onOpenSource} /> : null}
				<EndpointChain chain={detail.chain} folded onOpenSource={onOpenSource} />
				<DetailSection title={t(T.SectionCallers)} count={detail.callers.length} empty={t(T.CallersNone)}>
					<ul className="flex flex-col">
						{detail.callers.map((caller) => (
							<li key={caller.id} className="flex items-baseline gap-2 py-1 text-xs">
								<span className="min-w-0 flex-1 truncate font-mono text-text">
									{caller.request.method ?? "?"} {caller.request.path}
									{caller.project ? <span className="text-muted"> · {caller.project}</span> : null}
								</span>
								<ConfidenceTag confidence={caller.confidence} always />
								<SourceLink at={caller.at} onOpen={onOpenSource} short />
							</li>
						))}
					</ul>
				</DetailSection>
			</div>
		);
	}

	const { call, callers, owner } = detail;
	const host = hostLabel(call.request.base, t);
	return (
		<div className="flex flex-col">
			<DetailHeader title={`${call.request.method ?? "?"} ${call.request.path ?? t(T.PathUnknown)}`}>
				<p className="mt-1 text-xs text-muted">{host}</p>
				<div className="mt-1">
					<SourceLink at={call.at} onOpen={onOpenSource} />
				</div>
			</DetailHeader>
			{owner ? (
				<p className="flex flex-wrap items-baseline gap-x-2 border-b border-border py-3 text-xs">
					<span className="text-muted">{t(T.OwnerLabel)}</span>
					<span className="font-mono text-text">{owner.name}</span>
					<SourceLink at={owner.at} onOpen={onOpenSource} />
				</p>
			) : null}
			<ServerRoute
				server={detail.server}
				unmatched={detail.unmatched}
				onOpenSource={onOpenSource}
				onConfirmLink={onConfirmLink}
				onRemoveLink={onRemoveLink}
			/>
			<DetailSection title={t(T.CallersLabel)} count={callers.length} empty={t(T.CallersUnknown)}>
				<ul className="flex flex-col gap-1">
					{callers.map((caller) => (
						<li key={caller.id} className="flex flex-wrap items-baseline gap-x-2 text-xs">
							<span className="font-mono text-text">{caller.name}</span>
							<SourceLink at={caller.at} onOpen={onOpenSource} />
						</li>
					))}
				</ul>
			</DetailSection>
		</div>
	);
}
