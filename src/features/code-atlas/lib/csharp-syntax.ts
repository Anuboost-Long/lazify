import type { Node, Parser } from "@vscode/tree-sitter-wasm";

import type { BodyBlock, SourceLocation } from "./atlas-graph";
import { blocksOf } from "./csharp-blocks";

export interface AttributeUse {
	/** `HttpGet`, without a namespace or the `Attribute` suffix. */
	name: string;
	/** The string literals passed by position: `[HttpGet("a/{id}")]` gives `["a/{id}"]`. */
	args: string[];
	line: number;
}

/** A field, property, parameter or local with the simple name of its type; `DbSet<Order>` keeps `Order` as `typeArg`. */
export interface Typed {
	name: string;
	type: string;
	typeArg?: string;
}

export interface ParameterUse extends Typed {
	optional: boolean;
}

/** A call written in a method body. `receiver` is a dotted chain of names (`this.` removed), or null for a bare call. */
export interface CallUse {
	receiver: string | null;
	name: string;
	/** `Set<Order>()` gives `Order`. */
	typeArg?: string;
	/**
	 * The class the receiver is when the code builds or names it in the same expression:
	 * `new Foo(ctx).Run()`, `((Foo)x).Run()`, `provider.GetRequiredService<IFoo>().Run()`.
	 * Then `receiver` is null and this is what the call is made on.
	 */
	constructed?: { type: string; typeArg?: string };
	args: number;
	line: number;
}

/** `context.Orders`: a member read off a plain name or dotted chain of names. */
export interface AccessUse {
	receiver: string;
	member: string;
	line: number;
}

export interface MethodFacts {
	name: string;
	/** The line the name is on, not the line of its first attribute. */
	line: number;
	modifiers: string[];
	attributes: AttributeUse[];
	parameters: ParameterUse[];
	/** Locals whose type is written out or given by `new T(...)`; other `var`s are left untyped. */
	locals: Typed[];
	calls: CallUse[];
	accesses: AccessUse[];
	blocks: BodyBlock[];
}

export interface DbSetUse {
	property: string;
	entity: string;
	line: number;
}

export interface ClassFacts {
	name: string;
	path: string;
	line: number;
	modifiers: string[];
	/** Base types and interfaces by simple name, generics and namespaces removed. */
	bases: string[];
	attributes: AttributeUse[];
	methods: MethodFacts[];
	/** Fields, properties and constructor parameters: what `this` can name. */
	members: Typed[];
	dbSets: DbSetUse[];
	/** String arguments of `CronExpression.Parse(...)` inside the class. */
	cronSchedules: string[];
	/** `T` in `Repository<T>`. */
	typeParams: string[];
}

export interface Registration {
	kind: "controllers" | "hostedService" | "service" | "requireAuth" | "conventionalRoute";
	/** For a `conventionalRoute`: the pattern, such as `{controller=Home}/{action=Index}/{id?}`. */
	pattern?: string;
	/** The class registered: the job, or the implementation of a service. */
	type?: string;
	/** For a service, what it is asked for as: an interface, or the class itself. */
	service?: string;
	at: SourceLocation;
}

/** `var api = app.MapGroup("/api").RequireAuthorization();` */
export interface MapGroupUse {
	name: string;
	/** The variable it is made from; null when that isn't a plain name. */
	receiver: string | null;
	/** `MapGroup` prefixes written in the same expression, outermost first. */
	prefixes: string[];
	auth: "required" | "anonymous" | null;
}

/** `app.MapGet("/orders/{id}", handler)`: a minimal API route. */
export interface MapUse {
	verb: string;
	template: string;
	receiver: string | null;
	prefixes: string[];
	auth: "required" | "anonymous" | null;
	/** The type of the receiver when it is a parameter of the method around the call: `RouteGroupBuilder`, `IEndpointRouteBuilder`. */
	receiverType: string | null;
	/** A lambda is read as a method of its own; a method group or name is kept as written. */
	handler: { kind: "lambda"; method: MethodFacts } | { kind: "reference"; chain: string } | { kind: "other" };
	line: number;
}

