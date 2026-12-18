import type { AtlasEdge, AtlasGraph, AtlasNode, Confidence, EdgeKind } from "./atlas-graph";

/**
 * A fictional project, so the world can be explored before the scanner exists.
 * Every name, path and line number here is invented; the UI labels it as sample data.
 */

const directory = (path: string, name: string): AtlasNode => ({
	id: `dir:${path}`,
	kind: "directory",
	name,
	path,
	parentId: null,
});

const file = (path: string, summary: string): AtlasNode => ({
	id: `file:${path}`,
	kind: "file",
	name: path.slice(path.lastIndexOf("/") + 1),
	path,
	parentId: `dir:${path.split("/").slice(0, 2).join("/")}`,
	summary,
});

const symbol = (
	filePath: string,
	name: string,
	kind: "function" | "class" | "route" | "type",
	startLine: number,
	endLine: number,
): AtlasNode => ({
	id: `sym:${filePath}#${name}`,
	kind,
	name,
	path: filePath,
	parentId: `file:${filePath}`,
	startLine,
	endLine,
});

const edge = (
	from: string,
	to: string,
	kind: EdgeKind,
	confidence: Confidence,
	line?: number,
	note?: string,
): AtlasEdge => {
	const fromPath = from.slice(from.indexOf(":") + 1).split("#")[0];
	return {
		id: `${kind}:${from}->${to}`,
		from,
		to,
		kind,
		confidence,
		evidence: line ? { path: fromPath, line } : undefined,
		note,
	};
};

const files: AtlasNode[] = [
	file("src/api/routes.ts", "Registers the public HTTP routes."),
	file("src/api/quote-routes.ts", "Routes for creating and reading quotes."),
	file("src/api/auth-guard.ts", "Rejects requests without a valid session."),
	file("src/controllers/QuoteController.ts", "Turns quote requests into service calls."),
	file("src/controllers/AccountController.ts", "Account profile endpoints."),
	file("src/services/QuoteService.ts", "Builds, prices and stores a quote."),
	file("src/services/PricingRules.ts", "Applies the price list and surcharges."),
	file("src/services/DiscountPolicy.ts", "Picks the discount a customer qualifies for."),
	file("src/services/TaxCalculator.ts", "Regional tax for a priced quote."),
	file("src/services/CurrencyRates.ts", "Cached exchange rates."),
	file("src/services/QuoteValidator.ts", "Checks a quote request before pricing."),
	file("src/services/NotificationService.ts", "Emails a quote to the customer."),
	file("src/services/AuditTrail.ts", "Records who changed what."),
	file("src/data/QuoteRepository.ts", "Reads and writes the quotes table."),
	file("src/data/AccountRepository.ts", "Reads and writes accounts."),
	file("src/data/db.ts", "The shared database connection."),
	file("src/ui/QuoteForm.tsx", "The form a customer fills in."),
	file("src/ui/PriceSummary.tsx", "Shows a priced quote line by line."),
	file("src/ui/api-client.ts", "Typed fetch wrapper for the API."),
];

const symbols: AtlasNode[] = [
	symbol("src/api/quote-routes.ts", "POST /quote", "route", 12, 18),
	symbol("src/api/quote-routes.ts", "GET /quote/:id", "route", 20, 24),
	symbol("src/api/auth-guard.ts", "requireSession", "function", 4, 21),
	symbol("src/controllers/QuoteController.ts", "QuoteController.create", "function", 22, 39),
	symbol("src/controllers/QuoteController.ts", "QuoteController.show", "function", 41, 50),
	symbol("src/controllers/AccountController.ts", "AccountController.profile", "function", 9, 26),
	symbol("src/services/QuoteService.ts", "QuoteService.createQuote", "function", 30, 64),
	symbol("src/services/QuoteService.ts", "QuoteService.findQuote", "function", 66, 74),
	symbol("src/services/PricingRules.ts", "PricingRules.price", "function", 40, 71),
	symbol("src/services/PricingRules.ts", "PriceLine", "type", 5, 12),
	symbol("src/services/DiscountPolicy.ts", "DiscountPolicy.apply", "function", 18, 47),
	symbol("src/services/TaxCalculator.ts", "TaxCalculator.forRegion", "function", 11, 38),
	symbol("src/services/CurrencyRates.ts", "CurrencyRates.convert", "function", 15, 29),
	symbol("src/services/QuoteValidator.ts", "validateQuoteRequest", "function", 8, 44),
	symbol("src/services/NotificationService.ts", "NotificationService.sendQuote", "function", 14, 33),
	symbol("src/services/AuditTrail.ts", "AuditTrail.record", "function", 6, 19),
	symbol("src/data/QuoteRepository.ts", "QuoteRepository.save", "function", 15, 27),
	symbol("src/data/QuoteRepository.ts", "QuoteRepository.byId", "function", 29, 36),
	symbol("src/data/AccountRepository.ts", "AccountRepository.byId", "function", 10, 18),
	symbol("src/data/db.ts", "db", "function", 3, 12),
	symbol("src/ui/QuoteForm.tsx", "QuoteForm", "function", 9, 88),
	symbol("src/ui/PriceSummary.tsx", "PriceSummary", "function", 6, 41),
	symbol("src/ui/api-client.ts", "postQuote", "function", 20, 31),
];

