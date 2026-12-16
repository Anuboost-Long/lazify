/** Default retains the original provider budget key. */
export function usageKey({ agentId, accountId }: { agentId: string; accountId?: string }): string {
	return accountId ? `${agentId}:${accountId}` : agentId;
}