export interface CSharpFileFacts {
	classes: ClassFacts[];
	registrations: Registration[];
	groups: MapGroupUse[];
	maps: MapUse[];
}

const lineOf = (node: Node) => node.startPosition.row + 1;

const descendants = (node: Node, type: string): Node[] =>
	node.descendantsOfType(type).filter((child): child is Node => child !== null);

/** The grammar types child lists as possibly holding null; none of these ever do. */
const named = (node: Node | null | undefined): Node[] =>
	(node?.namedChildren ?? []).filter((child): child is Node => child !== null);

/** `Microsoft.AspNetCore.Mvc.HttpGet` and `IFoo<int>` become `HttpGet` and `IFoo`. */
function simpleName(text: string) {
	const open = text.indexOf("<");
	const bare = open === -1 ? text : text.slice(0, open);
	return bare.slice(bare.lastIndexOf(".") + 1).trim();
}

function stringValue(literal: Node) {
	return named(literal)
		.map((part) => part.text)
		.join("");
}

function attributeOf(node: Node): AttributeUse {
	const [nameNode, argumentList] = named(node);
	const args =
		argumentList?.type === "attribute_argument_list"
			? named(argumentList).flatMap((argument) => {
					const [value] = named(argument);
					return value?.type === "string_literal" ? [stringValue(value)] : [];
				})
			: [];
	return { name: simpleName(nameNode?.text ?? "").replace(/Attribute$/, ""), args, line: lineOf(node) };
}

function attributesOf(node: Node) {
	return named(node)
		.filter((child) => child.type === "attribute_list")
		.flatMap((list) =>
			named(list)
				.filter((child) => child.type === "attribute")
				.map(attributeOf),
		);
}

const modifiersOf = (node: Node) =>
	named(node)
		.filter((child) => child.type === "modifier")
		.map((child) => child.text);

function basesOf(node: Node) {
	const list = named(node).find((child) => child.type === "base_list");
	return list ? named(list).map((base) => simpleName(base.text)) : [];
}

function nameOf(node: Node) {
	return node.childForFieldName("name") ?? named(node).find((child) => child.type === "identifier") ?? null;
}

/** The simple name of a type node, and the first generic argument when it has one. */
function typeOf(node: Node | null | undefined): { type: string; typeArg?: string } | null {
	if (!node) return null;
	const inner = node.type === "nullable_type" ? (named(node)[0] ?? node) : node;
	const generic = inner.type === "generic_name" ? inner : named(inner).find((child) => child.type === "generic_name");
	const typeArg = named(named(generic).find((child) => child.type === "type_argument_list"))[0];
	return { type: simpleName(inner.text), typeArg: typeArg ? simpleName(typeArg.text) : undefined };
}

const typedOf = (name: string, node: Node | null | undefined): Typed[] => {
	const found = typeOf(node);
	return found ? [{ name, ...found }] : [];
};

function parametersOf(list: Node | null | undefined): ParameterUse[] {
	return named(list)
		.filter((parameter) => parameter.type === "parameter")
		.flatMap((parameter) => {
			const name = parameter.childForFieldName("name");
			const typed = name ? typedOf(name.text, parameter.childForFieldName("type")) : [];
			const optional = named(parameter).some((child) => child.type === "equals_value_clause");
			return typed.map((entry) => ({ ...entry, optional }));
		});
}

function bodyOf(node: Node) {
	return node.childForFieldName("body") ?? named(node).find((child) => child.type === "declaration_list") ?? null;
}

/** A dotted chain of plain names (`this.service`, `context.Orders`), or null when anything else is in it. */
function chainOf(node: Node | null | undefined): string | null {
	if (!node) return null;
	if (node.type === "identifier") return node.text;
	if (node.type === "this_expression") return "this";
	if (node.type !== "member_access_expression") return null;
	const inner = chainOf(node.childForFieldName("expression"));
	const name = node.childForFieldName("name");
	if (inner === null || name?.type !== "identifier") return null;
	return `${inner}.${name.text}`;
}

