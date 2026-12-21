import { hidesValue, REDACTED, redactTokens } from "../../app-control/snapshot/redact";
import { SwarmScreen } from "../../swarm/swarm-screen";

export function cleanTranscript(raw: string) {
	const screen = new SwarmScreen();
	try {
		screen.write(raw);
		const field = document.createElement("input");
		return screen
			.text()
			.split("\n")
			.map((line) => {
				field.name = line;
				return hidesValue(field) ? REDACTED : redactTokens(line);
			})
			.join("\n");
	} finally {
		screen.dispose();
	}
}

export async function readAssistantLog(runId: string) {
	const { data } = await globalThis.lazify.ptyBacklog(runId);
	return cleanTranscript(data);
}
