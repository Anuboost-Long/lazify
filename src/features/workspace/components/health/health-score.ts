import { translation } from "@/i18n/translation";
import type { NpmAuditResult, OutdatedPackageInfo } from "@/shared/types/lazify";

type HealthScore = "healthy" | "warning" | "critical" | "unknown";

/**
 * A package is only a problem when what is installed is behind what its own
 * range allows — that is a plain `update` away. A newer major sitting outside
 * the range is a deliberate choice, not a fault, so it never scores.
 */

/**
 * A package is only a problem when what is installed is behind what its own
 * range allows — that is a plain `update` away. A newer major sitting outside
 * the range is a deliberate choice, not a fault, so it never scores.
 */
export function isBehindRange(info: OutdatedPackageInfo) {
	return Boolean(info.current) && info.current !== info.wanted;
}

/** Found problems always count; "healthy" also needs both checks to have answered. */
export function computeScore(behindCount: number, audit: NpmAuditResult | null, checked: boolean): HealthScore {
	const counts = audit?.metadata?.vulnerabilities;

	// "Critical" means there are critical findings. Anything else that needs
	// attention — highs included — is a warning, so the headline never claims a
	// severity the list below it does not contain.
	if ((counts?.critical ?? 0) > 0) return "critical";

	const needsAttention = behindCount > 0 || (counts?.high ?? 0) > 0 || (counts?.moderate ?? 0) > 0;

	if (needsAttention) return "warning";

	return checked ? "healthy" : "unknown";
}

export const SCORE_STYLES: Record<HealthScore, string> = {
	healthy: "bg-success/10 text-success",
	warning: "bg-warning/10 text-warning",
	critical: "bg-error/10 text-error",
	unknown: "bg-text/5 text-muted",
};

export const SCORE_LABEL: Record<HealthScore, string> = {
	healthy: translation.HealthPane.ScoreHealthy,
	warning: translation.HealthPane.ScoreWarning,
	critical: translation.HealthPane.ScoreCritical,
	unknown: translation.HealthPane.ScoreUnknown,
};

// ─── Severity helpers ─────────────────────────────────────────────────────────
