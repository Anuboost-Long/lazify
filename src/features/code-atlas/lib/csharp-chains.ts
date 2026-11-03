import type { AtlasEdge, AtlasNode, AtlasProject, Confidence, EdgeKind, SourceLocation } from "./atlas-graph";
import { lineage, type ClassIndex, type Member, type Merged } from "./csharp-classes";
import type { CallUse, DbSetUse, Registration, Typed } from "./csharp-syntax";

/** Calls on a set that change data; anything else on a set is a read. A load-then-`SaveChanges` edit shows as a read. */
const WRITES = new Set([
	"Add",
	"AddAsync",
	"AddRange",
	"AddRangeAsync",
	"Update",
	"UpdateRange",
	"Remove",
	"RemoveRange",
	"Attach",
	"ExecuteUpdate",
	"ExecuteUpdateAsync",
	"ExecuteDelete",
	"ExecuteDeleteAsync",
]);
/** A call that fits more methods than this is too loose to draw. */
const MAX_OVERLOADS = 3;

export interface ChainContext {
	project: AtlasProject;
	index: ClassIndex;
	services: Registration[];
	nodes: Map<string, AtlasNode>;
	edges: Map<string, AtlasEdge>;
}

type TypeResolution =
	{ kind: "found"; cls: Merged; confidence: Confidence; note?: string } | { kind: "ambiguous" } | { kind: "external" };

const where = (location: SourceLocation) => `${location.path}:${location.line}`;

function nodeFields({ project }: ChainContext) {
	return { projectId: project.id, language: project.language, framework: project.framework };
}

function typedName(context: ChainContext, cls: Merged, method: Member, name: string): Typed | undefined {
	const local =
		method.locals.find((entry) => entry.name === name) ?? method.parameters.find((entry) => entry.name === name);
	if (local) return local;
	for (const owner of lineage(context.index, cls)) {
		const found = owner.members.find((entry) => entry.name === name);
		if (found) return found;
	}
	return undefined;
}

/** The type a dotted receiver (`service`, `context.Orders`, `Helper`) stands for, or null when it can't be told. */
function receiverType(context: ChainContext, cls: Merged, method: Member, receiver: string) {
	const [first, ...rest] = receiver.split(".");
	let current: Typed | undefined =
		typedName(context, cls, method, first) ?? (context.index.unique(first) ? { name: first, type: first } : undefined);
	for (const segment of rest) {
		const owner = current ? context.index.unique(current.type) : null;
		current = owner
			? lineage(context.index, owner)
					.flatMap((c) => c.members)
					.find((m) => m.name === segment)
			: undefined;
	}
	return current;
}

export function resolveType(context: ChainContext, type: string): TypeResolution {
	const direct = context.index.byName.get(type);
	if (direct)
		return direct.length === 1 ? { kind: "found", cls: direct[0], confidence: "verified" } : { kind: "ambiguous" };

	const registered = context.services.filter((entry) => entry.service === type && entry.type && entry.type !== type);
	const implementations = new Set(registered.map((entry) => entry.type));
	if (implementations.size > 1) return { kind: "ambiguous" };
	const [registration] = registered;
	const registeredClass = registration?.type ? context.index.unique(registration.type) : null;
	if (registeredClass && registration)
		return {
			kind: "found",
			cls: registeredClass,
			confidence: "verified",
			note: `Resolved through the registration at ${where(registration.at)}.`,
		};

	const implementers = context.index.all.filter((cls) => cls.bases.includes(type));
	if (implementers.length === 1)
		return {
			kind: "found",
			cls: implementers[0],
			confidence: "inferred",
			note: "The only class implementing it; no registration for it was found.",
		};
	return implementers.length > 1 ? { kind: "ambiguous" } : { kind: "external" };
}

const fits = (method: Member, args: number) =>
	args >= method.parameters.filter((parameter) => !parameter.optional).length && args <= method.parameters.length;

/** Methods of this name on the class or the nearest base declaring one: null when none, empty when none takes this many arguments. */
function methodsCalled(context: ChainContext, cls: Merged, call: CallUse) {
	for (const owner of lineage(context.index, cls)) {
		const named = owner.methods.filter((method) => method.name === call.name);
		if (named.length > 0) return named.filter((method) => fits(method, call.args));
	}
	return null;
}

