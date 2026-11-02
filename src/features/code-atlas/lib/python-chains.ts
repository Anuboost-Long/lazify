import type { AtlasEdge, AtlasNode, AtlasProject, Confidence, EdgeKind, SourceLocation } from "./atlas-graph";
import { lookup, type PyModule, type PyWorld } from "./python-modules";
import type { PyCall, PyClass, PyDecorator, PyExpr, PyFunction } from "./python-syntax";
import { lineageOf as classLineage, type ClassInfo } from "./python-views";

const WRITES = new Set([
	"create",
	"bulk_create",
	"update",
	"bulk_update",
	"delete",
	"get_or_create",
	"update_or_create",
]);
const WRITES_AFTER_READING = new Set(["get_or_create", "update_or_create"]);
/** Manager methods that hand back one instance, so `x = Model.objects.get(...)` makes `x` a `Model`. */
const RETURNS_INSTANCE = new Set(["get", "create", "first", "last", "earliest", "latest"]);
const MODEL_BASES = new Set(["Model", "AbstractUser", "AbstractBaseUser"]);
const TASK_CALLS = new Set(["delay", "apply_async", "apply", "s", "si"]);

type Special = "job" | "event_handler";
const ID_PREFIX = { job: "job", event_handler: "event" } as const;

export interface ChainContext {
	world: PyWorld;
	project: AtlasProject;
	nodes: Map<string, AtlasNode>;
	edges: Map<string, AtlasEdge>;
}

/** A function or method whose body is followed; `fn` is null for a class reached only through its attributes. */
export interface Callable {
	module: PyModule;
	owner: PyClass | null;
	fn: PyFunction | null;
	/** A Celery task or a signal receiver: shown as a job or an event handler, not a plain symbol. */
	kind?: Special;
	summary?: string;
}

interface Run extends ChainContext {
	specials: Map<string, Callable>;
}

const lastSegment = (name: string) => name.slice(name.lastIndexOf(".") + 1);
const methodNameOf = (chain: string[]) => chain.at(-1) ?? "";

export const nameOf = ({ owner, fn }: Callable) => [owner?.name, fn?.name].filter(Boolean).join(".");

export const symbolId = (callable: Callable) =>
	`${callable.kind ? ID_PREFIX[callable.kind] : "sym"}:${callable.module.path}#${nameOf(callable)}`;

export function addSymbol({ project, nodes }: ChainContext, callable: Callable) {
	const id = symbolId(callable);
	if (!nodes.has(id))
		nodes.set(id, {
			id,
			kind: callable.kind ?? "symbol",
			name: nameOf(callable),
			path: callable.module.path,
			parentId: `file:${callable.module.path}`,
			startLine: callable.fn?.line ?? callable.owner?.line,
			summary: callable.summary,
			confidence: "verified",
			projectId: project.id,
			language: project.language,
			framework: project.framework,
		});
	return id;
}

function addEdge(
	{ edges }: ChainContext,
	edge: {
		from: string;
		to: string;
		kind: EdgeKind;
		confidence: Confidence;
		evidence: SourceLocation;
		note?: string;
	},
) {
	const id = `${edge.kind}:${edge.from}->${edge.to}`;
	const existing = edges.get(id);
	if (!existing || (existing.confidence === "inferred" && edge.confidence === "verified"))
		edges.set(id, { id, ...edge });
}

const isModel = (context: ChainContext, info: ClassInfo) =>
	classLineage(context.world, info).externals.some((base) => MODEL_BASES.has(base));

function addModel(context: ChainContext, info: ClassInfo) {
	const { project, nodes } = context;
	const id = `data:${project.id}:${info.module.path}#${info.cls.name}`;
	if (!nodes.has(id))
		nodes.set(id, {
			id,
			kind: "data_access",
			name: info.cls.name,
			path: info.module.path,
			parentId: `file:${info.module.path}`,
			startLine: info.cls.line,
			summary: `Django model ${info.cls.name} declared at ${info.module.path}:${info.cls.line}.`,
			confidence: "verified",
			projectId: project.id,
			language: project.language,
			framework: project.framework,
		});
	return id;
}

function classNamed(context: ChainContext, from: PyModule, dotted: string): ClassInfo | null {
	const ref = lookup(context.world, from, dotted);
	return ref.kind === "class" && ref.rest.length === 0 ? { module: ref.module, cls: ref.cls } : null;
}

