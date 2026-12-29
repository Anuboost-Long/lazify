import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { appFolders, nodeFolders } from "../../../platform/node-folders";

const data = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "lazify-api-damage-")));
appFolders.data = data;

vi.mock("@chain/sdk", () => ({
	desktop: {
		folders: {
			...nodeFolders,
			readText: async (target: string) => {
				try {
					return await nodeFolders.readText(target);
				} catch (error) {
					// The real one names bytes that aren't text this way.
					if (error instanceof TypeError) throw Object.assign(new Error("not text"), { code: "INVALID_ARGUMENT" });
					throw error;
				}
			},
		},
	},
}));
vi.mock("@/platform/exec", () => ({ restrictToOwner: async () => undefined }));
vi.mock("@/shared/lib/diagnostics/logger", () => ({ logError: async () => undefined }));

const { pastDamage } = await import("@/shared/lib/api-studio/stored-file");
const collections = await import("@/shared/lib/api-studio/custom-collections");
const requests = await import("@/shared/lib/api-studio/request-store");
const environments = await import("@/shared/lib/api-studio/environment-store");
const hosts = await import("@/shared/lib/api-studio/allowed-hosts");
const docs = await import("@/shared/lib/api-studio/docs/doc-store");
type SavedRequest = import("@/shared/lib/api-studio/request-store").SavedRequest;

const PROJECT = "/work/shop";
const inData = (name: string) => path.join(data, name);
const damagedCopies = () => fs.readdirSync(data).filter((name) => name.includes(".damaged-"));

const response = (body: string) => ({
	status: body ? 200 : 204,
	statusText: "",
	durationMs: 1,
	headers: [],
	mediaType: null,
	body,
	bodyBytes: body.length,
	truncated: false,
	receivedAt: "2026-12-28T09:00:00.000Z",
});
const request = (over: Partial<SavedRequest> = {}): SavedRequest => ({
	mode: "json",
	json: "{}",
	entries: [],
	fields: {},
	scripts: { pre: "", post: "" },
	response: null,
	examples: [],
	savedAt: "2026-12-28T09:00:00.000Z",
	...over,
});
const collection = { id: "c1", name: "Mine", folders: [], requests: [] };
const environmentSet = {
	activeId: "local",
	environments: [{ id: "local", name: "Local", values: { token: "s3cret" } }],
	variables: [],
	names: {},
};

beforeEach(async () => {
	for (const read of [collections.readCustomCollections, requests.readRequests, hosts.readAllowedHosts]) {
		await pastDamage<unknown>(() => read(PROJECT));
	}
	await pastDamage(() => docs.readStoredDoc(PROJECT, "c1"));
	fs.rmSync(data, { recursive: true, force: true });
	fs.mkdirSync(data, { recursive: true });
});

describe("a damaged file is never written over", () => {
	const project = path.join(data, "project");
	const cases: [string, string, () => Promise<unknown>][] = [
		["collections", "api-studio-collections.json", () => collections.saveCustomCollections(PROJECT, [collection])],
		["requests", "api-studio-requests.json", () => requests.saveRequest(PROJECT, "r1", request())],
		[
			"secrets",
			"api-studio-environments.json",
			() => environments.saveEnvironments(project, environmentSet, ["token"]),
		],
		["allowed hosts", "api-studio-allowed-hosts.json", () => hosts.allowHost(PROJECT, "https://api.example.com")],
		["docs", "api-studio-docs.json", () => docs.writeStoredDoc(PROJECT, docs.normalizedDoc({}, "c1"))],
	];

	it.each(cases)("%s", async (_what, name, save) => {
		const damaged = '{"version":1,"projects":{"/work/other":["precious"';
		fs.writeFileSync(inData(name), damaged);

		await save();

		expect(damagedCopies()).toHaveLength(1);
		expect(fs.readFileSync(inData(damagedCopies()[0]), "utf8")).toBe(damaged);
		expect(() => JSON.parse(fs.readFileSync(inData(name), "utf8"))).not.toThrow();
	});

	it("keeps one written by a newer Lazify, and one that isn't text", async () => {
		for (const bytes of [Buffer.from('{"version":2,"projects":{}}'), Buffer.from([0xff, 0xfe, 0x00])]) {
			beforeEachFile("api-studio-collections.json", bytes);
			await collections.saveCustomCollections(PROJECT, [collection]);
			expect(fs.readFileSync(inData(damagedCopies()[0]))).toEqual(bytes);
		}
	});

	it("says so once when read, then starts empty", async () => {
		fs.writeFileSync(inData("api-studio-collections.json"), "{");
		const onDamage = vi.fn();

		expect(await pastDamage(() => collections.readCustomCollections(PROJECT), onDamage)).toEqual([]);
		expect(onDamage).toHaveBeenCalledOnce();
		expect(await collections.readCustomCollections(PROJECT)).toEqual([]);
	});

	it("refuses to save over a file it can't open", async () => {
		fs.mkdirSync(inData("blocked"));
		const read = vi
			.spyOn(fs.promises, "readFile")
			.mockRejectedValue(Object.assign(new Error("busy"), { code: "EBUSY" }));
		fs.writeFileSync(inData("api-studio-collections.json"), '{"version":1,"projects":{"/work/other":[]}}');

		await expect(collections.saveCustomCollections(PROJECT, [collection])).rejects.toThrow("busy");
		read.mockRestore();
		expect(fs.readFileSync(inData("api-studio-collections.json"), "utf8")).toContain("/work/other");
	});

	it("leaves the bodies the damaged file pointed at", async () => {
		const example = { ...response("kept"), id: "e1", name: "200", request: null };
		const held = {
			id: "q1",
			name: "Q",
			routeId: null,
			route: { path: "/" } as never,
			draft: null,
			examples: [example],
		};
		await collections.saveCustomCollections(PROJECT, [{ ...collection, requests: [held] }]);
		const bodyFile = (await collections.readCustomCollections(PROJECT))[0].requests[0].examples[0].bodyFile!;
		fs.writeFileSync(inData("api-studio-collections.json"), "{");

		await collections.saveCustomCollections(PROJECT, [collection]);

		expect(await collections.readCollectionBody(PROJECT, bodyFile)).toBe("kept");
	});

	it("leaves a damaged requests file's bodies through later saves, resets and cleanups", async () => {
		const example = { ...response("kept"), id: "e1", name: "200", request: null };
		await requests.saveRequest(PROJECT, "r1", request({ examples: [example] }));
		const bodyFile = (await requests.readRequests(PROJECT)).requests.r1.examples[0].bodyFile!;
		fs.writeFileSync(inData("api-studio-requests.json"), "{");

		await requests.saveRequest(PROJECT, "r1", request({ response: response("new") }));
		await requests.saveRequest(PROJECT, "r1", request({ response: response("newer") }));
		await requests.collectExpiredResponses(PROJECT, Date.parse("2027-01-01T00:00:00Z"));
		await requests.forgetRequest(PROJECT, "r1");

		expect(await requests.readResponseBody(PROJECT, bodyFile)).toBe("kept");
	});
});