function addSymbol(context: ChainContext, member: Member) {
	const entry = context.index.methods.get(member);
	if (!entry) return null;
	if (context.nodes.has(entry.id)) return entry.id;
	const registration = context.services.find((candidate) => candidate.type === entry.cls.name);
	context.nodes.set(entry.id, {
		id: entry.id,
		kind: "symbol",
		name: `${entry.cls.name}.${member.name}`,
		path: member.path,
		parentId: `file:${member.path}`,
		startLine: member.line,
		...(member.blocks.length > 0 ? { blocks: member.blocks } : {}),
		summary: registration ? `Registered with the DI container at ${where(registration.at)}.` : undefined,
		confidence: "verified",
		...nodeFields(context),
	});
	return entry.id;
}

function addEdge(
	context: ChainContext,
	edge: { from: string; to: string; kind: EdgeKind; confidence: Confidence; evidence: SourceLocation; note?: string },
) {
	const id = `${edge.kind}:${edge.from}->${edge.to}`;
	if (!context.edges.has(id)) context.edges.set(id, { id, ...edge });
}

/** What a generic class's type parameters stand for in this walk: `T` is `Order` when the call came through `IRepository<Order>`. */
type Bindings = ReadonlyMap<string, string>;

interface Walk {
	context: ChainContext;
	cls: Merged;
	method: Member;
	fromId: string;
	names: Set<string>;
	bindings: Bindings;
	enqueue: (member: Member, bindings: Bindings) => void;
}

const NO_BINDINGS: Bindings = new Map();

/** The class's first type parameter set to the type argument written at the call (`IRepository<Order>`), seen through the caller's own bindings. */
function bindingsFor(cls: Merged, typeArg: string | undefined, outer: Bindings): Bindings {
	const [parameter] = cls.typeParams;
	return parameter && typeArg ? new Map([[parameter, outer.get(typeArg) ?? typeArg]]) : NO_BINDINGS;
}

/** True when the call was followed, false when it was left (and might be project code). */
function followCall(walk: Walk, call: CallUse) {
	const { context, cls, method } = walk;
	const known = walk.names.has(call.name);
	let resolution: TypeResolution = { kind: "found", cls, confidence: "verified" };
	let bindings = walk.bindings;
	if (call.constructed) {
		resolution = resolveType(context, call.constructed.type);
		if (resolution.kind === "found") bindings = bindingsFor(resolution.cls, call.constructed.typeArg, walk.bindings);
	} else if (call.receiver !== null) {
		const typed = receiverType(context, cls, method, call.receiver);
		if (!typed) return !known;
		resolution = resolveType(context, typed.type);
		if (resolution.kind === "found") bindings = bindingsFor(resolution.cls, typed.typeArg, walk.bindings);
	}
	if (resolution.kind === "external") return true;
	if (resolution.kind === "ambiguous") return !known;

	const targets = methodsCalled(context, resolution.cls, call);
	if (targets === null) return true;
	if (targets.length === 0 || targets.length > MAX_OVERLOADS) return false;
	const confidence = resolution.confidence === "verified" && targets.length === 1 ? "verified" : "inferred";
	for (const target of targets) {
		const toId = addSymbol(context, target);
		if (!toId) continue;
		addEdge(context, {
			from: walk.fromId,
			to: toId,
			kind: "calls",
			confidence,
			evidence: { path: method.path, line: call.line },
			note: "note" in resolution ? resolution.note : undefined,
		});
		walk.enqueue(target, bindings);
	}
	return true;
}

interface SetUse {
	set: DbSetUse;
	declaredIn: Merged;
	line: number;
	/** A `DbSet<T>` field the class holds: calls on it name the field, not the context's property. */
	viaMember?: string;
}

/** The context property that holds this entity, for a `DbSet<T>` reached without naming the context (`Set<T>()` stored in a field). */
function setForEntity(context: ChainContext, entity: string) {
	for (const declaredIn of context.index.all) {
		const set = declaredIn.dbSets.find((candidate) => candidate.entity === entity);
		if (set) return { set, declaredIn };
	}
	return null;
}

