import { MAX_WAIT_MS } from "../app-control/controller";
import { isCurrentLeader } from "./swarm-leaders";
import { Refusal, type SwarmHost, type SwarmTool } from "./swarm-tools";

const refProperty = {
	ref: { type: "string", description: "A ref such as e3 from the latest app_snapshot or action result." },
};

const required = (args: Record<string, unknown>, key: string) => {
	const value = args[key];
	if (typeof value !== "string" || !value.trim()) throw new Refusal(`"${key}" is required and must be non-empty text.`);
	return value;
};

function controlOf(host: SwarmHost) {
	if (!host.leader || !isCurrentLeader(host.leader))
		throw new Refusal("Only a live lead launched by Lazify can use the app.");
	const control = host.appControl?.();
	if (!control) throw new Refusal("Lazify's screen isn't available right now.");
	return control;
}

const act = (
	name: string,
	description: string,
	properties: Record<string, unknown>,
	toAction: (
		args: Record<string, unknown>,
	) => Parameters<NonNullable<ReturnType<NonNullable<SwarmHost["appControl"]>>>["act"]>[1],
): SwarmTool => ({
	name,
	description,
	inputSchema: {
		type: "object",
		properties: { ...refProperty, ...properties },
		required: ["ref", ...Object.keys(properties)],
	},
	run: async (args, host) => ({ result: await controlOf(host).act(required(args, "ref"), toAction(args)) }),
});

export const appTools: SwarmTool[] = [
	{
		name: "app_screens",
		description: "List Lazify's screens: key, path pattern, params and tabs. Use a key with app_navigate.",
		inputSchema: { type: "object", properties: {} },
		run: async (_args, host) => ({ result: controlOf(host).screens() }),
	},
	{
		name: "app_navigate",
		description:
			"Open a screen by key or path, then return what is on it. Screens with :params need them. Switch a tab with app_click on its control.",
		inputSchema: {
			type: "object",
			properties: {
				route: { type: "string", description: "A screen key or path from app_screens." },
				params: { type: "object", additionalProperties: { type: "string" } },
			},
			required: ["route"],
		},
		run: async (args, host) => {
			const params =
				args.params && typeof args.params === "object" ? (args.params as Record<string, string>) : undefined;
			const outcome = await controlOf(host).navigate({ route: required(args, "route"), params });
			if (!outcome.ok)
				throw new Refusal(`${outcome.message}${outcome.valid.length ? ` Valid: ${outcome.valid.join(", ")}.` : ""}`);
			return { result: outcome };
		},
	},
	{
		name: "app_snapshot",
		description:
			"Read the current screen as text: headings, dialogs and controls with their role, name, value, state and ref. Terminal and editor contents are never included; use swarm_read for a worker's output. With a dialog open, only the dialog is listed.",
		inputSchema: { type: "object", properties: {} },
		run: async (_args, host) => ({ result: controlOf(host).look() }),
	},
	act(
		"app_click",
		"Click a control. Anything that changes data or sends text to a terminal asks the user first.",
		{},
		() => ({
			kind: "click",
		}),
	),
	act(
		"app_type",
		"Replace the text of an input. The user is asked first. Password-like fields are refused.",
		{
			text: { type: "string", maxLength: 2000 },
		},
		(args) => ({ kind: "type", text: typeof args.text === "string" ? args.text : "" }),
	),
	act(
		"app_select",
		"Choose an option of a native select by its value or label.",
		{ value: { type: "string" } },
		(args) => ({
			kind: "select",
			value: required(args, "value"),
		}),
	),
	act(
		"app_scroll",
		"Scroll a control or region by a page.",
		{ direction: { type: "string", enum: ["up", "down"] } },
		(args) => {
			if (args.direction !== "up" && args.direction !== "down")
				throw new Refusal('"direction" must be "up" or "down".');
			return { kind: "scroll", direction: args.direction };
		},
	),
	{
		name: "app_wait",
		description: `Wait up to ${MAX_WAIT_MS} ms, then read the screen again. Use it after something that loads.`,
		inputSchema: {
			type: "object",
			properties: { ms: { type: "number", minimum: 0, maximum: MAX_WAIT_MS } },
			required: ["ms"],
		},
		run: async (args, host) => ({ result: await controlOf(host).wait(typeof args.ms === "number" ? args.ms : 0) }),
	},
];
