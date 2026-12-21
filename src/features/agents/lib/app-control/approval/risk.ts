export interface ControlInfo {
	role: string;
	label: string;
	inputType?: string;
	name?: string;
	autocomplete?: string;
	inConfirmDialog?: boolean;
	inTerminal?: boolean;
	markedWrite?: boolean;
}

export type ControlAction =
	| { kind: "click" }
	| { kind: "type"; text: string }
	| { kind: "select"; value: string }
	| { kind: "slider"; value: number }
	| { kind: "scroll"; direction: "up" | "down" }
	| { kind: "navigate" }
	| { kind: "tab" }
	| { kind: "toggle-expanded" };

export type Verdict = "refuse" | "approve" | "none";

const SECRET_FIELD =
	/pass(word|wd|code|phrase)|pwd|secret|api[-_ ]?key|token|otp|one-time|cvv|cvc|card[-_ ]?number|ssn/i;
const SECRET_AUTOCOMPLETE = /(current|new)-password|one-time-code|cc-/i;

export function isSecretField({ inputType, name, label, autocomplete }: ControlInfo): boolean {
	if (inputType === "password") return true;
	if (autocomplete && SECRET_AUTOCOMPLETE.test(autocomplete)) return true;
	return SECRET_FIELD.test(`${name ?? ""} ${label}`);
}

export function classify(control: ControlInfo, action: ControlAction): Verdict {
	if (action.kind === "type" && isSecretField(control)) return "refuse";
	switch (action.kind) {
		case "scroll":
		case "navigate":
		case "tab":
		case "toggle-expanded":
			return "none";
		case "type":
		case "slider":
			return "approve";
		case "select":
		case "click":
			return control.markedWrite || control.inConfirmDialog || control.inTerminal ? "approve" : "none";
	}
}
