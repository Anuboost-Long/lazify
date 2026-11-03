import { describe, expect, it } from "vitest";

import { createLensModel } from "@/features/code-atlas/lib/lens-model";

import { FILES, graphOf } from "./lens-fixture";

describe("lens availability", () => {
	const model = createLensModel(graphOf());

	it("opens a frontend project in Screens and counts what each lens holds", () => {
		expect(model.defaultLens()).toBe("screens");
		const byId = Object.fromEntries(model.lenses(null).map((lens) => [lens.id, lens]));
		expect(byId.screens.count).toBe(2);
		expect(byId.apis.count).toBe(3);
		expect(byId.journeys.count).toBe(1);
		expect(byId.files.gap).toBeUndefined();
	});

	it("says why a lens is empty instead of hiding it", () => {
		const bare = createLensModel(
			graphOf("frontend", { "admin/app/about/page.tsx": "export default function A() { return <i />; }" }),
		);
		const byId = Object.fromEntries(bare.lenses(null).map((lens) => [lens.id, lens.gap]));
		expect(byId).toMatchObject({ screens: undefined, apis: "noApis", journeys: "noJourneys" });
		const none = createLensModel({ ...graphOf(), records: undefined });
		expect(none.hasRecords).toBe(false);
		expect(none.defaultLens()).toBe("files");
		expect(none.lenses(null)[0].gap).toBe("noRecords");
	});

	it("opens a backend project with no screens in APIs", () => {
		const backend = createLensModel(
			graphOf("backend", { "admin/app/api/ping/route.ts": FILES["admin/app/api/ping/route.ts"] }),
		);
		expect(backend.defaultLens()).toBe("apis");
	});
});

describe("screen catalog", () => {
	it("groups by first route segment, the root first", () => {
		const groups = createLensModel(graphOf()).screens(null);
		expect(groups.map((group) => group.segment)).toEqual(["/", "/orders"]);
		expect(groups[0].screens[0]).toMatchObject({ name: "/", calls: 2, at: { path: "admin/app/page.tsx", line: 3 } });
		expect(groups[1].screens[0]).toMatchObject({ name: "/orders/[id]", calls: 0 });
	});
});

describe("screen foundation", () => {
	const model = createLensModel(graphOf());
	const foundation = model.foundation("screen:project:admin:/");

	it("lists the components, the actions and the calls, each with a source location", () => {
		expect(foundation?.components.map((component) => component.name)).toEqual(["Form"]);
		expect(foundation?.components[0].renderedAt).toEqual({ path: "admin/app/page.tsx", line: 5 });
		expect(foundation?.actions).toEqual([
			{
				id: "handler:admin/components/Form.tsx#Form.submit",
				name: "submit",
				owner: "Form",
				at: { path: "admin/components/Form.tsx", line: 4 },
				target: { path: "admin/components/Form.tsx", line: 3 },
				calls: 1,
			},
		]);
		expect(foundation?.calls.map((call) => call.name).sort()).toEqual(["GET MotorTariff", "POST Quote/Save"]);
	});

	it("shows the chain that leads from the screen to a call", () => {
		const save = foundation?.calls.find((call) => call.name === "POST Quote/Save");
		expect(save?.via).toEqual(["Form", "submit", "saveQuote"]);
	});

	it("names every file involved, and nothing for a node that is not a screen", () => {
		expect(foundation?.files).toEqual(["admin/api/action.ts", "admin/app/page.tsx", "admin/components/Form.tsx"]);
		expect(model.foundation("comp:admin/components/Form.tsx#Form")).toBeNull();
	});
});

describe("traces and where they stop", () => {
	const traces = createLensModel(graphOf()).traces("screen:project:admin:/");

	it("walks from the screen to the call and stops where no route in the workspace fits", () => {
		const save = traces.find((trace) => trace.call.name === "POST Quote/Save");
		expect(save?.steps.map((step) => `${step.via ?? "start"}:${step.node.name}`)).toEqual([
			"start:/",
			"renders:Form",
			"triggers:submit",
			"calls:saveQuote",
			"requests:POST Quote/Save",
		]);
		expect(save?.end).toEqual({ kind: "noRoute" });
	});
});

describe("API catalog", () => {
	const model = createLensModel(graphOf());
	const catalog = model.apis(null);

	it("lists endpoints apart from the calls the app makes, calls grouped by host", () => {
		const endpoints = catalog.endpointGroups.flatMap((group) => group.endpoints);
		expect(endpoints.map((endpoint) => endpoint.name)).toEqual(["GET /api/ping"]);
		expect(catalog.endpointGroups.map((group) => group.key)).toEqual(["/ping"]);
		expect(catalog.hosts.map((host) => host.key)).toEqual(["env:NEXT_PUBLIC_BASE_URL"]);
		expect(catalog.hosts[0].calls.map((call) => `${call.request.method} ${call.request.path} ${call.callers}`)).toEqual(
			["GET MotorTariff 1", "POST Quote/Save 1"],
		);
	});

	it("gives a call its callers and its owner, and an endpoint no callers", () => {
		const call = catalog.hosts[0].calls[0];
		const detail = model.api(call.id);
		expect(detail).toMatchObject({ kind: "call", owner: { name: "getTariff" }, callers: [{ name: "/" }] });
		expect(model.api(catalog.endpointGroups[0].endpoints[0].id)).toMatchObject({ kind: "endpoint" });
	});
});

describe("screen catalog of a flat app", () => {
	it("keeps top-level screens with nothing under them in one group, not a group each", () => {
		const flat = createLensModel(
			graphOf("frontend", {
				"admin/app/page.tsx": "export default function Home() { return <i />; }",
				"admin/app/about/page.tsx": "export default function About() { return <i />; }",
				"admin/app/faq/page.tsx": "export default function Faq() { return <i />; }",
				"admin/app/orders/page.tsx": "export default function Orders() { return <i />; }",
				"admin/app/orders/[id]/page.tsx": "export default function Order() { return <i />; }",
			}),
		);
		const groups = flat.screens(null);
		expect(groups.map((group) => `${group.segment}:${group.screens.map((screen) => screen.name).join(",")}`)).toEqual([
			"/:/,/about,/faq",
			"/orders:/orders,/orders/[id]",
		]);
	});
});

describe("a screen's flow", () => {
	const model = createLensModel(graphOf());
	const flow = model.uiFlow("screen:project:admin:/");

	it("is one tree from the screen to each call, each node once", () => {
		expect(flow?.rootId).toBe("screen:project:admin:/");
		const names = flow?.steps.map((step) => step.node.name) ?? [];
		expect(names).toEqual(expect.arrayContaining(["Form", "saveQuote", "POST Quote/Save"]));
		expect(new Set(names).size).toBe(names.length);
		const parents = new Map(flow?.steps.map((step) => [step.node.id, step.parentId]));
		for (const step of flow?.steps ?? [])
			expect(parents.has(step.parentId) || step.parentId === flow?.rootId).toBe(true);
	});

	it("is nothing for what is not a screen", () => {
		expect(model.uiFlow("nope")).toBeNull();
	});
});