/** `Model.objects.filter(...).update(...)` on a project model: the model and the last method called. */
function modelOf(context: ChainContext, from: PyModule, chain: string[]) {
	const objects = chain.indexOf("objects");
	if (objects < 1 || objects === chain.length - 1) return null;
	const info = classNamed(context, from, chain.slice(0, objects).join("."));
	return info && isModel(context, info) ? { info, last: methodNameOf(chain) } : null;
}

function modelAccess(context: ChainContext, from: PyModule, chain: string[]) {
	const found = modelOf(context, from, chain);
	if (!found) return null;
	const { info, last } = found;
	return { info, writes: WRITES.has(last), alsoReads: !WRITES.has(last) || WRITES_AFTER_READING.has(last) };
}

function methodOf(context: ChainContext, start: ClassInfo, name: string): Callable | null {
	for (const info of classLineage(context.world, start).chain) {
		const fn = info.cls.methods.find((candidate) => candidate.name === name);
		if (fn) return { module: info.module, owner: info.cls, fn };
	}
	return null;
}

/** The model a serializer declares in `class Meta: model = X`, from the serializer or a project base. */
function serializerModel(context: ChainContext, serializer: ClassInfo): ClassInfo | null {
	for (const info of classLineage(context.world, serializer).chain) {
		const declared = info.cls.meta.model;
		if (declared?.kind !== "name") continue;
		const model = classNamed(context, info.module, declared.name);
		return model && isModel(context, model) ? model : null;
	}
	return null;
}

/** What the class of a local is when every assignment to it says the same project class. */
function instanceFrom(context: ChainContext, from: PyModule, local: { chain: string[]; unpacked: boolean }) {
	const found = modelOf(context, from, local.chain);
	if (found)
		return RETURNS_INSTANCE.has(found.last) || (local.unpacked && WRITES_AFTER_READING.has(found.last))
			? found.info
			: null;
	return local.chain.includes("()") ? null : classNamed(context, from, local.chain.join("."));
}

const isBound = (fn: PyFunction | null, name: string) =>
	Boolean(fn?.params.some((param) => param.name === name) || fn?.locals.some((local) => local.name === name));

function typeOfName(context: ChainContext, from: Callable, name: string): ClassInfo | null {
	const { fn } = from;
	if (!fn) return null;
	const param = fn.params.find((candidate) => candidate.name === name);
	const found: (ClassInfo | null)[] = param ? [param.type ? classNamed(context, from.module, param.type) : null] : [];
	for (const local of fn.locals.filter((candidate) => candidate.name === name))
		found.push(
			local.chain ? instanceFrom(context, from.module, { chain: local.chain, unpacked: local.unpacked }) : null,
		);
	const [first] = found;
	return first && found.every((entry) => entry?.cls === first.cls) ? first : null;
}

function withKind(context: Run, callable: Callable): Callable {
	return context.specials.get(symbolKey(callable)) ?? callable;
}

function symbolKey({ module, owner, fn }: Callable) {
	const qualifier = owner ? `${owner.name}.` : "";
	return `${module.path}#${qualifier}${fn?.name}`;
}

/** `self.helper()`, `Class.method()`, `module.function()` or an imported `function()`; anything the project doesn't define is null. */
function calleeOf(context: Run, from: Callable, chain: string[]): Callable | null {
	if (chain.includes("()")) return null;
	if (chain[0] === "self" || chain[0] === "cls")
		return from.owner && chain.length === 2
			? methodOf(context, { module: from.module, cls: from.owner }, chain[1])
			: null;
	const ref = lookup(context.world, from.module, chain.join("."));
	if (ref.kind === "function" && ref.rest.length === 0) return { module: ref.module, owner: null, fn: ref.fn };
	if (ref.kind === "class" && ref.rest.length === 1) return methodOf(context, ref, ref.rest[0]);
	return null;
}

interface Step {
	context: Run;
	from: Callable;
	fromId: string;
	call: PyCall;
}

interface Outcome {
	followed: boolean;
	next?: Callable;
}

const LEFT_OUT: Outcome = { followed: false };

function callOn(step: Step, target: Callable | null, confidence: Confidence = "verified", note?: string): Outcome {
	if (!target) return LEFT_OUT;
	const next = withKind(step.context, target);
	addEdge(step.context, {
		from: step.fromId,
		to: addSymbol(step.context, next),
		kind: "calls",
		confidence,
		evidence: { path: step.from.module.path, line: step.call.line },
		note,
	});
	return { followed: true, next };
}

