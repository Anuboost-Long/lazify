export type Ref = string;

export type Action =
	| { kind: "click" }
	| { kind: "type"; text: string }
	| { kind: "select"; value: string }
	| { kind: "slider"; value: number }
	| { kind: "scroll"; direction: "up" | "down" };

export type Approval = { ref: Ref; action: Action };

export type ActResult = "ok" | "stale_ref" | "disabled" | "hidden" | "refused" | "needs_approval";

export type Risk = "read" | "write";

export interface RefSource {
	isCurrent(version: number): boolean;
	resolve(ref: Ref): Element | undefined;
}
