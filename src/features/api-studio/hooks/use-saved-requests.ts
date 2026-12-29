import { useEffect, useReducer, useRef, useState } from "react";

import { isExpired } from "@/shared/lib/api-studio/request-store";
import { inTurn } from "@/shared/lib/in-turn";

import type { ProjectRequests, RequestStorage, SavedExample, SavedRequest } from "../types";
import { reportNotSaved } from "./project-store";
import { readSaved } from "./read-saved";

export interface SavedRequestStore {
	loadedAt: number;
	location: RequestStorage | null;
	asking: boolean;
	saved: (requestId: string) => SavedRequest | undefined;
	examples: (requestId: string) => SavedExample[];
	readBody: (bodyFile: string) => Promise<string>;
	persist: (requestId: string, request: SavedRequest) => void;
	forget: (requestId: string) => void;
	forgetExample: (requestId: string, exampleId: string) => void;
	choose: (next: RequestStorage) => void;
	ask: () => void;
	dismiss: () => void;
}

/** Held per project, outside the page, so an answer that comes late still finds its own project's requests. */
const known = new Map<string, ProjectRequests>();
/** Requests changed before their project's stored ones were read. */
const unread = new Map<string, Set<string>>();
const oneAtATime = inTurn();

const requestsOf = (projectPath: string) => known.get(projectPath) ?? {};

/** Without a response the cleanup has deleted, or is about to: saving it again would bring it back. */
function savedRequest(projectPath: string, routeId: string): SavedRequest | undefined {
	const request = requestsOf(projectPath)[routeId];

	return request?.response && isExpired(request.response) ? { ...request, response: null } : request;
}

function write(projectPath: string, routeId: string) {
	const request = savedRequest(projectPath, routeId);

	void oneAtATime(() =>
		request
			? globalThis.lazify.saveApiRequest(projectPath, routeId, request)
			: globalThis.lazify.forgetApiRequest(projectPath, routeId),
	).catch(reportNotSaved);
}

function hold(projectPath: string, routeId: string, request: SavedRequest | null) {
	const { [routeId]: dropped, ...others } = requestsOf(projectPath);
	const early = unread.get(projectPath);

	known.set(projectPath, request ? { ...others, [routeId]: request } : others);

	if (early) early.add(routeId);
	else if (projectPath) write(projectPath, routeId);
}

/** A request changed before the stored ones were read keeps what was stored beside it. */
function adopt(projectPath: string, stored: ProjectRequests) {
	const requests = { ...stored };
	const early = unread.get(projectPath) ?? new Set();

	for (const routeId of early) {
		const changed = requestsOf(projectPath)[routeId];

		if (changed) {
			requests[routeId] = {
				...changed,
				response: changed.response ?? stored[routeId]?.response ?? null,
				examples: [...(stored[routeId]?.examples ?? []), ...changed.examples],
			};
		} else delete requests[routeId];
	}

	unread.delete(projectPath);
	known.set(projectPath, requests);
	for (const routeId of early) write(projectPath, routeId);
}

export function useSavedRequests(projectPath: string): SavedRequestStore {
	const [loadedAt, setLoadedAt] = useState(0);
	/** The store lives outside React; this is only how a write asks for a re-render. */
	const [, markChanged] = useReducer((count: number) => count + 1, 0);
	const [location, setLocation] = useState<RequestStorage | null>(null);
	const [asking, setAsking] = useState(false);
	const asked = useRef(false);
	const openProjectPath = useRef(projectPath);

	useEffect(() => {
		openProjectPath.current = projectPath;
		known.set(projectPath, {});
		asked.current = false;
		setLoadedAt(0);
		setLocation(null);
		setAsking(false);

		if (!projectPath) return;

		if (!unread.has(projectPath)) unread.set(projectPath, new Set());

		void oneAtATime(() => readSaved(() => globalThis.lazify.readApiRequests(projectPath)))
			.then((store) => {
				adopt(projectPath, store.requests);

				if (openProjectPath.current !== projectPath) return;

				setLocation(store.location);
				setLoadedAt(Date.now());
			})
			.catch(() => undefined);
	}, [projectPath]);

	return {
		loadedAt,
		location,
		asking,
		saved: (routeId: string) => savedRequest(projectPath, routeId),
		examples: (routeId: string) => requestsOf(projectPath)[routeId]?.examples ?? [],
		readBody: (bodyFile: string) => globalThis.lazify.readApiResponseBody(projectPath, bodyFile),
		persist: (routeId: string, request: SavedRequest) => {
			hold(projectPath, routeId, request);
			markChanged();

			if (!projectPath || openProjectPath.current !== projectPath) return;

			if (!location && !asked.current) {
				asked.current = true;
				setAsking(true);
			}
		},
		forgetExample: (routeId: string, exampleId: string) => {
			const held = requestsOf(projectPath)[routeId];

			if (!held) return;

			hold(projectPath, routeId, {
				...held,
				examples: held.examples.filter((example) => example.id !== exampleId),
			});
			markChanged();
		},
		forget: (routeId: string) => {
			if (requestsOf(projectPath)[routeId]) hold(projectPath, routeId, null);
		},
		choose: (next: RequestStorage) => {
			setAsking(false);
			setLocation(next);

			if (!projectPath) return;

			void oneAtATime(() => globalThis.lazify.setApiRequestStorage(projectPath, next)).catch(() => {
				reportNotSaved();
				if (openProjectPath.current === projectPath) setLocation(location);
			});
		},
		ask: () => setAsking(true),
		dismiss: () => setAsking(false),
	};
}
