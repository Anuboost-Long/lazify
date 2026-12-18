import { beforeAll, describe, expect, it } from "vitest";

import { csharpFactsOf } from "@/features/code-atlas/lib/csharp-syntax";

import { csharpParser } from "./csharp-parser";

const SOURCE = [
	"public class QuoteService",
	"{",
	"    public async Task<QuoteDto> Create(QuoteRequest request)",
	"    {",
	"        if (!ModelState.IsValid) return null;",
	"        if (request.Total < 0) throw new ArgumentException();",
	"        var customer = await _db.Customers.FirstOrDefaultAsync(c => c.Id == request.CustomerId);",
	"        var quote = new Quote { Total = request.Total };",
	"        _db.Quotes.Add(quote);",
	"        await _db.SaveChangesAsync();",
	"        await _mailer.SendEmail(customer.Email);",
	"        var list = new List<int>();",
	"        list.Add(1);",
	"        return new QuoteDto { Id = quote.Id };",
	"    }",
	"}",
].join("\n");

describe("what a method body does", () => {
	let blocks: ReturnType<typeof csharpFactsOf>["classes"][number]["methods"][number]["blocks"];
	beforeAll(async () => {
		const facts = csharpFactsOf(await csharpParser(), "QuoteService.cs", SOURCE);
		blocks = facts.classes[0].methods[0].blocks;
	});

	it("groups statements into ordered blocks with their lines", () => {
		expect(blocks.map(({ kind, startLine, endLine }) => [kind, startLine, endLine])).toEqual([
			["validate", 5, 5],
			["guard", 6, 6],
			["load", 7, 7],
			["build", 8, 8],
			["save", 9, 10],
			["notify", 11, 11],
			["answer", 14, 14],
		]);
	});

	it("names what a block acts on when the code does", () => {
		expect(blocks.find((block) => block.kind === "load")?.subject).toBe("Customers");
		expect(blocks.find((block) => block.kind === "notify")?.subject).toBe("Email");
	});

	it("marks only syntax and well-known names as verified", () => {
		const confidence = Object.fromEntries(blocks.map((block) => [block.kind, block.confidence]));
		expect(confidence).toMatchObject({ validate: "verified", load: "verified", save: "verified", notify: "inferred" });
	});

	it("leaves a plain list.Add out of the blocks", () => {
		expect(blocks.some((block) => block.startLine >= 12 && block.endLine <= 13)).toBe(false);
	});
});