function setOf(context: ChainContext, contextType: string, member: string, by: "property" | "entity") {
	const owner = context.index.unique(contextType);
	if (!owner) return null;
	for (const declaredIn of lineage(context.index, owner)) {
		const set = declaredIn.dbSets.find((candidate) => candidate[by] === member);
		if (set) return { set, declaredIn };
	}
	return null;
}

function setUses(walk: Walk): SetUse[] {
	const { context, cls, method } = walk;
	const uses = new Map<string, SetUse>();
	const note = (found: ReturnType<typeof setOf>, line: number) => {
		if (found && !uses.has(found.set.property)) uses.set(found.set.property, { ...found, line });
	};
	for (const access of method.accesses) {
		if (access.receiver.includes(".")) continue;
		const typed = typedName(context, cls, method, access.receiver);
		if (typed) note(setOf(context, typed.type, access.member, "property"), access.line);
	}
	for (const call of method.calls) {
		const typed =
			call.name === "Set" && call.typeArg && call.receiver ? typedName(context, cls, method, call.receiver) : undefined;
		if (typed && call.typeArg)
			note(setOf(context, typed.type, walk.bindings.get(call.typeArg) ?? call.typeArg, "entity"), call.line);
		const held =
			call.receiver && !call.receiver.includes(".") ? typedName(context, cls, method, call.receiver) : undefined;
		if (held?.type === "DbSet" && held.typeArg) {
			const found = setForEntity(context, walk.bindings.get(held.typeArg) ?? held.typeArg);
			if (found && !uses.has(found.set.property))
				uses.set(found.set.property, { ...found, line: call.line, viaMember: held.name });
		}
	}
	return [...uses.values()];
}

function followData(walk: Walk) {
	const { context, method } = walk;
	for (const use of setUses(walk)) {
		const id = `data:${context.project.id}:${use.set.property}`;
		if (!context.nodes.has(id))
			context.nodes.set(id, {
				id,
				kind: "data_access",
				name: use.set.property,
				path: use.declaredIn.path,
				parentId: `file:${use.declaredIn.path}`,
				startLine: use.set.line,
				summary: `DbSet<${use.set.entity}> declared in ${use.declaredIn.name} at ${use.declaredIn.path}:${use.set.line}.`,
				confidence: "verified",
				...nodeFields(context),
			});
		const calls = method.calls.filter(
			(call) => call.receiver?.endsWith(`.${use.set.property}`) || (use.viaMember && call.receiver === use.viaMember),
		);
		const writes = calls.some((call) => WRITES.has(call.name));
		const reads = calls.length === 0 || calls.some((call) => !WRITES.has(call.name));
		const evidence = { path: method.path, line: use.line };
		if (writes) addEdge(context, { from: walk.fromId, to: id, kind: "writes", confidence: "verified", evidence });
		if (reads) addEdge(context, { from: walk.fromId, to: id, kind: "reads", confidence: "verified", evidence });
	}
}

/**
 * Follows what each handler calls: through injected fields and parameters to the
 * methods they name, through static helper classes, through interfaces by their
 * registration, and on to the `DbSet`s read or written. A call that can't be
 * typed stays out of the graph and is counted, never guessed. Returns that count.
 */
export function followChains(context: ChainContext, handlers: Member[]) {
	const names = new Set(context.index.all.flatMap((cls) => cls.methods.map((method) => method.name)));
	const seen = new Set<string>();
	const queue = handlers.map((member) => ({ member, bindings: NO_BINDINGS }));
	let unfollowed = 0;
	for (let item = queue.pop(); item; item = queue.pop()) {
		const { member, bindings } = item;
		const entry = context.index.methods.get(member);
		const key = `${entry?.id}|${[...bindings].join(",")}`;
		if (seen.has(key)) continue;
		seen.add(key);
		const fromId = entry ? addSymbol(context, member) : null;
		if (!entry || !fromId) continue;
		const walk: Walk = {
			context,
			cls: entry.cls,
			method: member,
			fromId,
			names,
			bindings,
			enqueue: (next, nextBindings) => queue.push({ member: next, bindings: nextBindings }),
		};
		for (const call of member.calls) if (!followCall(walk, call)) unfollowed++;
		followData(walk);
	}
	return unfollowed;
}
