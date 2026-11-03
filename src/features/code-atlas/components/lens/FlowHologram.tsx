import { lazy, Suspense, useMemo } from "react";

import type { EndpointChain } from "../../lib/endpoint-chain";
import { flowLayout, type FlowLayer } from "../../lib/flow-layout";

const FlowScene3D = lazy(async () => ({ default: (await import("./FlowScene3D")).FlowScene3D }));

interface FlowHologramProps {
	chain: EndpointChain;
	root: { name: string; at?: { path: string; line: number } };
	rootLayer: FlowLayer;
	onOpenSource: (path: string, line: number) => void;
}

/** A flow, whether an endpoint's or a screen's, as a hologram filling its container. */
export function FlowHologram({ chain, root, rootLayer, onOpenSource }: Readonly<FlowHologramProps>) {
	const flow = useMemo(() => flowLayout(chain, root, rootLayer), [chain, root, rootLayer]);
	return (
		<Suspense fallback={null}>
			<FlowScene3D flow={flow} onOpenSource={onOpenSource} />
		</Suspense>
	);
}
