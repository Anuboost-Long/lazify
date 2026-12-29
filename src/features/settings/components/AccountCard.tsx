import clsx from "clsx";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { AccountNameForm } from "@/features/agents/components/accounts/AccountNameForm";
import { translation } from "@/i18n/translation";
import { DEFAULT_ACCOUNT_ID } from "@/shared/lib/agents/accounts-store";
import { IconButton } from "@/shared/ui/IconButton";
import { LabelButton } from "@/shared/ui/LabelButton";
import { ConfirmModal } from "@/shared/ui/modal/ConfirmModal";

import { AccountAgentRow, type AccountAgent } from "./AccountAgentRow";
import { SETTINGS_ACTION } from "./settings-layout";

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

export function AccountCard({
	id,
	label,
	inUse,
	otherLabels,
	agents,
	usageReady,
	onUse,
	onRename,
	onRemove,
}: Readonly<{
	id: string;
	label: string;
	inUse: boolean;
	otherLabels: readonly string[];
	agents: readonly AccountAgent[];
	usageReady: boolean;
	onUse: () => void;
	onRename: (label: string) => Promise<void>;
	onRemove: () => Promise<void>;
}>) {
	const { t } = useTranslation();
	const [renaming, setRenaming] = useState(false);
	const [confirmingRemove, setConfirmingRemove] = useState(false);
	const named = id !== DEFAULT_ACCOUNT_ID;

	return (
		<section aria-label={label} className="py-4">
			<div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
				{renaming ? (
					<div className="w-full">
						<AccountNameForm
							initial={label}
							submitLabel={translation.GlobalTerm.Save}
							otherLabels={otherLabels}
							onSubmit={async (name) => {
								await onRename(name);
								setRenaming(false);
							}}
							onCancel={() => setRenaming(false)}
						/>
					</div>
				) : (
					<h3 title={label} className="max-w-full truncate text-base font-semibold text-text">
						{label}
					</h3>
				)}

				{inUse ? <p className="text-xs text-accent">{t(translation.Agents.AccountInUse)}</p> : null}

				{renaming ? null : (
					<div className="ml-auto flex max-w-full flex-wrap items-center gap-1">
						{inUse ? null : (
							<LabelButton label={translation.Agents.AccountUse} className={SETTINGS_ACTION} onClick={onUse} />
						)}
						{named ? (
							<>
								<IconButton
									icon="edit"
									className="size-9"
									title={t(translation.GlobalTerm.Rename)}
									aria-label={t(translation.Agents.AccountRename, { name: label })}
									onClick={() => setRenaming(true)}
								/>
								<IconButton
									icon="trash"
									title={t(translation.GlobalTerm.Remove)}
									aria-label={t(translation.Agents.AccountRemove, { name: label })}
									onClick={() => setConfirmingRemove(true)}
									className="size-9 hover:text-error"
								/>
							</>
						) : null}
					</div>
				)}
			</div>

			<div className="min-w-0">
				<div className="divide-y divide-border">
					{agents.map((agent) => (
						<AccountAgentRow key={agent.agentId} agent={agent} usageReady={usageReady} />
					))}
				</div>

				<details className="text-xs text-muted">
					<summary className={clsx("cursor-pointer py-1", FOCUS)}>{t(translation.Agents.AccountFolders)}</summary>
					<dl className="mt-1 flex flex-col gap-1">
						{agents.map((agent) => (
							<div key={agent.agentId} className="flex gap-3">
								<dt className="w-14 shrink-0">{agent.label}</dt>
								<dd className="min-w-0 break-all font-mono text-text">{agent.folder}</dd>
							</div>
						))}
					</dl>
				</details>
			</div>
			<ConfirmModal
				open={confirmingRemove}
				destructive
				title={t(translation.Agents.AccountRemove, { name: label })}
				description={t(translation.Agents.AccountRemoveConfirm, { name: label })}
				confirmLabel={t(translation.GlobalTerm.Remove)}
				onConfirm={() => {
					setConfirmingRemove(false);
					void onRemove();
				}}
				onCancel={() => setConfirmingRemove(false)}
			/>
		</section>
	);
}
