import type { Task } from "@/shared/lib/tasks/types";

const EDITABLE = ["name", "description", "requirements", "notes", "presetId", "priority", "deadline"] as const;

export type TaskFields = Pick<Task, (typeof EDITABLE)[number]>;

const same = (left: unknown, right: unknown) => JSON.stringify(left) === JSON.stringify(right);

/** The fields the user changed since `base` as they wrote them, the rest as they are now in `current`. */
export function keepEdits(edited: TaskFields, base: TaskFields, current: TaskFields): TaskFields {
	return Object.fromEntries(
		EDITABLE.map((field) => [field, same(edited[field], base[field]) ? current[field] : edited[field]]),
	) as TaskFields;
}