const withoutThis = (chain: string) => (chain === "this" ? null : chain.replace(/^this\./, ""));

/** The called name, with the type argument of `Set<Order>`; null for anything that isn't a plain or generic name. */
function calleeName(node: Node | null | undefined): { name: string; typeArg?: string } | null {
	if (node?.type === "identifier") return { name: node.text };
	if (node?.type !== "generic_name") return null;
	const typeArg = named(named(node).find((child) => child.type === "type_argument_list"))[0];
	return { name: simpleName(named(node)[0]?.text ?? ""), typeArg: typeArg ? simpleName(typeArg.text) : undefined };
}

const SERVICE_LOCATORS = new Set([
	"GetService",
	"GetRequiredService",
	"GetKeyedService",
	"GetRequiredKeyedService",
	"CreateInstance",
]);

/** What class an expression is, when the expression itself says so: `new T(...)`, `(T)x`, `GetRequiredService<T>()`. */
function constructedOf(node: Node | null | undefined): CallUse["constructed"] | null {
	if (!node) return null;
	if (node.type === "parenthesized_expression") return constructedOf(named(node)[0]);
	if (node.type === "object_creation_expression") return typeOf(node.childForFieldName("type"));
	if (node.type === "cast_expression") return typeOf(node.childForFieldName("type"));
	if (node.type !== "invocation_expression") return null;
	const callee = node.childForFieldName("function");
	const name = callee?.type === "member_access_expression" ? callee.childForFieldName("name") : callee;
	const located = calleeName(name);
	return located?.typeArg && SERVICE_LOCATORS.has(located.name) ? { type: located.typeArg } : null;
}

/** The expression a call is made on: left of the dot, or of `?.` when the call sits in a null-conditional. */
function receiverNodeOf(call: Node, callee: Node | null) {
	if (callee?.type === "member_access_expression") return callee.childForFieldName("expression");
	if (callee?.type !== "member_binding_expression") return undefined;
	const access = call.parent;
	return access?.type === "conditional_access_expression" ? access.childForFieldName("condition") : undefined;
}

function callOf(call: Node): CallUse | null {
	const callee = call.childForFieldName("function");
	const args = named(call.childForFieldName("arguments")).filter((argument) => argument.type === "argument").length;
	const dotted = callee?.type === "member_access_expression" || callee?.type === "member_binding_expression";
	const target = dotted ? callee.childForFieldName("name") : callee;
	const called = calleeName(target);
	if (!called) return null;
	if (!dotted) return { receiver: null, ...called, args, line: lineOf(call) };
	const receiverNode = receiverNodeOf(call, callee);
	const constructed = constructedOf(receiverNode);
	if (constructed) return { receiver: null, constructed, ...called, args, line: lineOf(call) };
	const receiver = chainOf(receiverNode);
	if (receiver === null) return null;
	return { receiver: withoutThis(receiver), ...called, args, line: lineOf(call) };
}

function localsOf(body: Node | null): Typed[] {
	if (!body) return [];
	return descendants(body, "variable_declaration").flatMap((declaration) => {
		const typeNode = declaration.childForFieldName("type");
		const written = typeNode?.type === "implicit_type" ? null : typeOf(typeNode);
		return descendants(declaration, "variable_declarator").flatMap((declarator) => {
			const name = nameOf(declarator);
			if (!name) return [];
			const initializer = named(declarator)
				.filter((child) => child.id !== name.id)
				.at(-1);
			const created = initializer ? constructedOf(initializer) : null;
			const explicit = initializer?.type === "object_creation_expression" ? created : null;
			const found = explicit ?? written ?? (created?.type ? created : null);
			return found ? [{ name: name.text, ...found }] : [];
		});
	});
}

function accessesOf(body: Node | null): AccessUse[] {
	if (!body) return [];
	return descendants(body, "member_access_expression").flatMap((access) => {
		const receiver = chainOf(access.childForFieldName("expression"));
		const member = access.childForFieldName("name");
		const plain = receiver === null ? null : withoutThis(receiver);
		return plain && member?.type === "identifier"
			? [{ receiver: plain, member: member.text, line: lineOf(access) }]
			: [];
	});
}

