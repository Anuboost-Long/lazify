import clsx from "clsx";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { agentRunAccount } from "@/platform/agents";
import { DEFAULT_ACCOUNT_ID, listAgentAccounts, type AgentAccount } from "@/shared/lib/agents/accounts-store";
import { getClaudeUtilization } from "@/shared/lib/agents/claude-usage-api";
import { getCodexRateLimit } from "@/shared/lib/agents/codex-usage-api";
import { ContextMenu } from "@/shared/ui/ContextMenu";
import { SelectInput } from "@/shared/ui/form/SelectInput";
import { IconButton } from "@/shared/ui/IconButton";
import { LabelButton } from "@/shared/ui/LabelButton";
import { BaseModal } from "@/shared/ui/modal/BaseModal";
import { ConfirmModal } from "@/shared/ui/modal/ConfirmModal";

import { continueSession } from "./continue-session";

type Source = {
	runId: string;
	agentId: string;
	projectPath: string;
	sessionId: string;
	onOpened?: (runId: string) => void;
};
const keys = translation.Agents;

async function defaultExhausted(agent: string) {
	if (agent === "codex") {
		const usage = await getCodexRateLimit();
		return usage?.windows.some((w) => w.usedPercent >= 100) || (usage?.usedPercent ?? 0) >= 100;
	}
	const usage = await getClaudeUtilization();
	return usage?.live && [usage.fiveHour, usage.sevenDay].some((w) => (w?.utilization ?? 0) >= 100);
}

export function HandoffMenu(source: Readonly<Source>) {
	const { t } = useTranslation();
	const [position, setPosition] = useState<{ x: number; y: number } | null>(null);
	const [open, setOpen] = useState(false);
	const title = t(keys.Handoff);
	return (
		<>
			<IconButton
				icon="more"
				title={title}
				aria-label={title}
				onClick={(e) => setPosition({ x: e.clientX, y: e.clientY })}
			/>
			<ContextMenu
				position={position}
				onClose={() => setPosition(null)}
				items={[{ key: "handoff", label: title, onSelect: () => setOpen(true) }]}
			/>
			{open && <Picker {...source} close={() => setOpen(false)} />}
		</>
	);
}

function Picker({ runId, agentId, projectPath, sessionId, onOpened, close }: Readonly<Source & { close: () => void }>) {
	const { t } = useTranslation();
	const [agent, setAgent] = useState(agentId);
	const [from, setFrom] = useState("");
	const [options, setOptions] = useState<AgentAccount[]>([]);
	const [id, setId] = useState("");
	const [confirm, setConfirm] = useState(false);
	const [busy, setBusy] = useState(false);
	const [message, setMessage] = useState("");
	const target = options.find((a) => a.id === id);
	useEffect(() => {
		let active = true;
		async function load() {
			const [account, { accounts }] = await Promise.all([agentRunAccount(runId), listAgentAccounts()]);
			if (!account) throw new Error();
			const choices = accounts.filter((a) => agent !== agentId || a.id !== account);
			if (account !== DEFAULT_ACCOUNT_ID || agent !== agentId) {
				const fallback = { id: DEFAULT_ACCOUNT_ID, label: t(keys.AccountDefault) };
				if (await defaultExhausted(agent).catch(() => false)) choices.push(fallback);
				else choices.unshift(fallback);
			}
			if (!active) return;
			setFrom(account);
			setOptions(choices);
			setId(choices[0]?.id ?? "");
		}
		load().catch(() => {
			if (active) setMessage(keys.HandoffError);
		});
		return () => {
			active = false;
		};
	}, [agent, agentId, runId, t]);
	async function start() {
		setConfirm(false);
		setBusy(true);
		try {
			const continued = await continueSession({
				agentId,
				projectPath,
				sessionId,
				fromAccountId: from,
				toAgentId: agent,
				toAccountId: id,
			});
			onOpened?.(continued.runId);
			setMessage(continued.method === "brief" ? keys.HandoffBrief : keys.HandoffTranscript);
		} catch {
			setMessage(keys.HandoffError);
		} finally {
			setBusy(false);
		}
	}
	if (confirm)
		return (
			<ConfirmModal
				open
				title={t(keys.Handoff)}
				description={t(keys.HandoffConfirm, { agent, account: target?.label })}
				onConfirm={start}
				onCancel={() => setConfirm(false)}
			/>
		);
	return (
		<BaseModal
			open
			onClose={() => {
				if (!busy) close();
			}}
		>
			<div className="grid w-96 max-w-[90vw] gap-4 rounded-shell border border-border bg-soft p-5 text-sm text-text shadow-panel">
				<h2>{t(keys.Handoff)}</h2>
				{message ? (
					<p role="status" className={clsx(message === keys.HandoffError ? "text-error" : "text-success")}>
						{t(message)}
					</p>
				) : (
					<>
						<label>
							{t(keys.ChooseAgent)}
							<SelectInput
								aria-label={t(keys.ChooseAgent)}
								disabled={busy}
								value={agent}
								onChange={(next) => {
									setId("");
									setOptions([]);
									setAgent(next);
								}}
								options={[
									{ value: "claude", label: "Claude" },
									{ value: "codex", label: "Codex" },
								]}
							/>
						</label>
						<label>
							{t(keys.Account)}
							<SelectInput
								aria-label={t(keys.Account)}
								disabled={busy || !options.length}
								value={id}
								onChange={setId}
								options={options.map((a) => ({ value: a.id, label: a.label }))}
							/>
						</label>
					</>
				)}
				<div className="flex justify-end gap-2">
					<LabelButton
						label={message ? translation.GlobalTerm.Close : translation.GlobalTerm.Cancel}
						disabled={busy}
						onClick={close}
					/>
					{!message && (
						<LabelButton
							label={translation.GlobalTerm.Continue}
							loading={busy}
							disabled={!target}
							variant="accent"
							onClick={() => setConfirm(true)}
						/>
					)}
				</div>
			</div>
		</BaseModal>
	);
}
