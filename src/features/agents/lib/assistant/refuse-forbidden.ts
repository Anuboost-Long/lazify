import { Refusal } from "../swarm/swarm-tools";
import { forbiddenParts } from "./safety/dangerous-text";

export function refuseForbidden(text: string) {
	const reasons = forbiddenParts(text);
	if (reasons.length)
		throw new Refusal(
			`Never allowed (${reasons.join(", ")}). The assistant does not delete data or download things onto this computer, and the user cannot approve it. Tell the user it was refused.`,
		);
}