function methodsOf(classNode: Node): MethodFacts[] {
	return named(bodyOf(classNode))
		.filter((member) => member.type === "method_declaration")
		.flatMap((method) => {
			const name = nameOf(method);
			if (!name) return [];
			const body =
				method.childForFieldName("body") ??
				named(method).find((child) => child.type === "arrow_expression_clause") ??
				null;
			return [
				{
					name: name.text,
					line: lineOf(name),
					modifiers: modifiersOf(method),
					attributes: attributesOf(method),
					parameters: parametersOf(method.childForFieldName("parameters")),
					locals: localsOf(body),
					calls: body ? descendants(body, "invocation_expression").flatMap((call) => callOf(call) ?? []) : [],
					accesses: accessesOf(body),
					blocks: blocksOf(body),
				},
			];
		});
}

function membersOf(classNode: Node): Typed[] {
	const primary = parametersOf(named(classNode).find((child) => child.type === "parameter_list"));
	return [
		...primary,
		...named(bodyOf(classNode)).flatMap((member): Typed[] => {
			if (member.type === "property_declaration") {
				const name = nameOf(member);
				return name ? typedOf(name.text, member.childForFieldName("type")) : [];
			}
			if (member.type === "field_declaration") {
				const declaration = named(member).find((child) => child.type === "variable_declaration");
				const type = declaration?.childForFieldName("type");
				return descendants(declaration ?? member, "variable_declarator").flatMap((declarator) => {
					const name = nameOf(declarator);
					return name ? typedOf(name.text, type) : [];
				});
			}
			if (member.type === "constructor_declaration") return parametersOf(member.childForFieldName("parameters"));
			return [];
		}),
	];
}

function dbSetsOf(classNode: Node): DbSetUse[] {
	return named(bodyOf(classNode))
		.filter((member) => member.type === "property_declaration")
		.flatMap((property) => {
			const name = nameOf(property);
			const type = typeOf(property.childForFieldName("type"));
			return name && type?.type === "DbSet" && type.typeArg
				? [{ property: name.text, entity: type.typeArg, line: lineOf(name) }]
				: [];
		});
}

function cronSchedulesOf(classNode: Node) {
	return descendants(classNode, "invocation_expression")
		.filter((call) => call.childForFieldName("function")?.text === "CronExpression.Parse")
		.flatMap((call) => {
			const first = named(named(call.childForFieldName("arguments"))[0])[0];
			return first?.type === "string_literal" ? [stringValue(first)] : [];
		});
}

function classOf(node: Node, path: string): ClassFacts | null {
	const name = nameOf(node);
	if (!name) return null;
	return {
		name: name.text,
		path,
		line: lineOf(name),
		modifiers: modifiersOf(node),
		bases: basesOf(node),
		attributes: attributesOf(node),
		methods: methodsOf(node),
		members: membersOf(node),
		dbSets: dbSetsOf(node),
		cronSchedules: cronSchedulesOf(node),
		typeParams: named(named(node).find((child) => child.type === "type_parameter_list")).flatMap(
			(parameter) => nameOf(parameter)?.text ?? [],
		),
	};
}

const LIFETIMES = new Set(["AddScoped", "AddTransient", "AddSingleton"]);

const calleeNameOf = (call: Node) => {
	const callee = call.childForFieldName("function");
	const member = callee?.type === "member_access_expression" ? callee.childForFieldName("name") : callee;
	return member?.type === "identifier" ? member.text : null;
};

/** `app.MapControllers().RequireAuthorization()`: every controller route asks for a sign-in unless it says otherwise. */
function requiresAuthorizationForAll(call: Node) {
	if (calleeNameOf(call) !== "RequireAuthorization") return false;
	for (let at = call.childForFieldName("function")?.childForFieldName("expression"); at;) {
		if (at.type !== "invocation_expression") return false;
		if (calleeNameOf(at) === "MapControllers") return true;
		at = at.childForFieldName("function")?.childForFieldName("expression");
	}
	return false;
}

