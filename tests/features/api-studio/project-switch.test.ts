// @vitest-environment jsdom

import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

vi.mock("react-i18next", async (importOriginal) => ({
	...(await importOriginal<typeof import("react-i18next")>()),
	useTranslation: () => ({
		t: (key: string) => key,
		i18n: { resolvedLanguage: "en", language: "en" },
	}),
}));

import {
	OTHER_PROJECT,
	PROJECT,
	allowApiHost,
	held,
	readApiCollections,
	readApiEnvironments,
	readApiRequests,
	readApiResponseBody,
	readProjectRoutes,
	readRouteDetails,
	renderProjects,
	responseBody,
	route,
	runApiRequest,
	saveApiCollections,
	saveApiEnvironments,
	saveApiRequest,
	scanProjectRoutes,
	scanResult,
	sendApiRequest,
} from "./harness";
import { openCustom, pickMenuItem, rowMenu } from "./collection-harness";

const EXAMPLE = {
	id: "example-1",
	name: "Kept answer",
	status: 200,
	statusText: "OK",
	durationMs: 12,
	headers: [],
	mediaType: "application/json",
	body: "",
	bodyFile: "abc-example-1.txt",
	bodyBytes: 13,
	truncated: false,
	receivedAt: "2026-08-20T09:00:00.000Z",
	request: null,
};
const ANSWER = {
	ok: true as const,
	response: {
		status: 201,
		statusText: "Created",
		durationMs: 18,
		headers: [],
		mediaType: "application/json",
		body: '{"late":true}',
		bodyBytes: 13,
		truncated: false,
	},
};

const otherRoute = () => route({ id: "route_other", path: "/orders", parameters: [], summary: "Orders" });
const collectionOf = (id: string, name: string) => ({
	id,
	name,
	folders: [],
	requests: [
		{ id: `${id}-request`, name: `${name} request`, routeId: "route_9", route: route(), draft: null, examples: [] },
	],
});
const environmentsOf = (name: string, baseUrl = "http://localhost:5000") => ({
	activeId: "local",
	variables: [],
	names: {},
	environments: [{ id: "local", name, values: { baseUrl, owner: name } }],
});
const byProject =
	<T>(mine: T, other: T) =>
	(projectPath: string) =>
		Promise.resolve(projectPath === PROJECT ? mine : other);

function twoProjects() {
	readProjectRoutes.mockImplementation(
		byProject(scanResult(), scanResult({ projectPath: OTHER_PROJECT, routes: [otherRoute()] })),
	);
	readApiCollections.mockImplementation(byProject([collectionOf("mine", "Mine")], [collectionOf("theirs", "Theirs")]));
	readApiEnvironments.mockImplementation(byProject(environmentsOf("Demo env"), environmentsOf("Other env")));

	return renderProjects();
}

const send = () => userEvent.click(screen.getByRole("button", { name: /api_studio\.send$/i }));

function expectOnlyMineSaved() {
	expect(saveApiCollections).toHaveBeenCalled();
	for (const [projectPath, collections] of saveApiCollections.mock.calls) {
		expect([projectPath, collections[0].name]).toEqual([PROJECT, "Mine"]);
	}
}

