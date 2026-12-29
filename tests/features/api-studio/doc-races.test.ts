// @vitest-environment jsdom

import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

vi.mock("react-i18next", async (importOriginal) => ({
	...(await importOriginal<typeof import("react-i18next")>()),
	useTranslation: () => ({
		t: (key: string) => key,
		i18n: { resolvedLanguage: "en", language: "en" },
	}),
}));

import { DOC_PRESETS } from "@/shared/lib/api-studio/docs/presets";
import { registerTerminalPaste } from "@/shared/lib/terminal-paste";

import {
	chooseUploadFile,
	collectionDocQuestions,
	docState,
	draftChanged,
	held,
	importCollectionDocDraft,
	openAgentTerminal,
	postRoute,
	ptyData,
	ptyWrite,
	readApiCollections,
	readCollectionDoc,
	readProjectRoutes,
	renderPage,
	route,
	saveCollectionDoc,
	scanResult,
	stopScript,
	writeCollectionDocBrief,
} from "./harness";
import { openCustom, pickMenuItem, rowMenu } from "./collection-harness";

async function openDocument() {
	readApiCollections.mockResolvedValue([
		{
			id: "collection-1",
			name: "Kept",
			folders: [],
			requests: [
				{ id: "request-1", name: "Fetch a user", routeId: "route_1", route: route(), draft: null, examples: [] },
			],
		},
	]);
	readProjectRoutes.mockResolvedValue(scanResult());
	renderPage();
	await openCustom();
	await rowMenu("Kept");
	await pickMenuItem(/api_studio\.doc_builder/i);
	await screen.findByText("Overview");
}

const title = () => screen.getByLabelText(/api_studio\.doc_title/i) as HTMLInputElement;
const setTitle = (value: string) => fireEvent.change(title(), { target: { value } });
const written = () => saveCollectionDoc.mock.calls.at(-1)?.[1];
const overview = () =>
	screen.getAllByRole("textbox").find((field) => field.getAttribute("contenteditable") === "true")!;

async function askAgent() {
	await userEvent.click((await screen.findAllByRole("button", { name: /doc_ask_agent$/i }))[0]);
	await userEvent.click(await screen.findByRole("button", { name: /Claude/ }));
	await waitFor(() => expect(openAgentTerminal).toHaveBeenCalled());
}

describe("saving a document while it is being written", () => {
	it("keeps what is typed while a save is on its way", async () => {
		const saving = held<unknown>();

		saveCollectionDoc.mockReturnValueOnce(saving.promise);
		await openDocument();
		setTitle("One");
		await waitFor(() => expect(saveCollectionDoc).toHaveBeenCalled(), { timeout: 2000 });
		setTitle("One two");
		await act(async () => saving.resolve({ doc: written(), gaps: [] }));

		expect(title().value).toBe("One two");
		await waitFor(() => expect(written().title).toBe("One two"), { timeout: 2000 });
	});

	it("keeps both an agent's answer and an edit not yet saved", async () => {
		await openDocument();
		await askAgent();

		const answered = docState();

		answered.doc.sections.overview = "Written by the agent.";
		readCollectionDoc.mockResolvedValue(answered);
		importCollectionDocDraft.mockResolvedValueOnce({
			doc: answered.doc,
			filled: 1,
			filledKeys: ["||overview"],
			ignored: [],
		});
		setTitle("Mine");
		await act(async () => draftChanged("collection-1"));

		expect(await screen.findByText("Written by the agent.")).toBeTruthy();
		expect(title().value).toBe("Mine");
		await waitFor(() => expect(written()?.title).toBe("Mine"), { timeout: 2000 });
		expect(written().sections.overview).toBe("Written by the agent.");
	});

	it("does not empty an answer that lands in a field someone only clicked into", async () => {
		await openDocument();
		await askAgent();
		fireEvent.focus(overview());

		const answered = docState();

		answered.doc.sections.overview = "Written by the agent.";
		readCollectionDoc.mockResolvedValue(answered);
		importCollectionDocDraft.mockResolvedValueOnce({
			doc: answered.doc,
			filled: 1,
			filledKeys: ["||overview"],
			ignored: [],
		});
		await act(async () => draftChanged("collection-1"));
		await screen.findByText(/doc_answer_landed/i);
		fireEvent.blur(overview());

		expect(overview().textContent).toBe("Written by the agent.");
		await act(() => new Promise((resolve) => setTimeout(resolve, 900)));
		expect(saveCollectionDoc).not.toHaveBeenCalled();
	});

	it("writes the brief for the style just chosen", async () => {
		await openDocument();
		await userEvent.click(screen.getByRole("button", { name: /api_studio\.doc_agent/i }));

		const saving = held<unknown>();

		saveCollectionDoc.mockReturnValueOnce(saving.promise);
		await userEvent.click(screen.getByRole("button", { name: DOC_PRESETS[1].name }));
		await userEvent.click(screen.getByRole("button", { name: /doc_write_brief/i }));

		await waitFor(() => expect(saveCollectionDoc).toHaveBeenCalled());
		expect(writeCollectionDocBrief).not.toHaveBeenCalled();
		await act(async () => saving.resolve({ doc: written(), gaps: [] }));
		await waitFor(() => expect(writeCollectionDocBrief).toHaveBeenCalled());
	});
});

