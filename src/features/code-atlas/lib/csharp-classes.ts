import type { ClassFacts, MethodFacts } from "./csharp-syntax";

export interface Member extends MethodFacts {
	path: string;
}

/** A class with its partial parts joined, so attributes on one part and methods on another meet. */
export interface Merged extends Omit<ClassFacts, "methods"> {
	methods: Member[];
}

export interface ClassIndex {
	all: Merged[];
	byName: Map<string, Merged[]>;
	/** The one class with this simple name, or null when there's none or the name is shared. */
	unique: (name: string) => Merged | null;
	/** Every method with its class and a stable id, overloads numbered in source order. */
	methods: Map<Member, { cls: Merged; id: string }>;
}

const MAX_INHERITANCE = 5;

/** Only `partial` parts of a class join; two classes that merely share a name stay apart and are ambiguous to call. */
function mergeParts(parts: ClassFacts[]): Merged[] {
	const merged: Merged[] = [];
	let partial: Merged | undefined;
	for (const part of parts) {
		const members = part.methods.map((method): Member => ({ ...method, path: part.path }));
		if (!part.modifiers.includes("partial")) {
			merged.push({ ...part, methods: members });
		} else if (partial) {
			partial.attributes.push(...part.attributes);
			partial.bases.push(...part.bases);
			partial.methods.push(...members);
			partial.members.push(...part.members);
			partial.dbSets.push(...part.dbSets);
			partial.cronSchedules.push(...part.cronSchedules);
			partial.modifiers.push(...part.modifiers);
		} else {
			partial = {
				...part,
				methods: members,
				attributes: [...part.attributes],
				bases: [...part.bases],
				members: [...part.members],
				dbSets: [...part.dbSets],
				cronSchedules: [...part.cronSchedules],
				modifiers: [...part.modifiers],
			};
			merged.push(partial);
		}
	}
	return merged;
}

function numberMethods(all: Merged[]) {
	const issued = new Map<string, number>();
	const methods = new Map<Member, { cls: Merged; id: string }>();
	for (const cls of all)
		for (const method of cls.methods) {
			const base = `sym:${method.path}#${cls.name}.${method.name}`;
			const count = (issued.get(base) ?? 0) + 1;
			issued.set(base, count);
			methods.set(method, { cls, id: count === 1 ? base : `${base}#${count}` });
		}
	return methods;
}

export function indexClasses(parts: ClassFacts[]): ClassIndex {
	const grouped = new Map<string, ClassFacts[]>();
	for (const part of parts) grouped.set(part.name, [...(grouped.get(part.name) ?? []), part]);
	const byName = new Map([...grouped].map(([name, group]) => [name, mergeParts(group)] as const));
	const all = [...byName.values()].flat();
	return {
		all,
		byName,
		unique: (name) => {
			const found = byName.get(name);
			return found?.length === 1 ? found[0] : null;
		},
		methods: numberMethods(all),
	};
}

/** The class and the project classes it derives from, nearest first. */
export function lineage(index: ClassIndex, start: Merged) {
	const chain = [start];
	for (let hops = 0; hops < MAX_INHERITANCE; hops++) {
		const next = chain
			.at(-1)
			?.bases.map((base) => index.unique(base))
			.find((candidate) => candidate && !chain.includes(candidate));
		if (!next) break;
		chain.push(next);
	}
	return chain;
}
