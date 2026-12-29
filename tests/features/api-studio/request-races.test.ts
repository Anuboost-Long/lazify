// @vitest-environment jsdom

import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

vi.mock("react-i18next", async (importOriginal) => ({
	...(await importOriginal<typeof import("react-i18next")>()),
	useTranslation: () => ({
		t: (key: string) => key,
		i18n: { resolvedLanguage: "en", language: "en" },
	}),
}));

import { dismissFailure, failureNotice } from "@/shared/ui/toast/failure-toast";

import {
	PROJECT,
	exportPostmanCollection,
	held,
	postRoute,
	readApiCollections,
	readApiEnvironments,
	readApiRequests,
	readApiResponseBody,
	readProjectRoutes,
	readRouteDetails,
	renderPage,
	route,
	runApiRequest,
	saveApiCollections,
	saveApiEnvironments,
	saveApiRequest,
	saveResponseFile,
	scanProjectRoutes,
	scanResult,
	sendApiRequest,
	setApiRequestStorage,
} from "./harness";
import { openCustom, savedCollections } from "./collection-harness";
import { pickOption } from "../../shared/ui/form/pick-option";

const response = (over: Record<string, unknown> = {}) => ({
	status: 201,
	statusText: "Created",
	durationMs: 18,
	headers: [],
	mediaType: "application/json",
	body: '{"late":true}',
	bodyBytes: 13,
	truncated: false,
	...over,
});
const example = (over: Record<string, unknown> = {}) => ({
	...response({ body: "", bodyFile: "abc-example-1.txt", status: 200, statusText: "OK" }),
	id: "example-1",
	name: "Kept answer",
	receivedAt: "2026-08-20T09:00:00.000Z",
	request: null,
	...over,
});
const saved = (over: Record<string, unknown> = {}) => ({
	mode: "json",
	json: "",
	entries: [],
	fields: {},
	scripts: { pre: "", post: "" },
	response: null,
	examples: [],
	savedAt: "2026-08-20T09:00:00.000Z",
	...over,
});

const sendButton = () => screen.getByRole("button", { name: /api_studio\.send$/i }) as HTMLButtonElement;
const send = () => userEvent.click(sendButton());
const tabs = () => within(screen.getByRole("tablist")).getAllByRole("tab");
const type = (label: RegExp | string, value: string) =>
	fireEvent.change(screen.getByLabelText(label), { target: { value } });

async function openBoth() {
	readProjectRoutes.mockResolvedValue(scanResult({ routes: [route(), postRoute()] }));
	renderPage();
	await userEvent.click(await screen.findByText("/users/{id}"));
}

