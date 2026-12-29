import { describe, expect, it } from "vitest";

import { plainText, renderMarkup } from "@/shared/lib/api-studio/docs/markup";
import { redactBody, withoutSecrets } from "@/shared/lib/api-studio/docs/render/redact";
import {
	addedFields,
	buildRequest,
	fieldKey,
	fieldNameOf,
	isRepeatOf,
	renamedKey,
	repeatKey,
} from "@/shared/lib/api-studio/runner/build-request";
import { interpolate } from "@/shared/lib/api-studio/runner/interpolate";

describe("written docs", () => {
	it("leaves names with underscores alone", () => {
		for (const text of ["created_at and updated_at", "__init__", "ឈ្មោះ_ក_ខ", "`_id_`", "`a*b*c`"]) {
			expect(renderMarkup(text)).not.toContain("<em>");
		}
		expect(renderMarkup("[docs](https://x.test/_a_/b)")).toContain('href="https://x.test/_a_/b"');
		expect(plainText("Sorts by created_at, _always_")).toBe("Sorts by created_at, always");
	});

	it("still turns marked words italic", () => {
		expect(renderMarkup("an _important_ and *short* note, `code`")).toBe(
			"<p>an <em>important</em> and <em>short</em> note, <code>code</code></p>",
		);
	});
});

describe("variables", () => {
	it.each(["ឈ្មោះ", "my name", "密钥", "api.key-1"])("fills in %s", (name) => {
		expect(interpolate(`a {{ ${name} }} b {{${name}}}`, [], { [name]: "V" })).toBe("a V b V");
	});

	it("leaves an unknown one, and JSON braces, as they are", () => {
		const text = '{"a":{"b":{"c":1}},"d":"{{nope}}"}';
		expect(interpolate(text, [], {})).toBe(text);
	});
});

describe("a name that looks like a repeat", () => {
	it.each(["item#1", "item#2", "item#12", "item#2#1", "item#", "#2", "item"])("sends %s as typed", (name) => {
		const key = fieldKey("query", name);
		const second = repeatKey(key, [key]);
		const third = repeatKey(second, [key, second]);

		expect([key, second, third].map((held) => fieldNameOf(held, "query"))).toEqual([name, name, name]);
		expect(isRepeatOf(second, key)).toBe(true);
		expect(renamedKey(second, "query", "x")).toBe("query:x#2");

		const { url } = buildRequest({
			route: { method: "GET", path: "/", headers: [], security: [] },
			variables: [],
			values: { baseUrl: "http://a" },
			fields: { [key]: "1", [second]: "2" },
			body: null,
		});
		expect(new URL(url).searchParams.getAll(name)).toEqual(["1", "2"]);
	});

	it("doesn't mix item with item#1 and item#2", () => {
		const fields = {
			[fieldKey("query", "item")]: "a",
			[fieldKey("query", "item#1")]: "b",
			[fieldKey("query", "item#2")]: "c",
		};
		const route = { method: "GET" as const, path: "/", headers: [], security: [] };

		expect(addedFields({ route, fields }, "query").map((field) => field.name)).toEqual(["item", "item#1", "item#2"]);
	});
});

describe("hiding secrets", () => {
	it("hides typed ones and leaves the rest exactly as typed", () => {
		const typed = '{"name": "Ada",  "password":"hunter2","pin":1234,"shipping":5}';
		const hidden = withoutSecrets(typed);

		expect(JSON.parse(hidden)).toEqual({ name: "Ada", password: "<hidden>", pin: "<hidden>", shipping: 5 });
		expect(withoutSecrets('{"name":  "Ada"}')).toBe('{"name":  "Ada"}');
		expect(withoutSecrets('{"password":"{{pw}}"}')).toBe('{"password":"{{pw}}"}');
	});

	it.each([
		'{"id": {{id}}, "password": "two words"}',
		'{"passwordHash":"two words","cut": "sho',
		"password=two&user=ada",
		"Authorization: Bearer two",
		"<login><password>two words</password></login>",
	])("hides one in text that isn't whole JSON: %s", (text) => {
		expect(redactBody(text)).not.toContain("two");
		expect(redactBody(text)).toContain("<hidden>");
	});

	it("leaves ids and ordinary words alone", () => {
		const id = "550e8400-e29b-41d4-a716-446655440000";
		const typed = JSON.stringify({ userId: id, shippingAddress: "12 Main St", mapping: "a", opinion: "good" });

		expect(withoutSecrets(typed)).toBe(typed);
		for (const name of [
			"sessionId",
			"session_id",
			"accessKey",
			"userPin",
			"user_pin",
			"userpin",
			"pinCode",
			"otp",
			"loginOtp",
		]) {
			expect(withoutSecrets(JSON.stringify({ [name]: id }))).not.toContain(id);
		}
	});

	it("is quick on a long body", () => {
		const startedAt = performance.now();
		redactBody(`<${"a-".repeat(300_000)}`);
		redactBody("token".repeat(60_000));
		expect(performance.now() - startedAt).toBeLessThan(1500);
	});
});
