import clsx from "clsx";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { DEFAULT_ACCOUNT_ID, type AgentAccount } from "@/shared/lib/agents/accounts-store";
import { CaptionText } from "@/shared/typography";
import { ContextMenu } from "@/shared/ui/ContextMenu";
import { fieldChromeClassName } from "@/shared/ui/form/FormInput";
import { IconButton } from "@/shared/ui/IconButton";
import UiIcon from "@/shared/ui/icons/UiIcon";
import { reportFailure } from "@/shared/ui/toast/failure-toast";

import { AccountNameForm } from "../accounts/AccountNameForm";
import { monitorLabels } from "../monitor/monitor-labels";

type Editing = "rename" | "add" | null;

export function AccountChoice() {
	const { t, i18n } = useTranslation();
	const [accounts, setAccounts] = useState<AgentAccount[]>([]);
	const [activeId, setActiveId] = useState(DEFAULT_ACCOUNT_ID);
	const [editing, setEditing] = useState<Editing>(null);
	const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null);

	useEffect(() => {
		void globalThis.lazify.listAgentAccounts().then((stored) => {
			setAccounts(stored.accounts);
			setActiveId(stored.activeId);
		});
	}, []);

	const rows = [{ id: DEFAULT_ACCOUNT_ID, label: t(translation.Agents.AccountDefault) }, ...accounts];
	const active = rows.find((row) => row.id === activeId) ?? rows[0];
	const otherLabels = rows.filter((row) => editing === "add" || row.id !== active.id).map((row) => row.label);

	const choose = async (accountId: string) => {
		setActiveId(accountId);
		try {
			await globalThis.lazify.setActiveAgentAccount(accountId);
		} catch {
			const labels = monitorLabels(i18n.resolvedLanguage);
			setActiveId((current) => (current === accountId ? active.id : current));
			reportFailure(labels.saveFailed, labels.saveFailedDesc);
		}
	};

	const save = async (name: string) => {
		if (editing === "add") {
			const account = await globalThis.lazify.addAgentAccount(name);
			setAccounts((current) => [...current, account]);
			setActiveId(account.id);
		} else {
			await globalThis.lazify.renameAgentAccount(active.id, name);
			setAccounts((current) =>
				current.map((account) => (account.id === active.id ? { ...account, label: name } : account)),
			);
		}
		setEditing(null);
	};

	if (editing) {
		return (
			<AccountNameForm
				initial={editing === "rename" ? active.label : ""}
				submitLabel={editing === "add" ? translation.Agents.AccountCreate : translation.GlobalTerm.Save}
				otherLabels={otherLabels}
				onSubmit={save}
				onCancel={() => setEditing(null)}
			/>
		);
	}

	return (
		<div className="flex items-center gap-3">
			<CaptionText tone="muted">{t(translation.Agents.Account)}</CaptionText>
			<button
				type="button"
				aria-haspopup="menu"
				aria-label={`${t(translation.Agents.Account)}: ${active.label}`}
				onClick={(event) => {
					const box = event.currentTarget.getBoundingClientRect();
					setMenuAt({ x: box.left, y: box.bottom + 4 });
				}}
				className={clsx(
					"flex min-w-0 flex-1 items-center justify-between gap-2 text-left",
					fieldChromeClassName("default", "sm"),
				)}
			>
				<span title={active.label} className="truncate">
					{active.label}
				</span>
				<UiIcon name="arrow-right" className="h-3.5 w-3.5 shrink-0 rotate-90 text-muted" />
			</button>
			<ContextMenu
				position={menuAt}
				onClose={() => setMenuAt(null)}
				items={rows.map((row) => ({
					key: row.id,
					label: row.label,
					selected: row.id === active.id,
					onSelect: () => void choose(row.id),
				}))}
			/>

			{active.id === DEFAULT_ACCOUNT_ID ? null : (
				<IconButton
					icon="edit"
					title={t(translation.GlobalTerm.Rename)}
					aria-label={t(translation.Agents.AccountRename, { name: active.label })}
					onClick={() => setEditing("rename")}
				/>
			)}
			<IconButton icon="plus" aria-label={t(translation.Agents.AccountAdd)} onClick={() => setEditing("add")} />
		</div>
	);
}