const id = (path: string, name?: string) => (name ? `sym:${path}#${name}` : `file:${path}`);

const imports = (from: string, to: string, line: number) => edge(id(from), id(to), "imports", "verified", line);

const journeyEdges = [
	edge(
		id("src/api/quote-routes.ts", "POST /quote"),
		id("src/controllers/QuoteController.ts", "QuoteController.create"),
		"routes_to",
		"verified",
		14,
	),
	edge(
		id("src/controllers/QuoteController.ts", "QuoteController.create"),
		id("src/services/QuoteValidator.ts", "validateQuoteRequest"),
		"calls",
		"verified",
		25,
	),
	edge(
		id("src/controllers/QuoteController.ts", "QuoteController.create"),
		id("src/services/QuoteService.ts", "QuoteService.createQuote"),
		"calls",
		"verified",
		31,
	),
	edge(
		id("src/services/QuoteService.ts", "QuoteService.createQuote"),
		id("src/services/PricingRules.ts", "PricingRules.price"),
		"calls",
		"verified",
		41,
	),
	edge(
		id("src/services/PricingRules.ts", "PricingRules.price"),
		id("src/services/DiscountPolicy.ts", "DiscountPolicy.apply"),
		"calls",
		"inferred",
		58,
		"Called through an injected strategy; the target is a best guess.",
	),
	edge(
		id("src/services/QuoteService.ts", "QuoteService.createQuote"),
		id("src/data/QuoteRepository.ts", "QuoteRepository.save"),
		"calls",
		"verified",
		52,
	),
	edge(id("src/data/QuoteRepository.ts", "QuoteRepository.save"), id("src/data/db.ts", "db"), "writes", "verified", 21),
];

const edges: AtlasEdge[] = [
	...[...files, ...symbols].map((node) => edge(node.parentId ?? "", node.id, "contains", "verified")),
	...journeyEdges,
	imports("src/api/routes.ts", "src/api/quote-routes.ts", 3),
	imports("src/api/routes.ts", "src/api/auth-guard.ts", 4),
	imports("src/api/quote-routes.ts", "src/controllers/QuoteController.ts", 2),
	imports("src/api/routes.ts", "src/controllers/AccountController.ts", 5),
	imports("src/controllers/QuoteController.ts", "src/services/QuoteService.ts", 3),
	imports("src/controllers/QuoteController.ts", "src/services/QuoteValidator.ts", 4),
	imports("src/controllers/AccountController.ts", "src/data/AccountRepository.ts", 2),
	imports("src/services/QuoteService.ts", "src/services/PricingRules.ts", 2),
	imports("src/services/QuoteService.ts", "src/services/TaxCalculator.ts", 3),
	imports("src/services/QuoteService.ts", "src/services/NotificationService.ts", 4),
	imports("src/services/QuoteService.ts", "src/services/AuditTrail.ts", 5),
	imports("src/services/QuoteService.ts", "src/data/QuoteRepository.ts", 6),
	imports("src/services/PricingRules.ts", "src/services/CurrencyRates.ts", 3),
	imports("src/services/PricingRules.ts", "src/services/DiscountPolicy.ts", 4),
	imports("src/data/QuoteRepository.ts", "src/data/db.ts", 1),
	imports("src/data/AccountRepository.ts", "src/data/db.ts", 1),
	imports("src/ui/QuoteForm.tsx", "src/ui/api-client.ts", 2),
	imports("src/ui/QuoteForm.tsx", "src/ui/PriceSummary.tsx", 3),
	edge(
		id("src/ui/api-client.ts", "postQuote"),
		id("src/api/quote-routes.ts", "POST /quote"),
		"references",
		"inferred",
		24,
		"Matched by URL string, not by an import.",
	),
];

export const sampleProject: AtlasGraph = {
	project: { name: "harbor-quotes", simulated: true },
	nodes: [
		directory("src/ui", "UI"),
		directory("src/api", "API Gateway"),
		directory("src/controllers", "Controllers"),
		directory("src/services", "Services"),
		directory("src/data", "Data"),
		...files,
		...symbols,
	],
	edges,
	districts: [
		{ nodeId: "dir:src/ui", role: "ui", description: "Screens and components the customer sees." },
		{ nodeId: "dir:src/api", role: "api", description: "Public routes and request guards." },
		{ nodeId: "dir:src/controllers", role: "controllers", description: "HTTP entry points into the domain." },
		{ nodeId: "dir:src/services", role: "services", description: "Core business logic: pricing, discounts, tax." },
		{ nodeId: "dir:src/data", role: "data", description: "Persistence and the database connection." },
	],
	journeys: [
		{ id: "journey:post-quote", title: "POST /quote", edgeIds: journeyEdges.map((journeyEdge) => journeyEdge.id) },
	],
};
