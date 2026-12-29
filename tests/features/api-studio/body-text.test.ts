import { describe, expect, it } from "vitest";

import { entriesFromJson, formattedJson } from "@/features/api-studio/body-text";

describe("laying out JSON without changing what it says", () => {
	it("keeps numbers JavaScript cannot hold", () => {
		expect(formattedJson('{"id":12345678901234567890,"price":1.10,"far":1e400}')).toBe(
			'{\n  "id": 12345678901234567890,\n  "price": 1.10,\n  "far": 1e400\n}',
		);
	});

	it("lays everything else out the way JSON.stringify does", () => {
		const value = {
			empty: {},
			none: [],
			text: 'a "quoted", {braced} [text]: \\ \n ខ្មែរ 日本',
			nested: [{ a: [1, true, null] }, "x"],
		};

		for (const text of [JSON.stringify(value), JSON.stringify(value, null, 7), "[]", " 5 ", '"a:b,c"']) {
			expect(formattedJson(text)).toBe(JSON.stringify(JSON.parse(text), null, 2));
		}
		expect(formattedJson('{"name":"\\u1780\\/"}')).toBe('{\n  "name": "ក/"\n}');
	});

	it("gets through a body of a few megabytes", () => {
		const value = { file: "QUJD".repeat(600_000), escaped: '\n"'.repeat(400_000), rows: Array(50_000).fill({ a: 1 }) };

		expect(formattedJson(JSON.stringify(value)) === JSON.stringify(value, null, 2)).toBe(true);
	});

	it("leaves text that is not JSON as it was typed", () => {
		expect(formattedJson('{"id": {{userId}}}')).toBe('{"id": {{userId}}}');
	});

	it("turns an empty value into an empty field, not the word null", () => {
		expect(entriesFromJson('{"note":null}')).toEqual([{ name: "note", value: "" }]);
	});
});
