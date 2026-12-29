import { appDataPath, readTextFile, writeTextFile } from "@/platform/folders";
import { inTurn } from "@/shared/lib/in-turn";

import type { FormatMode, FormatterDefaults, FormatterSettings } from "./types";

/**
 * How the formatter behaves, and what it falls back to.
 *
 * Manual until the user says otherwise: rewriting files nobody asked to have
 * rewritten is the one thing this feature must not do by surprise.
 */

export const DEFAULT_FORMATTER_DEFAULTS: FormatterDefaults = {
	printWidth: 100,
	tabWidth: 2,
	useTabs: false,
	semi: true,
	singleQuote: false,
	trailingComma: "none",
	bracketSpacing: true,
	endOfLine: "lf",
};

const DEFAULTS: FormatterSettings = {
	mode: "manual",
	organizeImports: true,
	defaults: { ...DEFAULT_FORMATTER_DEFAULTS },
};

async function storeFilePath(): Promise<string> {
	return `${await appDataPath()}/code-formatter.json`;
}

/** Prettier refuses every file when a width isn't a whole number from 0 up. */
function widthOr(value: unknown, fallback: number): number {
	return Number.isInteger(value) && (value as number) >= 0 ? (value as number) : fallback;
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
	return allowed.includes(value as T) ? (value as T) : fallback;
}

function normalized(parsed: Partial<FormatterSettings>): FormatterSettings {
	const defaults: Partial<FormatterDefaults> = parsed.defaults ?? {};

	return {
		mode: oneOf(parsed.mode, ["auto", "manual"] as const, DEFAULTS.mode),
		organizeImports: parsed.organizeImports !== false,
		defaults: {
			printWidth: widthOr(defaults.printWidth, DEFAULT_FORMATTER_DEFAULTS.printWidth),
			tabWidth: widthOr(defaults.tabWidth, DEFAULT_FORMATTER_DEFAULTS.tabWidth),
			useTabs: defaults.useTabs === true,
			semi: defaults.semi !== false,
			singleQuote: defaults.singleQuote === true,
			trailingComma: oneOf(
				defaults.trailingComma,
				["none", "es5", "all"] as const,
				DEFAULT_FORMATTER_DEFAULTS.trailingComma,
			),
			bracketSpacing: defaults.bracketSpacing !== false,
			endOfLine: oneOf(defaults.endOfLine, ["lf", "crlf", "auto"] as const, DEFAULT_FORMATTER_DEFAULTS.endOfLine),
		},
	};
}

function settingsFrom(text: string | null): FormatterSettings {
	try {
		return normalized(JSON.parse(text ?? ""));
	} catch {
		return {
			mode: DEFAULTS.mode,
			organizeImports: DEFAULTS.organizeImports,
			defaults: { ...DEFAULT_FORMATTER_DEFAULTS },
		};
	}
}

const readStored = async () => settingsFrom(await readTextFile(await storeFilePath()));

export const getFormatterSettings = (): Promise<FormatterSettings> => readStored().catch(() => settingsFrom(null));

const oneChangeAtATime = inTurn();

function update(change: (settings: FormatterSettings) => FormatterSettings): Promise<FormatterSettings> {
	return oneChangeAtATime(async () => {
		const settings = change(await readStored());
		await writeTextFile(await storeFilePath(), `${JSON.stringify(settings, null, 2)}\n`);

		return settings;
	});
}

export async function setFormatterMode(mode: FormatMode): Promise<FormatterSettings> {
	return update((settings) => ({ ...settings, mode }));
}

export async function setOrganizeImports(organizeImports: boolean): Promise<FormatterSettings> {
	return update((settings) => ({ ...settings, organizeImports }));
}

export async function setFormatterDefaults(defaults: Partial<FormatterDefaults>): Promise<FormatterSettings> {
	return update((settings) => normalized({ ...settings, defaults: { ...settings.defaults, ...defaults } }));
}