describe("moving on while a request is still running", () => {
	it("shows the answer under its own request, and leaves the other one free", async () => {
		const answer = held<unknown>();

		sendApiRequest.mockReturnValue(answer.promise);
		await openBoth();
		await send();
		await waitFor(() => expect(sendApiRequest).toHaveBeenCalled());

		await userEvent.click(screen.getByText("/users"));
		expect(sendButton().disabled).toBe(false);
		expect(screen.queryByText(/api_studio\.sending/i)).toBeNull();

		await act(async () => answer.resolve({ ok: true, response: response() }));

		expect(screen.queryByText("201 Created")).toBeNull();
		await waitFor(() =>
			expect(saveApiRequest).toHaveBeenCalledWith(
				PROJECT,
				"route_1",
				expect.objectContaining({ response: expect.objectContaining({ status: 201 }) }),
			),
		);

		await userEvent.click(tabs()[0]);
		expect(await screen.findByText("201 Created")).toBeTruthy();
	});

	it("keeps what is typed while the answer is on its way", async () => {
		const answer = held<unknown>();

		sendApiRequest.mockReturnValue(answer.promise);
		await openBoth();
		type(/^id/, "1");
		await send();
		await waitFor(() => expect(sendApiRequest).toHaveBeenCalled());
		type(/^id/, "2");
		await waitFor(() => expect(saveApiRequest.mock.calls.at(-1)?.[2]).toMatchObject({ fields: { "path:id": "2" } }));

		await act(async () => answer.resolve({ ok: true, response: response() }));

		await waitFor(() =>
			expect(saveApiRequest.mock.calls.at(-1)?.[2]).toMatchObject({
				fields: { "path:id": "2" },
				response: { status: 201 },
			}),
		);
		expect(screen.getByRole("button", { name: /api_studio\.saved$/i })).toBeTruthy();
	});

	it("never saves one request's text under the next one", async () => {
		await openBoth();
		type(/^id/, "7");
		await userEvent.click(screen.getByText("/users"));
		await userEvent.click(tabs()[0]);

		await waitFor(() => expect(saveApiRequest).toHaveBeenCalled());
		expect(saveApiRequest.mock.calls.map(([, id]) => id)).toEqual(["route_1"]);
	});

	it("keeps an environment edit made while a script was running", async () => {
		const answer = held<unknown>();

		runApiRequest.mockReturnValue(answer.promise);
		await openBoth();
		await send();
		await waitFor(() => expect(runApiRequest).toHaveBeenCalled());
		pickOption(screen.getByRole("combobox", { name: /switch_environment/i }), "staging");
		await act(async () =>
			answer.resolve({
				outcome: { ok: true, response: response() },
				pre: null,
				post: null,
				changedValues: { token: "fresh" },
			}),
		);

		await waitFor(() => expect(saveApiEnvironments).toHaveBeenCalledTimes(2));

		const set = saveApiEnvironments.mock.calls.at(-1)![1];

		expect(set.activeId).toBe("staging");
		expect(set.environments[0].values).toEqual({ baseUrl: "http://localhost:5000", token: "fresh" });
		expect(set.environments[1].values).toEqual({ baseUrl: "https://staging.example.com" });
	});

	it("reads a route's details again when a rescan finishes during the read", async () => {
		const early = held<unknown[]>();

		readRouteDetails.mockReturnValueOnce(early.promise);
		await openBoth();
		readRouteDetails.mockResolvedValue([{ ...route(), summary: "New summary" }]);
		scanProjectRoutes.mockResolvedValue(scanResult({ scannedAt: "2026-09-01T09:00:00.000Z" }));
		await userEvent.click(screen.getByRole("button", { name: /api_studio\.\w*scan/i }));
		await act(async () => early.resolve([{ ...route(), summary: "Old summary" }]));

		expect(await screen.findByText("New summary")).toBeTruthy();
	});
});

