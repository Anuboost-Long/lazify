const STORAGE_KEY = "lazify-code-atlas-ui";

/**
 * The blueprint-first presentation (`docs/features/code-atlas-blueprint-pivot.md`) is the default.
 * `localStorage.setItem("lazify-code-atlas-ui", "legacy")` and a reload bring back the city and
 * cutaway building, as a rollback. It is read once per page load and has no visible toggle.
 */
export const blueprintFirst = () => globalThis.localStorage?.getItem(STORAGE_KEY) !== "legacy";