describe("the agent inside the document builder", () => {
	it("is stopped when the builder is closed with Escape", async () => {
		await openDocument();
		await askAgent();
		await screen.findByText(/doc_agent_starting/i);
		fireEvent.keyDown(globalThis as never, { key: "Escape" });

		await waitFor(() => expect(stopScript).toHaveBeenCalledWith("run-1"));
	});

	it("is stopped when it starts after the builder was closed", async () => {
		const started = held<{ runId: string }>();

		openAgentTerminal.mockReturnValue(started.promise);
		await openDocument();
		await askAgent();
		fireEvent.keyDown(globalThis as never, { key: "Escape" });
		await waitFor(() => expect(screen.queryByText("Overview")).toBeNull());
		await act(async () => started.resolve({ runId: "run-late" }));

		expect(stopScript).toHaveBeenCalledWith("run-late");
	});

	it("does not claim a question was sent when no agent was chosen", async () => {
		await openDocument();
		await userEvent.click(screen.getAllByRole("button", { name: /doc_ask_agent$/i })[0]);
		await screen.findByRole("button", { name: /Claude/ });

		expect(collectionDocQuestions).toHaveBeenCalled();
		expect(screen.queryByText(/doc_ask_agent_sent/i)).toBeNull();
	});

	it("never types into a question the agent is asking the user", async () => {
		const pasted: string[] = [];
		const stop = registerTerminalPaste("run-1", (text) => pasted.push(text));

		await openDocument();
		await askAgent();
		await screen.findByText(/doc_agent_starting/i);
		act(() => ptyData("run-1", "Do you trust the files in this folder?\r\n\r\n❯ 1. Yes, proceed\r\n  2. No, exit\r\n"));
		await act(() => new Promise((resolve) => setTimeout(resolve, 1200)));

		expect(pasted).toEqual([]);
		expect(ptyWrite).not.toHaveBeenCalled();

		act(() => ptyData("run-1", "\x1b[2J\x1b[HWelcome\r\n\r\n❯ \r\n"));
		await waitFor(() => expect(pasted).toEqual(["Answer these questions"]), { timeout: 3000 });
		await waitFor(() => expect(ptyWrite).toHaveBeenCalledWith("run-1", "\r"));
		stop();
	});
});

describe("choosing a file for a form field", () => {
	it("leaves another request's form alone when the choice comes late", async () => {
		const chosen = held<string | null>();
		const form = (id: string, path: string) => ({
			...postRoute(),
			id,
			path,
			requestBody: {
				required: true,
				description: null,
				variants: [
					{ mediaType: "multipart/form-data", schemaType: null, example: null, defaultBody: `{"${id}":"text"}` },
				],
			},
		});

		chooseUploadFile.mockReturnValue(chosen.promise);
		readProjectRoutes.mockResolvedValue(scanResult({ routes: [form("one", "/one"), form("two", "/two")] }));
		renderPage();
		await userEvent.click(await screen.findByText("/one"));
		await userEvent.click(screen.getByRole("button", { name: /api_studio\.body/i }));
		await userEvent.click(screen.getByRole("button", { name: /send_as_file one/i }));
		await userEvent.click(screen.getByText("/two"));
		await act(async () => chosen.resolve("/tmp/secret.pdf"));

		expect(screen.getByDisplayValue("two")).toBeTruthy();
		expect(screen.queryByText("secret.pdf")).toBeNull();
	});
});