describe("what a request keeps", () => {
	it("can send a route that has its own project's base URL", async () => {
		readProjectRoutes.mockResolvedValue(scanResult({ routes: [route({ workspace: "billing-api" })] }));
		readApiEnvironments.mockResolvedValue({
			activeId: "local",
			variables: [],
			names: {},
			environments: [{ id: "local", name: "Local", values: { billingApiBaseUrl: "http://localhost:7000/" } }],
		});
		renderPage();
		await userEvent.click(await screen.findByText("/users/{id}"));
		type(/^id/, "42");
		expect(sendButton().disabled).toBe(false);
		await send();

		await waitFor(() =>
			expect(sendApiRequest).toHaveBeenCalledWith(expect.objectContaining({ url: "http://localhost:7000/users/42" })),
		);
	});

	it("keeps a route's examples when its body is reset", async () => {
		readApiRequests.mockResolvedValue({
			location: "app",
			requests: { route_2: saved({ json: '{"mine":1}', examples: [example()] }) },
		});
		readProjectRoutes.mockResolvedValue(scanResult({ routes: [postRoute()] }));
		renderPage();
		await userEvent.click(await screen.findByText("/users"));
		await userEvent.click(screen.getByRole("button", { name: /api_studio\.body/i }));
		await userEvent.click(screen.getByRole("button", { name: /api_studio\.reset_body/i }));

		expect(screen.getByText("Kept answer")).toBeTruthy();
		expect(screen.getByLabelText(/api_studio\.body/i).textContent).toContain('"age"');
		await waitFor(() =>
			expect(saveApiRequest.mock.calls.at(-1)?.[2]).toMatchObject({ examples: [{ id: "example-1" }] }),
		);
	});

	it("keeps a collection request's examples when it has no draft of its own", async () => {
		readApiCollections.mockResolvedValue([
			{
				id: "collection-1",
				name: "Kept",
				folders: [],
				requests: [
					{ id: "request-1", name: "Mine", routeId: null, route: route(), draft: null, examples: [example()] },
				],
			},
		]);
		readProjectRoutes.mockResolvedValue(scanResult());
		renderPage();
		await openCustom();
		await userEvent.click(await screen.findByText("Kept"));
		await userEvent.click(await screen.findByText("Mine"));
		type(/^id/, "42");

		await waitFor(() => expect(saveApiCollections).toHaveBeenCalled());
		expect(savedCollections()[0].requests[0].examples).toHaveLength(1);
	});

	it("saves a restored response as an example with a body of its own", async () => {
		const body = held<string>();

		readApiResponseBody.mockReturnValue(body.promise);
		readApiRequests.mockResolvedValue({
			location: "app",
			requests: {
				route_1: saved({
					response: { ...response({ body: "", bodyFile: "abc-response.txt" }), receivedAt: new Date().toISOString() },
				}),
			},
		});
		await openBoth();

		const keep = () => screen.getByRole("button", { name: /api_studio\.save_response/i }) as HTMLButtonElement;

		expect(keep().disabled).toBe(true);
		await act(async () => body.resolve('{"kept":1}'));
		await userEvent.click(keep());

		await waitFor(() => expect(saveApiRequest).toHaveBeenCalled());

		const [held1] = saveApiRequest.mock.calls.at(-1)![2].examples;

		expect(held1.body).toBe('{"kept":1}');
		expect(held1.bodyFile).toBeUndefined();
	});

	it("renames every value of a repeated field", async () => {
		await openBoth();
		await userEvent.click(screen.getByRole("button", { name: /api_studio\.add_field/i }));
		await userEvent.type(screen.getByLabelText(/api_studio\.field_name/i), "{Escape}");
		await userEvent.click(screen.getByRole("button", { name: /row_options param1/i }));
		await userEvent.click(await screen.findByRole("menuitem", { name: /add_another_value/i }));

		const rows = screen.getAllByLabelText("param1");

		fireEvent.change(rows[0], { target: { value: "a" } });
		fireEvent.change(rows[1], { target: { value: "b" } });
		await userEvent.click(screen.getAllByRole("button", { name: "param1" })[0]);

		const name = screen.getByLabelText(/api_studio\.field_name/i);

		await userEvent.clear(name);
		await userEvent.type(name, "tag{Enter}");
		await send();

		await waitFor(() =>
			expect(sendApiRequest).toHaveBeenCalledWith(
				expect.objectContaining({ url: expect.stringMatching(/\?tag=a&tag=b$/) }),
			),
		);
	});

	it("does not double the closing braces when a variable is picked inside a link", async () => {
		await openBoth();
		const field = screen.getByLabelText(/^id/) as HTMLInputElement;

		fireEvent.change(field, { target: { value: "{{bas}}" } });
		field.setSelectionRange(5, 5);
		fireEvent.keyUp(field, { key: "s" });
		await waitFor(() => expect(screen.getAllByText("baseUrl").length).toBeGreaterThan(1));
		await userEvent.click(screen.getAllByText("baseUrl").at(-1)!);

		expect(field.value).toBe("{{baseUrl}}");
	});

	it("does not say another response's file was saved", async () => {
		const file = (name: string) =>
			saved({
				response: {
					...response({ body: "", mediaType: "application/pdf", file: { path: `/tmp/${name}`, name } }),
					receivedAt: new Date().toISOString(),
				},
			});

		readApiRequests.mockResolvedValue({
			location: "app",
			requests: { route_1: file("one.pdf"), route_2: file("two.pdf") },
		});
		await openBoth();
		await userEvent.click(await screen.findByRole("button", { name: /api_studio\.save_file/i }));
		await waitFor(() => expect(saveResponseFile).toHaveBeenCalled());
		expect(await screen.findByText(/file_saved_to/i)).toBeTruthy();

		await userEvent.click(screen.getByText("/users"));
		expect(await screen.findByText("two.pdf")).toBeTruthy();
		expect(screen.queryByText(/file_saved_to/i)).toBeNull();
	});
});

