import { useEffect, useState } from "react";

import type { ChatHost, ConversationSummary as Row } from "@/shared/lib/agents/chat/contract";

type Listing = { pages: number; rows: Row[]; more: boolean; error: boolean; loading: boolean };
const initial: Listing = { pages: 0, rows: [], more: false, error: false, loading: true };

export function useConversations(
	host: ChatHost,
	paths: readonly string[],
	search: string,
	archived: boolean,
	inbox: boolean,
	projectPath: string,
	conversationId: string | null,
) {
	const scope = JSON.stringify([paths, search, archived, inbox]);
	const [result, setResult] = useState<{ scope: string; lists: Map<string, Listing> }>({ scope, lists: new Map() });
	const [depth, setDepth] = useState(new Map<string, number>());
	const [revision, setRevision] = useState(0);
	const refresh = () => setRevision((n) => n + 1);
	const [current, setCurrent] = useState<Row>();
	const [missing, setMissing] = useState<string>();
	useEffect(() => {
		let timer: ReturnType<typeof setTimeout> | undefined;
		const unsubscribe = host.onConversationsChanged(() => {
			clearTimeout(timer);
			timer = setTimeout(refresh, 300);
		});
		return () => {
			clearTimeout(timer);
			unsubscribe();
		};
	}, [host]);
	useEffect(() => {
		let stale = false;
		const [projects] = JSON.parse(scope) as [string[]];
		function update(path: string, patch: Partial<Listing>) {
			if (stale) return;
			setResult((prev) => {
				const lists = new Map(prev.scope === scope ? prev.lists : undefined);
				lists.set(path, { ...initial, ...lists.get(path), ...patch });
				return { scope, lists };
			});
		}
		async function read(path: string, filter: string, archive: boolean, visible: boolean, seek: boolean) {
			const rows = new Map<string, Row>();
			const cursors = new Set<string>();
			let cursor: string | undefined;
			let found = false;
			let pages = 0;
			try {
				do {
					const page = await host.listConversations({
						projectPath: path,
						search: filter || undefined,
						archived: archive,
						cursor,
					});
					if (stale) return;
					for (const row of page.conversations) {
						if (row.projectPath !== path) continue;
						rows.set(row.id, row);
						if (
							conversationId &&
							path === projectPath &&
							(row.id === conversationId || row.previousId === conversationId)
						) {
							found = true;
							setCurrent(row);
						}
					}
					pages++;
					cursor = page.nextCursor;
					if (inbox || !cursor) break;
					if (cursors.has(cursor)) {
						cursor = undefined;
						break;
					}
					cursors.add(cursor);
				} while (cursors.size < (depth.get(scope + path) ?? 1) || (seek && !found));
				if (visible) update(path, { pages, rows: [...rows.values()], loading: false, error: false, more: !!cursor });
			} catch {
				if (visible) update(path, { error: true, loading: false });
			}
			return found;
		}
		for (const path of projects) {
			update(path, { loading: true, error: false });
			const wanted = !!conversationId && projectPath === path;
			const seek = !inbox && wanted;
			const visible = read(path, search, archived, true, seek && !search);
			if (wanted) {
				void (async () => {
					if (seek && search) {
						if (await read(path, "", archived, false, true)) return;
					} else if (await visible) return;
					const found = seek && !stale && (await read(path, "", !archived, false, true));
					if (!found && !stale) setMissing(conversationId);
				})();
			}
		}
		return () => {
			stale = true;
		};
	}, [host, scope, search, archived, inbox, depth, revision, projectPath, conversationId]);
	const lists = result.scope === scope ? result.lists : new Map<string, Listing>();
	return {
		lists,
		refresh,
		missing: missing === conversationId,
		selected:
			current?.projectPath === projectPath &&
			paths.includes(projectPath) &&
			(current.id === conversationId || current.previousId === conversationId)
				? current
				: undefined,
		loadMore: (path: string) => setDepth((prev) => new Map(prev).set(scope + path, (lists.get(path)?.pages ?? 1) + 1)),
	};
}
