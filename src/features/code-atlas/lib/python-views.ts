import type { EndpointInfo } from "./atlas-graph";
import { lookup, type PyModule, type PyWorld } from "./python-modules";
import type { PyClass, PyDecorator, PyExpr, PyFunction } from "./python-syntax";

export interface ClassInfo {
	module: PyModule;
	cls: PyClass;
}

/** A class and the project classes it derives from, nearest first, with the names of bases that aren't project code. */
export interface Lineage {
	chain: ClassInfo[];
	externals: string[];
}

/** Where a verb or action is answered: the class, and the method when the class writes one (a generic view's own is inherited). */
export interface Answer {
	info: ClassInfo;
	method?: PyFunction;
}

export interface ExtraAction {
	method: PyFunction;
	info: ClassInfo;
	detail: boolean;
	verbs: string[];
	urlPath: string;
	permissions: PyExpr | undefined;
}

const MAX_CLASSES = 12;
export const HTTP_VERBS = ["get", "post", "put", "patch", "delete"];

/** What each generic DRF base class answers without the project writing a method. */
const VERBS_OF_BASE: Record<string, string[]> = {
	ListAPIView: ["get"],
	CreateAPIView: ["post"],
	RetrieveAPIView: ["get"],
	DestroyAPIView: ["delete"],
	UpdateAPIView: ["put", "patch"],
	ListCreateAPIView: ["get", "post"],
	RetrieveUpdateAPIView: ["get", "put", "patch"],
	RetrieveDestroyAPIView: ["get", "delete"],
	RetrieveUpdateDestroyAPIView: ["get", "put", "patch", "delete"],
};

export const ACTION_NAMES = ["list", "create", "retrieve", "update", "partial_update", "destroy"];
const ACTIONS_OF_BASE: Record<string, string[]> = {
	ModelViewSet: ACTION_NAMES,
	ReadOnlyModelViewSet: ["list", "retrieve"],
	ListModelMixin: ["list"],
	CreateModelMixin: ["create"],
	RetrieveModelMixin: ["retrieve"],
	UpdateModelMixin: ["update", "partial_update"],
	DestroyModelMixin: ["destroy"],
};

/** Django's own class-based views: they answer GET and POST by their own rules, and DRF's default permissions don't apply to them. */
const DJANGO_VIEW_BASES: Record<string, string[]> = {
	TemplateView: ["get"],
	ListView: ["get"],
	DetailView: ["get"],
	RedirectView: ["get"],
	CreateView: ["get", "post"],
	UpdateView: ["get", "post"],
	DeleteView: ["get", "post"],
	FormView: ["get", "post"],
};
const SIGN_IN_MIXINS = new Set(["LoginRequiredMixin", "PermissionRequiredMixin", "UserPassesTestMixin"]);

const lastSegment = (name: string) => name.slice(name.lastIndexOf(".") + 1);

export function lineageOf(world: PyWorld, start: ClassInfo): Lineage {
	const chain = [start];
	const externals: string[] = [];
	for (let at = 0; at < chain.length && chain.length < MAX_CLASSES; at++) {
		const current = chain[at];
		for (const base of current.cls.bases) {
			const ref = lookup(world, current.module, base);
			const found = ref.kind === "class" && ref.rest.length === 0 ? { module: ref.module, cls: ref.cls } : null;
			if (!found) externals.push(lastSegment(base));
			else if (!chain.some((known) => known.cls === found.cls)) chain.push(found);
		}
	}
	return { chain, externals };
}

/** The class that writes a method of this name, nearest first. */
function writer(chain: ClassInfo[], name: string): Answer | undefined {
	for (const info of chain) {
		const method = info.cls.methods.find((candidate) => candidate.name === name);
		if (method) return { info, method };
	}
	return undefined;
}

/** The verbs a class-based view answers: the methods it or a project base writes, plus what generic bases add. */
export function verbsOf({ chain, externals }: Lineage) {
	const answers = new Map<string, Answer>();
	for (const verb of HTTP_VERBS) {
		const found = writer(chain, verb);
		if (found) answers.set(verb, found);
	}
	for (const base of externals)
		for (const verb of VERBS_OF_BASE[base] ?? DJANGO_VIEW_BASES[base] ?? [])
			if (!answers.has(verb)) answers.set(verb, { info: chain[0] });
	return answers;
}

/** The actions a viewset answers: methods it writes with an action's name, plus what its generic bases and mixins add. */
export function actionsOf({ chain, externals }: Lineage) {
	const answers = new Map<string, Answer>();
	for (const name of ACTION_NAMES) {
		const found = writer(chain, name);
		if (found) answers.set(name, found);
	}
	for (const base of externals)
		for (const name of ACTIONS_OF_BASE[base] ?? []) if (!answers.has(name)) answers.set(name, { info: chain[0] });
	return answers;
}

const textOf = (expr: PyExpr | undefined) => (expr?.kind === "str" ? expr.value : undefined);

/** Methods marked `@action(detail=..., methods=[...], url_path=...)` on the class or a project base. */
export function extraActionsOf({ chain }: Lineage): ExtraAction[] {
	return chain.flatMap((info) =>
		info.cls.methods.flatMap((method): ExtraAction[] => {
			const decorator = method.decorators.find((candidate) => lastSegment(candidate.name) === "action");
			if (!decorator) return [];
			const methods = decorator.kwargs.methods;
			const verbs =
				methods?.kind === "list"
					? methods.items.flatMap((item) => (item.kind === "str" ? [item.value.toLowerCase()] : []))
					: ["get"];
			const detail = decorator.kwargs.detail;
			return [
				{
					method,
					info,
					detail: detail?.kind === "name" && detail.name === "True",
					verbs,
					urlPath: textOf(decorator.kwargs.url_path) ?? method.name,
					permissions: decorator.kwargs.permission_classes,
				},
			];
		}),
	);
}

/** The names in a `permission_classes` list; undefined when the value isn't a plain list. */
export function permissionNames(expr: PyExpr | undefined) {
	if (expr?.kind !== "list") return undefined;
	return expr.items.flatMap((item) => (item.kind === "name" ? [lastSegment(item.name)] : []));
}

export const isDjangoView = ({ externals }: Lineage) => externals.some((base) => base in DJANGO_VIEW_BASES);

/** A Django view asks for a sign-in only through a mixin; without one nothing in the view says either way. */
export const djangoPermissions = ({ externals }: Lineage) =>
	externals.some((base) => SIGN_IN_MIXINS.has(base)) ? ["IsAuthenticated"] : undefined;

/** The nearest `permission_classes` the view or a project base sets. */
export function classPermissions({ chain }: Lineage) {
	for (const info of chain) {
		const names = permissionNames(info.cls.attributes.permission_classes);
		if (names) return names;
	}
	return undefined;
}

export function decoratorPermissions(decorators: PyDecorator[]) {
	const found = decorators.find((decorator) => decorator.name === "permission_classes");
	return found ? permissionNames(found.args[0]) : undefined;
}

const READ_ONLY = new Set(["get", "head", "options"]);

/** What a list of permission classes means for one verb: none or `AllowAny` is open, anything else asks for a sign-in. */
export function authFor(names: string[] | undefined, verb: string): EndpointInfo["auth"] {
	if (!names) return null;
	if (names.every((name) => name === "AllowAny")) return "anonymous";
	if (names.length === 1 && names[0] === "IsAuthenticatedOrReadOnly" && READ_ONLY.has(verb)) return "anonymous";
	return "required";
}