/** `instance.method()` where the instance's class is known: a model's `save`, a serializer's `save`, or a method the project writes. */
function followOnInstance(step: Step, info: ClassInfo, method: string): Outcome {
	const { context, fromId, call } = step;
	const evidence = { path: step.from.module.path, line: call.line };
	if (isModel(context, info)) {
		const to = addModel(context, info);
		if (method === "save" || method === "delete") {
			addEdge(context, { from: fromId, to, kind: "writes", confidence: "verified", evidence });
			return { followed: true };
		}
		if (method === "refresh_from_db") {
			addEdge(context, { from: fromId, to, kind: "reads", confidence: "verified", evidence });
			return { followed: true };
		}
	}
	const model = method === "save" ? serializerModel(context, info) : null;
	if (model) {
		addEdge(context, {
			from: fromId,
			to: addModel(context, model),
			kind: "writes",
			confidence: "inferred",
			evidence,
			note: `${info.cls.name}.save() creates or updates its Meta.model; which of the two depends on the data at run time.`,
		});
		return { followed: true };
	}
	return callOn(step, methodOf(context, info, method));
}

function followTaskStart(step: Step): Outcome {
	const { context, call, from, fromId } = step;
	const task = lookup(context.world, from.module, call.chain.slice(0, -1).join("."));
	if (task.kind !== "function" || task.rest.length > 0) return LEFT_OUT;
	const special = context.specials.get(`${task.module.path}#${task.fn.name}`);
	if (special?.kind !== "job") return LEFT_OUT;
	addEdge(context, {
		from: fromId,
		to: addSymbol(context, special),
		kind: "triggers",
		confidence: "inferred",
		evidence: { path: from.module.path, line: call.line },
		note: `${methodNameOf(call.chain)}() queues the task for a worker; it runs later, outside this request.`,
	});
	return { followed: true, next: special };
}

function followModelAccess(step: Step, access: NonNullable<ReturnType<typeof modelAccess>>): Outcome {
	const { context, from, fromId, call } = step;
	const evidence = { path: from.module.path, line: call.line };
	const to = addModel(context, access.info);
	if (access.writes) addEdge(context, { from: fromId, to, kind: "writes", confidence: "verified", evidence });
	if (access.alsoReads) addEdge(context, { from: fromId, to, kind: "reads", confidence: "verified", evidence });
	return { followed: true };
}

function followCall(step: Step): Outcome {
	const { context, from, call } = step;
	const { chain } = call;
	const [head] = chain;

	if (head === "self" || head === "cls") return callOn(step, calleeOf(context, from, chain));
	if (isBound(from.fn, head)) {
		const info = chain.length === 2 ? typeOfName(context, from, head) : null;
		return info ? followOnInstance(step, info, chain[1]) : LEFT_OUT;
	}
	if (chain.length === 3 && chain[1] === "()") {
		const info = classNamed(context, from.module, head);
		return info ? followOnInstance(step, info, chain[2]) : LEFT_OUT;
	}
	const access = modelAccess(context, from.module, chain);
	if (access) return followModelAccess(step, access);
	if (chain.length > 1 && TASK_CALLS.has(methodNameOf(chain))) {
		const started = followTaskStart(step);
		if (started.followed) return started;
	}
	return callOn(step, calleeOf(context, from, chain));
}

/** `queryset = Model.objects.all()` reads that model; `serializer_class` points at the model its serializer declares. */
function followViewData(context: Run, seed: Callable, fromId: string) {
	if (!seed.owner) return;
	const chain = classLineage(context.world, { module: seed.module, cls: seed.owner }).chain;
	const queryset = chain.map((info) => ({ info, value: info.cls.attributes.queryset })).find((entry) => entry.value);
	if (queryset?.value?.kind === "call" && queryset.value.callee.kind === "name") {
		const access = modelAccess(context, queryset.info.module, queryset.value.callee.name.split("."));
		if (access)
			addEdge(context, {
				from: fromId,
				to: addModel(context, access.info),
				kind: "reads",
				confidence: "verified",
				evidence: { path: queryset.info.module.path, line: queryset.value.line },
			});
	}
	const declared = chain
		.map((info) => ({ info, value: info.cls.attributes.serializer_class }))
		.find((entry) => entry.value);
	if (declared?.value?.kind !== "name") return;
	const serializer = classNamed(context, declared.info.module, declared.value.name);
	const model = serializer ? serializerModel(context, serializer) : null;
	if (serializer && model)
		addEdge(context, {
			from: fromId,
			to: addModel(context, model),
			kind: "references",
			confidence: "inferred",
			evidence: { path: declared.info.module.path, line: declared.info.cls.line },
			note: `serializer_class ${serializer.cls.name} declares Meta.model ${model.cls.name}.`,
		});
}

