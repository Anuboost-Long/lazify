import { useEffect, useRef, useState } from "react";

import type { CollectionDoc, DocGap, DocState } from "@/shared/lib/api-studio/docs/types";
import { inTurn } from "@/shared/lib/in-turn";

import { reportNotSaved } from "./project-store";
import { readSaved } from "./read-saved";

const SAVE_DELAY_MS = 700;
const oneAtATime = inTurn();

type DocChange = (doc: CollectionDoc) => CollectionDoc;

export function useCollectionDoc(projectPath: string, collectionId: string | null) {
	const [state, setState] = useState<DocState | null>(null);
	const [loading, setLoading] = useState(false);
	const [saving, setSaving] = useState(false);
	const [savedAt, setSavedAt] = useState<number | null>(null);
	/** The document with every edit in it, and the edits no save has carried yet. */
	const latest = useRef<CollectionDoc | null>(null);
	const unsaved = useRef<DocChange[]>([]);
	const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

	const show = (next: DocState | null) => {
		latest.current = next?.doc ?? null;
		setState(next);
	};

	const send = () => {
		const doc = latest.current;
		const carried = unsaved.current;

		if (!projectPath || !doc) return;

		unsaved.current = [];
		setSaving(true);

		void oneAtATime(() => globalThis.lazify.saveCollectionDoc(projectPath, doc))
			.then((next) => {
				/** An answer older than the last edit brings its questions, not its text. */
				if (next) show(latest.current && latest.current !== doc ? { ...next, doc: latest.current } : next);
				setSavedAt(Date.now());
			})
			.catch(() => {
				unsaved.current = [...carried, ...unsaved.current];
				reportNotSaved();
			})
			.finally(() => setSaving(false));
	};

	const stopTimer = () => {
		if (timer.current) clearTimeout(timer.current);

		timer.current = null;
	};

	const saveSoon = () => {
		stopTimer();
		timer.current = setTimeout(() => {
			timer.current = null;
			send();
		}, SAVE_DELAY_MS);
	};

	/** Settles once everything typed so far has been written. */
	const flush = () => {
		stopTimer();

		if (unsaved.current.length > 0) send();

		return oneAtATime(async () => undefined);
	};

	const load = () => {
		if (!projectPath || !collectionId) return;

		setLoading(true);
		void oneAtATime(() => readSaved(() => globalThis.lazify.readCollectionDoc(projectPath, collectionId)))
			.then((next) => {
				if (!next) return show(null);

				show({ ...next, doc: unsaved.current.reduce((doc, change) => change(doc), next.doc) });
				if (unsaved.current.length > 0) saveSoon();
			})
			.catch(() => undefined)
			.finally(() => setLoading(false));
	};

	useEffect(() => {
		show(null);
		setSavedAt(null);
		load();
	}, [projectPath, collectionId]);

	useEffect(
		() => () => {
			void flush();
		},
		[],
	);

	const update = (change: DocChange) => {
		if (!latest.current) return;

		const doc = change(latest.current);

		latest.current = doc;
		unsaved.current = [...unsaved.current, change];
		setState((current) => current && { ...current, doc });
		saveSoon();
	};

	return {
		doc: state?.doc ?? null,
		gaps: (state?.gaps ?? []) as DocGap[],
		loading,
		saving,
		savedAt,
		update,
		saveNow: flush,
		/** Edits not saved yet are put onto what is read, and saved with it. */
		reload: () => {
			stopTimer();
			load();
		},
	};
}

export type CollectionDocApi = ReturnType<typeof useCollectionDoc>;
