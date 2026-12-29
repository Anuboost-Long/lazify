export type Record_ = Record<string, unknown>;

export const jsonl = (records: Record_[]) => records.map((record) => `${JSON.stringify(record)}\n`).join("");

export const lines = (records: Record_[]) => records.map((record, index) => ({ offset: index, record }));

let last: string | null = null;

export function startChain() {
	last = null;
}

const linked = (uuid: string, parent: string | null | undefined, record: Record_) => {
	const parentUuid = parent === undefined ? last : parent;
	last = uuid;
	return { uuid, parentUuid, isSidechain: false, timestamp: "2026-12-25T10:00:00.000Z", ...record };
};

export const user = (uuid: string, content: unknown, extra: Record_ = {}, parent?: string | null) =>
	linked(uuid, parent, { type: "user", message: { role: "user", content }, ...extra });

export const assistant = (uuid: string, messageId: string, block: Record_, stop = "tool_use", parent?: string | null) =>
	linked(uuid, parent, {
		type: "assistant",
		message: { id: messageId, role: "assistant", content: [block], stop_reason: stop },
	});

export const system = (uuid: string, subtype: string, extra: Record_ = {}, parent?: string | null) =>
	linked(uuid, parent, { type: "system", subtype, ...extra });

export const queued = (uuid: string, prompt: string, origin = "human") =>
	linked(uuid, undefined, {
		type: "attachment",
		attachment: { type: "queued_command", commandMode: "prompt", origin: { kind: origin }, prompt },
	});

export const text = (value: string) => ({ type: "text", text: value });
export const use = (id: string, name: string, input: Record_) => ({ type: "tool_use", id, name, input });

export const result = (
	uuid: string,
	id: string,
	content: string,
	extra: Record_ = {},
	parent?: string,
	failed = false,
) => user(uuid, [{ type: "tool_result", tool_use_id: id, content, is_error: failed }], extra, parent);

export const event = (type: string, payload: Record_ = {}) => ({ type: "event_msg", payload: { type, ...payload } });
export const response = (type: string, payload: Record_ = {}) => ({
	type: "response_item",
	payload: { type, ...payload },
});
export const completed = (turn: string, item: Record_) => event("item_completed", { turn_id: turn, item });

export const said = (role: "user" | "assistant", value: string) =>
	response("message", { role, content: [{ type: role === "user" ? "input_text" : "output_text", text: value }] });
