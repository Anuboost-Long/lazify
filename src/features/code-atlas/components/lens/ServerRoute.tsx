import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";

import type { ServerMatch } from "../../lib/lens-model";
import type { Unmatched } from "../../lib/match-calls";
import { DetailSection } from "./DetailSection";
import { ConfidenceTag, SourceLink } from "./SourceLink";

const T = translation.CodeAtlas;

const UNMATCHED_REASONS: Record<Unmatched, string> = {
	pathUnknown: T.TraceReasonPath,
	noRoute: T.ServerNone,
	ambiguous: T.ServerAmbiguous,
};

const ACTION =
	"mt-2 self-start rounded-md border border-border px-2 py-1 text-[11px] font-medium text-text hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent";

interface ServerRouteProps {
	server: ServerMatch | null;
	unmatched: Unmatched | null;
	onOpenSource: (path: string, line: number) => void;
	onConfirmLink: (from: string, to: string) => void;
	onRemoveLink: (from: string, to: string) => void;
}

/** The route a client call reaches, with how it was matched and the one thing that would settle it: the user's say-so about which server the app talks to. */
export function ServerRoute({
	server,
	unmatched,
	onOpenSource,
	onConfirmLink,
	onRemoveLink,
}: Readonly<ServerRouteProps>) {
	const { t } = useTranslation();
	const reason = t(UNMATCHED_REASONS[unmatched ?? "noRoute"]);
	const pair =
		server?.client && server.server && server.client.id !== server.server.id
			? { from: server.client, to: server.server, confirmed: server.confirmed }
			: null;
	return (
		<DetailSection title={t(T.SectionServer)} count={server ? 1 : 0} empty={reason}>
			{server ? (
				<div className="flex flex-col text-xs">
					<div className="flex flex-wrap items-baseline gap-x-2">
						<span className="font-mono text-text">{server.endpoint.name}</span>
						<ConfidenceTag confidence={server.confidence} always />
						<SourceLink at={server.endpoint.at} onOpen={onOpenSource} short />
					</div>
					<p className="mt-1 text-[11px] text-muted">{server.note}</p>
					{pair ? (
						<button
							type="button"
							onClick={() => (pair.confirmed ? onRemoveLink : onConfirmLink)(pair.from.id, pair.to.id)}
							className={ACTION}
						>
							{pair.confirmed ? t(T.RemoveLink) : t(T.ConfirmLink, { from: pair.from.name, to: pair.to.name })}
						</button>
					) : null}
				</div>
			) : null}
		</DetailSection>
	);
}
