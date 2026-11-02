import { translation } from "@/i18n/translation";

import type { HttpRequestInfo } from "../../lib/atlas-graph";

const T = translation.CodeAtlas;

type Translate = (key: string, options?: Record<string, unknown>) => string;

/** Where a request goes, in words: the env variable it comes from, the literal host, or that the code names none. */
export function hostLabel(base: HttpRequestInfo["base"], t: Translate) {
	if (!base) return t(T.HostNone);
	return "env" in base ? t(T.HostEnv, { name: base.env }) : base.literal;
}