describe("an answer that arrives after the project was switched", () => {
	it("never writes one project's collections over another's", async () => {
		const answer = held<unknown>();

		sendApiRequest.mockReturnValue(answer.promise);
		const { switchTo } = twoProjects();

		await openCustom();
		await userEvent.click(await screen.findByText("Mine"));
		await userEvent.click(await screen.findByText("Mine request"));
		await send();
		await waitFor(() => expect(sendApiRequest).toHaveBeenCalled());

		switchTo(OTHER_PROJECT);
		await screen.findByText("Theirs");
		saveApiCollections.mockClear();
		await act(async () => answer.resolve(ANSWER));

		expectOnlyMineSaved();
		expect(screen.getByText("Theirs")).toBeTruthy();
		expect(screen.queryByText("201 Created")).toBeNull();
	});

	it("keeps what was changed since, when the page was left and opened again", async () => {
		const answer = held<unknown>();

		sendApiRequest.mockReturnValue(answer.promise);
		twoProjects();
		await openCustom();
		await userEvent.click(await screen.findByText("Mine"));
		await userEvent.click(await screen.findByText("Mine request"));
		await send();
		await waitFor(() => expect(sendApiRequest).toHaveBeenCalled());

		cleanup();
		renderProjects();
		await openCustom();
		await userEvent.click(await screen.findByRole("button", { name: /api_studio\.new_collection$/i }));
		await act(async () => answer.resolve(ANSWER));

		await waitFor(() => expect(saveApiCollections.mock.calls.at(-1)![1]).toHaveLength(2));
		expect(saveApiCollections.mock.calls.at(-1)![1][0].requests[0].draft).not.toBeNull();
	});

	it("adds picked routes to the collection they were picked for", async () => {
		const details = held<never[]>();
		const { switchTo } = twoProjects();

		await openCustom();
		await rowMenu("Mine");
		await pickMenuItem(/api_studio\.pick_requests/i);
		readRouteDetails.mockReturnValue(details.promise);
		await userEvent.click(screen.getByRole("checkbox", { name: /\/users\/\{id\}/ }));
		await userEvent.click(screen.getByRole("button", { name: /api_studio\.add_requests/i }));

		switchTo(OTHER_PROJECT);
		await screen.findByText("Theirs");
		saveApiCollections.mockClear();
		await act(async () => details.resolve([]));

		expectOnlyMineSaved();
		expect(saveApiCollections.mock.calls[0][1][0].requests).toHaveLength(2);
		expect(screen.getByText("Theirs")).toBeTruthy();
	});

	it("keeps the examples a route held when its late response is saved", async () => {
		const answer = held<unknown>();
		const kept = {
			mode: "json",
			json: "",
			entries: [],
			fields: { "path:id": "42" },
			scripts: { pre: "", post: "" },
			response: null,
			examples: [EXAMPLE],
			savedAt: "2026-08-20T09:00:00.000Z",
		};

		sendApiRequest.mockReturnValue(answer.promise);
		readApiRequests.mockImplementation(
			byProject<unknown>({ location: "app", requests: { route_1: kept } }, { location: "app", requests: {} }),
		);
		const { switchTo } = twoProjects();

		await userEvent.click(await screen.findByText("/users/{id}"));
		await send();
		await waitFor(() => expect(sendApiRequest).toHaveBeenCalled());

		switchTo(OTHER_PROJECT);
		await screen.findByText("/orders");
		await act(async () => answer.resolve(ANSWER));

		await waitFor(() => expect(saveApiRequest).toHaveBeenCalled());
		expect(saveApiRequest.mock.calls.at(-1)).toEqual([
			PROJECT,
			"route_1",
			expect.objectContaining({
				examples: [expect.objectContaining({ id: "example-1" })],
				response: expect.objectContaining({ status: 201 }),
			}),
		]);
	});

	it("puts values a script set into the project the script ran in", async () => {
		const answer = held<unknown>();

		runApiRequest.mockReturnValue(answer.promise);
		const { switchTo } = twoProjects();

		await userEvent.click(await screen.findByText("/users/{id}"));
		await send();
		await waitFor(() => expect(runApiRequest).toHaveBeenCalled());

		switchTo(OTHER_PROJECT);
		await waitFor(() => expect(screen.getByRole("combobox").textContent).toBe("Other env"));
		await act(async () =>
			answer.resolve({ outcome: ANSWER, pre: null, post: null, changedValues: { token: "fresh" } }),
		);

		await waitFor(() => expect(saveApiEnvironments).toHaveBeenCalled());

		const [projectPath, set] = saveApiEnvironments.mock.calls.at(-1)!;

		expect(projectPath).toBe(PROJECT);
		expect(set.environments[0].values).toEqual({
			baseUrl: "http://localhost:5000",
			owner: "Demo env",
			token: "fresh",
		});
		fireEvent.click(screen.getByRole("combobox"));
		expect(screen.getByRole("option", { name: "Other env" })).toBeTruthy();
		expect(screen.queryByRole("option", { name: "Demo env" })).toBeNull();
	});

	it("does not trust a host in a project it was not allowed in", async () => {
		const allowed = held<string[]>();
		const { switchTo } = twoProjects();

		allowApiHost.mockReturnValue(allowed.promise);
		readApiEnvironments.mockImplementation(
			byProject(
				environmentsOf("Demo env", "https://api.example.com"),
				environmentsOf("Other env", "https://api.example.com"),
			),
		);
		switchTo(OTHER_PROJECT);
		await screen.findByText("/orders");
		switchTo(PROJECT);

		await userEvent.click(await screen.findByText("/users/{id}"));
		await send();
		await userEvent.click(await screen.findByRole("button", { name: /always_allow_host/i }));
		await waitFor(() => expect(sendApiRequest).toHaveBeenCalledTimes(1));

		switchTo(OTHER_PROJECT);
		await screen.findByText("/orders");
		await act(async () => allowed.resolve(["api.example.com"]));

		await userEvent.click(screen.getByText("/orders"));
		await send();

		expect(await screen.findByText(/send_remote_title/i)).toBeTruthy();
		expect(sendApiRequest).toHaveBeenCalledTimes(1);
	});

	it("shows only its own scan as running", async () => {
		const mine = held<unknown>();
		const theirs = held<unknown>();
		const { switchTo } = twoProjects();
		const scan = () => screen.getByRole("button", { name: /api_studio\.\w*scan/i }) as HTMLButtonElement;

		scanProjectRoutes.mockImplementation((projectPath: string) =>
			projectPath === PROJECT ? mine.promise : theirs.promise,
		);
		await screen.findByText("/users/{id}");
		await userEvent.click(scan());
		expect(scan().disabled).toBe(true);

		switchTo(OTHER_PROJECT);
		await screen.findByText("/orders");
		expect(scan().disabled).toBe(false);

		await userEvent.click(scan());
		await act(async () => mine.resolve(scanResult()));
		expect(scan().disabled).toBe(true);
		expect(screen.getByText("/orders")).toBeTruthy();
	});

	it("writes a pending edit to the project it was typed in", async () => {
		const { switchTo } = twoProjects();

		await userEvent.click(await screen.findByText("/users/{id}"));
		fireEvent.change(screen.getByLabelText(/^id/), { target: { value: "7" } });
		switchTo(OTHER_PROJECT);
		await screen.findByText("/orders");

		await waitFor(() => expect(saveApiRequest).toHaveBeenCalled());
		expect(saveApiRequest.mock.calls.map(([projectPath, id]) => [projectPath, id])).toEqual([[PROJECT, "route_1"]]);
	});

	it("reads a response again when the project is opened again", async () => {
		const response = (receivedAt: string) => ({ ...EXAMPLE, id: undefined, bodyFile: "abc-response.txt", receivedAt });
		const kept = {
			mode: "json",
			json: "",
			entries: [],
			fields: {},
			scripts: { pre: "", post: "" },
			response: response(new Date().toISOString()),
			examples: [],
			savedAt: "2026-08-20T09:00:00.000Z",
		};

		readApiRequests.mockImplementation(
			byProject<unknown>({ location: "app", requests: { route_1: kept } }, { location: "app", requests: {} }),
		);
		readApiResponseBody.mockResolvedValue('{"answer":"first"}');
		const { switchTo } = twoProjects();

		await userEvent.click(await screen.findByText("/users/{id}"));
		await waitFor(() => expect(responseBody()).toContain("first"));

		readApiResponseBody.mockResolvedValue('{"answer":"second"}');
		switchTo(OTHER_PROJECT);
		await screen.findByText("/orders");
		switchTo(PROJECT);
		await userEvent.click(await screen.findByText("/users/{id}"));

		await waitFor(() => expect(responseBody()).toContain("second"));
	});
});