function isTask(module: PyModule, decorator: PyDecorator) {
	const last = lastSegment(decorator.name);
	if (last === "shared_task") return true;
	if (last !== "task" || !decorator.name.includes(".")) return false;
	const head = decorator.name.split(".")[0];
	const imported = module.facts.imports.find((entry) => entry.local === head);
	return Boolean(
		imported?.module.includes("celery") || module.facts.imports.some((i) => i.module.startsWith("celery")),
	);
}

/** Celery tasks and signal receivers, found by their decorators. A receiver is also tied to the model it listens to. */
function findSpecials(context: ChainContext) {
	const specials = new Map<string, Callable>();
	const signals: { receiver: Callable; decorator: PyDecorator; module: PyModule }[] = [];
	for (const module of context.world.modules.values())
		for (const fn of module.facts.functions) {
			const task = fn.decorators.find((decorator) => isTask(module, decorator));
			const receiver = fn.decorators.find((decorator) => lastSegment(decorator.name) === "receiver");
			if (task) {
				const callable: Callable = {
					module,
					owner: null,
					fn,
					kind: "job",
					summary: `Celery task, declared at ${module.path}:${task.line}. It runs in a worker once something queues it.`,
				};
				specials.set(`${module.path}#${fn.name}`, callable);
			} else if (receiver) {
				const callable: Callable = {
					module,
					owner: null,
					fn,
					kind: "event_handler",
					summary: `Signal receiver, declared at ${module.path}:${receiver.line}. Django calls it when the signal is sent.`,
				};
				specials.set(`${module.path}#${fn.name}`, callable);
				signals.push({ receiver: callable, decorator: receiver, module });
			}
		}
	return { specials, signals };
}

function signalNames(arg: PyExpr | undefined): string[] {
	if (arg?.kind === "name") return [lastSegment(arg.name)];
	return arg?.kind === "list" ? arg.items.flatMap(signalNames) : [];
}

function linkSignals(run: Run, signals: ReturnType<typeof findSpecials>["signals"]) {
	for (const { receiver, decorator, module } of signals) {
		const sender = decorator.kwargs.sender;
		const info = sender?.kind === "name" ? classNamed(run, module, sender.name) : null;
		if (!info || !isModel(run, info)) continue;
		const names = signalNames(decorator.args[0]);
		addEdge(run, {
			from: addModel(run, info),
			to: addSymbol(run, receiver),
			kind: "triggers",
			confidence: "inferred",
			evidence: { path: module.path, line: decorator.line },
			note: `${names.join(", ") || "A signal"} is sent for ${info.cls.name}; Django calls the receiver at run time, so which saves reach it isn't read from the code.`,
		});
	}
}

/**
 * Follows what each handler calls: project functions reached by name through
 * imports, `self.` methods, `Class.method` and `Class().method` calls, methods
 * on a local or parameter whose class is certain, and the models read or written
 * through `Model.objects`, `instance.save()` and serializers. Celery tasks and
 * signal receivers are followed too, tied to what starts them as inferred. A
 * call on a value whose type isn't known stays out of the graph and is counted,
 * never guessed. Returns that count.
 */
export function followChains(context: ChainContext, handlers: Callable[]) {
	const { specials, signals } = findSpecials(context);
	const run: Run = { ...context, specials };
	linkSignals(run, signals);
	const names = new Set(
		[...context.world.modules.values()].flatMap(({ facts }) => [
			...facts.functions.map((fn) => fn.name),
			...facts.classes.flatMap((cls) => cls.methods.map((method) => method.name)),
		]),
	);
	const handlerSet = new Set(handlers);
	const seen = new Set<string>();
	const queue = [...handlers, ...specials.values()];
	let unfollowed = 0;
	for (let current = queue.pop(); current; current = queue.pop()) {
		const fromId = addSymbol(run, current);
		if (seen.has(fromId)) continue;
		seen.add(fromId);
		if (handlerSet.has(current)) followViewData(run, current, fromId);
		for (const call of current.fn?.calls ?? []) {
			const { followed, next } = followCall({ context: run, from: current, fromId, call });
			if (next) queue.push(next);
			else if (!followed && names.has(methodNameOf(call.chain))) unfollowed++;
		}
	}
	return unfollowed;
}
