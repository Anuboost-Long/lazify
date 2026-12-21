import type { Approval, ApprovalRequest } from "../../swarm/swarm-approval";
import { classify, type ControlAction, type ControlInfo } from "./risk";

export type Decision = Approval | "refused";
export type AskApproval = (request: ApprovalRequest) => Promise<Approval>;

const PROJECT_PATH = "lazify:app-control";
const MAX_TEXT = 80;

const clip = (text: string) => (text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}…` : text);

export function describeAction(control: ControlInfo, action: ControlAction): string {
	const target = control.label || control.role;
	const where = control.inTerminal ? " in the terminal" : "";
	switch (action.kind) {
		case "type":
			return `Type "${clip(action.text)}" into ${target}${where}`;
		case "select":
			return `Select "${clip(action.value)}" in ${target}`;
		case "slider":
			return `Set ${target} to ${action.value}`;
		case "click":
			return `Click "${target}"${where}`;
		default:
			return `${action.kind} ${target}`;
	}
}

/** The caller runs the DOM action only when this returns "approved". */
export async function guardAction(control: ControlInfo, action: ControlAction, ask: AskApproval): Promise<Decision> {
	const verdict = classify(control, action);
	if (verdict === "refuse") return "refused";
	if (verdict === "none") return "approved";
	return ask({
		kind: "app",
		projectPath: PROJECT_PATH,
		projectName: "Lazify",
		message: describeAction(control, action),
	});
}
