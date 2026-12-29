import { useCallback, useEffect, useRef, useState } from "react";

export interface QueuedRequest {
	id: number;
	text: string;
}

export function useRequestQueue(
	busy: boolean,
	deliver: (text: string) => Promise<"sent" | "assistant-missing">,
	onUndelivered?: (text: string) => void,
) {
	const [queue, setQueue] = useState<QueuedRequest[]>([]);
	const items = useRef<QueuedRequest[]>([]);
	const busyRef = useRef(busy);
	const deliverRef = useRef(deliver);
	const nextId = useRef(0);
	busyRef.current = busy;
	deliverRef.current = deliver;
	const undeliveredRef = useRef(onUndelivered);
	undeliveredRef.current = onUndelivered;

	const publish = useCallback((next: QueuedRequest[]) => {
		items.current = next;
		setQueue(next);
	}, []);

	useEffect(() => {
		if (busy || items.current.length === 0) return;
		const [first, ...rest] = items.current;
		publish(rest);
		void deliverRef.current(first.text).then((result) => {
			if (result !== "sent") undeliveredRef.current?.(first.text);
		});
	}, [busy, queue, publish]);

	const submit = useCallback(
		async (text: string) => {
			if (!busyRef.current && items.current.length === 0) return deliverRef.current(text);
			publish([...items.current, { id: nextId.current++, text: text.trim() }]);
			return "sent" as const;
		},
		[publish],
	);

	const cancel = useCallback((id: number) => publish(items.current.filter((request) => request.id !== id)), [publish]);

	return { queue, submit, cancel };
}
