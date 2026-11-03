import { lazy, Suspense, useMemo } from "react";

import { flowLayout } from "../../lib/flow-layout";
import type { ApiDetail } from "../../lib/lens-model";

const FlowScene3D = lazy(async () => ({ default: (await import("./FlowScene3D")).FlowScene3D }));

type EndpointDetail = Extract<ApiDetail, { kind: "endpoint" }>;

/** The picked endpoint's flow as a hologram filling its container. */
export function EndpointHologram({
	detail,
	onOpenSource,
}: Readonly<{ detail: EndpointDetail; onOpenSource: (path: string, line: number) => void }>) {
	const flow = useMemo(() => flowLayout(detail.chain, detail.endpoint), [detail.chain, detail.endpoint]);
	return (
		<Suspense fallback={null}>
			<FlowScene3D flow={flow} onOpenSource={onOpenSource} />
		</Suspense>
	);
}