const firstStringArgument = (call: Node) => {
	const [first] = named(call.childForFieldName("arguments"));
	const value = first?.type === "argument" ? named(first).at(-1) : undefined;
	return value?.type === "string_literal" ? stringValue(value) : null;
};

/** The `pattern` of `MapControllerRoute(name: "default", pattern: "...")`, named or the second positional argument. */
function conventionalPattern(call: Node) {
	const strings = named(call.childForFieldName("arguments")).flatMap((argument) => {
		const value = named(argument).at(-1);
		return argument.type === "argument" && value?.type === "string_literal"
			? [{ name: argument.childForFieldName("name")?.text ?? null, text: stringValue(value) }]
			: [];
	});
	return strings.find((entry) => entry.name === "pattern")?.text ?? strings.find((entry) => entry.name === null)?.text;
}

/** `app.MapControllers()`, `services.AddHostedService<T>()` and `services.AddScoped<I, T>()`: what makes controllers, jobs and injected services run. */
function registrationOf(call: Node, path: string): Registration | null {
	const callee = call.childForFieldName("function");
	const member = callee?.type === "member_access_expression" ? callee.childForFieldName("name") : callee;
	const at = { path, line: lineOf(call) };
	if (requiresAuthorizationForAll(call)) return { kind: "requireAuth", at };
	if (member?.type === "identifier" && member.text === "MapControllerRoute") {
		const pattern = conventionalPattern(call);
		return pattern ? { kind: "conventionalRoute", pattern, at } : null;
	}
	if (member?.type === "identifier" && member.text === "MapDefaultControllerRoute")
		return { kind: "conventionalRoute", pattern: "{controller=Home}/{action=Index}/{id?}", at };
	if (member?.type === "identifier" && member.text === "MapControllers") return { kind: "controllers", at };
	if (member?.type === "identifier" && LIFETIMES.has(member.text)) {
		const types = named(call.childForFieldName("arguments")).flatMap((argument) => {
			const value = named(argument)[0];
			return value?.type === "typeof_expression" ? [simpleName(value.childForFieldName("type")?.text ?? "")] : [];
		});
		return types.length === 2 ? { kind: "service", service: types[0], type: types[1], at } : null;
	}
	if (member?.type !== "generic_name") return null;
	const method = named(member)[0]?.text ?? "";
	const types = named(named(member).find((child) => child.type === "type_argument_list")).map((arg) =>
		simpleName(arg.text),
	);
	if (method === "AddHostedService") return { kind: "hostedService", type: types[0], at };
	if (LIFETIMES.has(method) && types.length > 0 && types.length <= 2)
		return { kind: "service", service: types[0], type: types.at(-1), at };
	return null;
}

const MAP_VERBS: Record<string, string> = {
	MapGet: "GET",
	MapPost: "POST",
	MapPut: "PUT",
	MapPatch: "PATCH",
	MapDelete: "DELETE",
};

type MapAuth = "required" | "anonymous" | null;

/** Down a call chain like `app.MapGroup("/a").RequireAuthorization()`: the variable at its base, the group prefixes and any auth call. */
function receiverOf(start: Node | null | undefined) {
	const prefixes: string[] = [];
	let auth: MapAuth = null;
	let at = start;
	while (at?.type === "invocation_expression") {
		const callee = at.childForFieldName("function");
		if (callee?.type !== "member_access_expression") break;
		const name = callee.childForFieldName("name")?.text;
		if (name === "MapGroup") prefixes.unshift(firstStringArgument(at) ?? "");
		else if (name === "RequireAuthorization") auth ??= "required";
		else if (name === "AllowAnonymous") auth ??= "anonymous";
		at = callee.childForFieldName("expression");
	}
	return { receiver: chainOf(at), prefixes, auth };
}

