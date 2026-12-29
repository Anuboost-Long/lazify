import { useEffect, useSyncExternalStore } from "react";

import { translation } from "@/i18n/translation";
import { inTurn } from "@/shared/lib/in-turn";
import { reportFailure } from "@/shared/ui/toast/failure-toast";

import { readSaved } from "./read-saved";

type Write<T> = (value: T) => Promise<T | void>;

interface Change<T> {
	apply: (value: T) => T;
	write: Write<T>;
}

interface Known<T> {
	value: T;
	loadedAt: number;
}

export function reportNotSaved() {
	reportFailure(translation.GlobalTerm.NotSaved, translation.GlobalTerm.NotSavedDesc);
}

/**
 * What each project keeps, held outside the page: a change that lands after the
 * page moved to another project still goes to the project it was made in. A
 * change made before the stored value was read is applied to it, never over it.
 */
export function projectStore<T>(empty: T, read: (projectPath: string) => Promise<T>) {
	const nothing: Known<T> = { value: empty, loadedAt: 0 };
	const known = new Map<string, Known<T>>();
	const unread = new Map<string, Change<T>[]>();
	const listeners = new Set<() => void>();
	const oneAtATime = inTurn();

	const stateOf = (projectPath: string) => known.get(projectPath) ?? nothing;

	const hold = (projectPath: string, value: T, loadedAt = stateOf(projectPath).loadedAt) => {
		known.set(projectPath, { value, loadedAt });
		for (const listener of listeners) listener();
	};

	const save = (projectPath: string, value: T, write: Write<T>) => {
		void oneAtATime(() => write(value))
			.then((stored) => {
				if (stored && stateOf(projectPath).value === value) hold(projectPath, stored);
			})
			.catch(reportNotSaved);
	};

	const load = (projectPath: string) => {
		hold(projectPath, empty, 0);
		if (!projectPath) return;

		if (!unread.has(projectPath)) unread.set(projectPath, []);

		void oneAtATime(() => readSaved(() => read(projectPath)))
			.then((stored) => {
				const early = unread.get(projectPath) ?? [];
				const value = early.reduce((current, change) => change.apply(current), stored);
				const last = early.at(-1);

				unread.delete(projectPath);
				hold(projectPath, value, Date.now());
				if (last) save(projectPath, value, last.write);
			})
			.catch(() => undefined);
	};

	const change = (projectPath: string, apply: Change<T>["apply"], write: Write<T>) => {
		const value = apply(stateOf(projectPath).value);
		const early = unread.get(projectPath);

		hold(projectPath, value);

		if (early) early.push({ apply, write });
		else if (projectPath) save(projectPath, value, write);
	};

	const subscribe = (listener: () => void) => {
		listeners.add(listener);

		return () => {
			listeners.delete(listener);
		};
	};

	return {
		valueOf: (projectPath: string) => stateOf(projectPath).value,
		change,
		useProject: (projectPath: string) => {
			useEffect(() => load(projectPath), [projectPath]);

			return useSyncExternalStore(subscribe, () => stateOf(projectPath));
		},
	};
}