describe("saves that overlap or fail", () => {
	const openEnvironment = async () => {
		await waitFor(() => expect(screen.getByRole("combobox").textContent).not.toBe(""));
		fireEvent.click(screen.getByRole("combobox"));
		await screen.findByRole("option", { name: "Staging" });
		fireEvent.keyDown(screen.getByRole("combobox"), { key: "Escape" });
		await userEvent.click(screen.getByRole("button", { name: /api_studio\.environment$/i }));
	};

	it("keeps typing when an earlier environment save answers late", async () => {
		const first = held<unknown>();

		saveApiEnvironments.mockReturnValueOnce(first.promise);
		await openBoth();
		await openEnvironment();
		type("baseUrl", "http://a");
		await waitFor(() => expect(saveApiEnvironments).toHaveBeenCalled());
		type("baseUrl", "http://ab");
		await act(async () => first.resolve(saveApiEnvironments.mock.calls[0][1]));

		expect(screen.getByLabelText("baseUrl")).toHaveProperty("value", "http://ab");
		await waitFor(() =>
			expect(saveApiEnvironments.mock.calls.at(-1)![1].environments[0].values.baseUrl).toBe("http://ab"),
		);
	});

	it("writes environment saves one after another", async () => {
		const first = held<unknown>();

		saveApiEnvironments.mockReturnValueOnce(first.promise);
		await openBoth();
		await openEnvironment();
		type("baseUrl", "http://a");
		type("baseUrl", "http://ab");
		await act(async () => undefined);
		expect(saveApiEnvironments).toHaveBeenCalledTimes(1);

		await act(async () => first.resolve(saveApiEnvironments.mock.calls[0][1]));
		expect(saveApiEnvironments).toHaveBeenCalledTimes(2);
	});

	it("says so when an environment cannot be saved", async () => {
		dismissFailure();
		saveApiEnvironments.mockRejectedValue({ code: "DENIED", message: "Read-only" });
		await openBoth();
		await openEnvironment();
		type("baseUrl", "http://a");

		await waitFor(() => expect(failureNotice()?.titleKey).toBe("global_term.not_saved"));
		dismissFailure();
	});

	it("does not lose stored environments to a change made before they were read", async () => {
		const stored = held<unknown>();

		readApiEnvironments.mockReturnValue(stored.promise);
		readProjectRoutes.mockResolvedValue(scanResult());
		renderPage();
		await screen.findByText("/users/{id}");
		await userEvent.click(screen.getByRole("button", { name: /api_studio\.environment$/i }));
		type("baseUrl", "http://typed");
		await act(async () =>
			stored.resolve({
				activeId: "local",
				variables: [],
				names: {},
				environments: [
					{ id: "local", name: "Local", values: { token: "secret" } },
					{ id: "staging", name: "Staging", values: {} },
				],
			}),
		);

		await waitFor(() => expect(saveApiEnvironments).toHaveBeenCalled());
		for (const [, set] of saveApiEnvironments.mock.calls) expect(set.environments).toHaveLength(2);
		expect(saveApiEnvironments.mock.calls.at(-1)![1].environments[0].values).toEqual({
			token: "secret",
			baseUrl: "http://typed",
		});
	});

	it("does not lose stored collections to one made before they were read", async () => {
		const stored = held<unknown>();

		readApiCollections.mockReturnValue(stored.promise);
		readProjectRoutes.mockResolvedValue(scanResult());
		renderPage();
		await openCustom();
		await userEvent.click(screen.getByRole("button", { name: /api_studio\.new_collection$/i }));
		await act(async () => stored.resolve([{ id: "collection-1", name: "Kept", folders: [], requests: [] }]));

		await waitFor(() => expect(saveApiCollections).toHaveBeenCalled());
		for (const [, collections] of saveApiCollections.mock.calls) expect(collections[0].name).toBe("Kept");
		expect(savedCollections()).toHaveLength(2);
	});

	it("writes request saves one after another", async () => {
		const first = held<unknown>();

		saveApiRequest.mockReturnValueOnce(first.promise);
		await openBoth();
		type(/^id/, "7");
		await userEvent.click(screen.getByRole("button", { name: /api_studio\.save$/i }));
		type(/^id/, "8");
		await userEvent.click(screen.getByRole("button", { name: /api_studio\.save$/i }));
		expect(saveApiRequest).toHaveBeenCalledTimes(1);

		await act(async () => first.resolve(undefined));
		expect(saveApiRequest).toHaveBeenCalledTimes(2);
	});

	it("puts the storage choice back when the requests could not be moved", async () => {
		dismissFailure();
		readApiRequests.mockResolvedValue({ location: null, requests: {} });
		setApiRequestStorage.mockRejectedValue({ code: "DENIED", message: "Read-only" });
		await openBoth();
		type(/^id/, "7");
		await userEvent.click(await screen.findByRole("button", { name: /api_studio\.storage_project/i }));

		expect(await screen.findByText(/api_studio\.storage_unset/i)).toBeTruthy();
		expect(failureNotice()?.titleKey).toBe("global_term.not_saved");
		dismissFailure();
	});

	it("says so when a collection cannot be exported", async () => {
		dismissFailure();
		exportPostmanCollection.mockRejectedValue({ code: "DENIED", message: "Read-only" });
		await openBoth();
		await userEvent.click(screen.getByRole("button", { name: /api_studio\.export_collection$/i }));

		await waitFor(() => expect(failureNotice()).not.toBeNull());
		dismissFailure();
	});
});