/** `.RequireAuthorization()` or `.AllowAnonymous()` chained after the route, however many other calls sit between. */
function trailingAuth(call: Node): MapAuth {
	let at = call;
	for (;;) {
		const member = at.parent;
		const next = member?.type === "member_access_expression" ? member.parent : null;
		if (next?.type !== "invocation_expression" || next.childForFieldName("function")?.id !== member?.id) return null;
		const name = member?.childForFieldName("name")?.text;
		if (name === "RequireAuthorization") return "required";
		if (name === "AllowAnonymous") return "anonymous";
		at = next;
	}
}

function enclosingParameters(node: Node) {
	for (let at = node.parent; at; at = at.parent)
		if (at.type === "method_declaration" || at.type === "local_function_statement")
			return parametersOf(at.childForFieldName("parameters"));
	return [];
}

function handlerOf(argument: Node | undefined, call: Node): MapUse["handler"] {
	const value = argument ? named(argument).at(-1) : undefined;
	if (value?.type === "lambda_expression" || value?.type === "anonymous_method_expression") {
		const parameters = value.childForFieldName("parameters");
		return {
			kind: "lambda",
			method: {
				name: "",
				line: lineOf(call),
				modifiers: ["public"],
				attributes: [],
				parameters: parameters?.type === "parameter_list" ? parametersOf(parameters) : [],
				locals: localsOf(value),
				calls: descendants(value, "invocation_expression").flatMap((inner) => callOf(inner) ?? []),
				accesses: accessesOf(value),
				blocks: blocksOf(value.childForFieldName("body")),
			},
		};
	}
	const chain = chainOf(value);
	return chain ? { kind: "reference", chain: withoutThis(chain) ?? chain } : { kind: "other" };
}

function mapOf(call: Node): MapUse | null {
	const callee = call.childForFieldName("function");
	const verb =
		callee?.type === "member_access_expression" ? MAP_VERBS[callee.childForFieldName("name")?.text ?? ""] : null;
	const template = firstStringArgument(call);
	if (!verb || template === null || callee?.type !== "member_access_expression") return null;
	const { receiver, prefixes, auth } = receiverOf(callee.childForFieldName("expression"));
	const argumentsOf = named(call.childForFieldName("arguments"));
	return {
		verb,
		template,
		receiver,
		prefixes,
		auth: trailingAuth(call) ?? auth,
		receiverType: enclosingParameters(call).find((parameter) => parameter.name === receiver)?.type ?? null,
		handler: handlerOf(argumentsOf[1], call),
		line: lineOf(call),
	};
}

function groupsIn(root: Node): MapGroupUse[] {
	return descendants(root, "variable_declarator").flatMap((declarator) => {
		const name = nameOf(declarator)?.text;
		const value = named(declarator).find((child) => child.type === "invocation_expression");
		if (!name || !value) return [];
		const { receiver, prefixes, auth } = receiverOf(value);
		return prefixes.length ? [{ name, receiver, prefixes, auth }] : [];
	});
}

/** `FallbackPolicy = ...` in the authorization options: every endpoint without its own attribute asks for a sign-in. */
function fallbackPolicies(root: Node, path: string): Registration[] {
	return descendants(root, "assignment_expression")
		.filter((assignment) => assignment.childForFieldName("left")?.childForFieldName("name")?.text === "FallbackPolicy")
		.map((assignment) => ({ kind: "requireAuth", at: { path, line: lineOf(assignment) } }));
}

/** Classes with their attributes, methods and calls, and the registrations a file makes: all the endpoint, job and call-chain discovery needs. */
export function csharpFactsOf(parser: Parser, path: string, text: string): CSharpFileFacts {
	const tree = parser.parse(text);
	if (!tree) return { classes: [], registrations: [], groups: [], maps: [] };
	try {
		const root = tree.rootNode;
		const calls = descendants(root, "invocation_expression");
		return {
			classes: descendants(root, "class_declaration").flatMap((node) => classOf(node, path) ?? []),
			registrations: [...calls.flatMap((call) => registrationOf(call, path) ?? []), ...fallbackPolicies(root, path)],
			groups: groupsIn(root),
			maps: calls.flatMap((call) => mapOf(call) ?? []),
		};
	} finally {
		tree.delete();
	}
}