function beforeEachFile(name: string, bytes: Buffer) {
	fs.rmSync(data, { recursive: true, force: true });
	fs.mkdirSync(data, { recursive: true });
	fs.writeFileSync(inData(name), bytes);
}

it("tells the next reader about damage the cleanup came across", async () => {
	fs.writeFileSync(inData("api-studio-requests.json"), "{");
	const onDamage = vi.fn();

	await requests.collectEveryProject();
	expect(await pastDamage(() => requests.readRequests(PROJECT), onDamage)).toEqual({ location: null, requests: {} });

	expect(onDamage).toHaveBeenCalledOnce();
	expect(damagedCopies()).toHaveLength(1);
});

it("cleans every project's old responses, and keeps what was typed or saved", async () => {
	const example = { ...response("kept"), id: "e1", name: "200", request: null };
	const recent = { ...response("recent"), receivedAt: "2026-12-28T09:03:00.000Z" };
	for (const project of ["/work/a", "/work/b"]) {
		await requests.saveRequest(
			project,
			"r1",
			request({ json: "typed", response: response("old"), examples: [example] }),
		);
		await requests.saveRequest(project, "r2", request({ response: recent }));
	}

	await requests.collectEveryProject(Date.parse("2026-12-28T09:06:00.000Z"));

	for (const project of ["/work/a", "/work/b"]) {
		const { r1, r2 } = (await requests.readRequests(project)).requests;
		expect(r1).toMatchObject({ json: "typed", response: null });
		expect(await requests.readResponseBody(project, r1.examples[0].bodyFile!)).toBe("kept");
		expect(await requests.readResponseBody(project, r2.response!.bodyFile!)).toBe("recent");
		expect(fs.readdirSync(await requests.bodyDirectory(project, "app"))).toHaveLength(2);
	}
});

describe("saves at the same moment", () => {
	it("keeps every request, whatever the cleanup is doing", async () => {
		const ids = Array.from({ length: 8 }, (_, index) => `r${index}`);
		await requests.saveRequest(PROJECT, "old", request({ response: response("gone") }));

		await Promise.all([
			...ids.map((id) => requests.saveRequest(PROJECT, id, request())),
			requests.collectExpiredResponses(PROJECT, Date.parse("2027-01-01T00:00:00Z")),
		]);

		const kept = (await requests.readRequests(PROJECT)).requests;
		expect(Object.keys(kept).sort()).toEqual(["old", ...ids].sort());
		expect(kept.old.response).toBeNull();
	});

	it("keeps every project's collections, hosts and docs", async () => {
		const projects = ["/work/a", "/work/b", "/work/c"];

		await Promise.all(
			projects.flatMap((project) => [
				collections.saveCustomCollections(project, [collection]),
				hosts.allowHost(project, "https://api.example.com"),
				docs.writeStoredDoc(project, docs.normalizedDoc({ title: project }, "c1")),
			]),
		);

		for (const project of projects) {
			expect(await collections.readCustomCollections(project)).toHaveLength(1);
			expect(await hosts.readAllowedHosts(project)).toEqual(["api.example.com"]);
			expect((await docs.readStoredDoc(project, "c1"))?.title).toBe(project);
		}
	});
});

it("shows nothing for a 204 that came after a 200", async () => {
	await requests.saveRequest(PROJECT, "r1", request({ response: response("old body") }));
	await requests.saveRequest(PROJECT, "r1", request({ response: response("") }));

	const kept = (await requests.readRequests(PROJECT)).requests.r1.response!;
	expect(await requests.readResponseBody(PROJECT, kept.bodyFile!)).toBe("");
});

it("keeps a body when only its index is saved again", async () => {
	await requests.saveRequest(PROJECT, "r1", request({ response: response("body") }));
	const { r1 } = (await requests.readRequests(PROJECT)).requests;
	await requests.saveRequest(PROJECT, "r1", r1);

	expect(await requests.readResponseBody(PROJECT, r1.response!.bodyFile!)).toBe("body");
});
