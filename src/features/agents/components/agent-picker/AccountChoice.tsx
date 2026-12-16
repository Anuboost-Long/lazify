import clsx from "clsx";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { DEFAULT_ACCOUNT_ID, type AgentAccount } from "@/shared/lib/agents/accounts-store";
import { CaptionText } from "@/shared/typography";

const CHIP = "rounded-full border px-3 py-1 text-sm transition-colors duration-150 active:scale-[0.98]";

export function AccountChoice() {
	const { t } = useTranslation();
	const [accounts, setAccounts] = useState<AgentAccount[]>([]);
	const [activeId, setActiveId] = useState(DEFAULT_ACCOUNT_ID);
	const [adding, setAdding] = useState(false);
	const [name, setName] = useState("");
	const nameInput = useRef<HTMLInputElement>(null);

	useEffect(() => {
		void globalThis.lazify.listAgentAccounts().then((stored) => {
			setAccounts(stored.accounts);
			setActiveId(stored.activeId);
		});
	}, []);

	useEffect(() => {
		if (adding) nameInput.current?.focus();
	}, [adding]);

	const choose = (accountId: string) => {
		setActiveId(accountId);
		void globalThis.lazify.setActiveAgentAccount(accountId);
	};

	const create = async () => {
		const account = await globalThis.lazify.addAgentAccount(name);
		setAccounts((current) => [...current, account]);
		setActiveId(account.id);
		setName("");
		setAdding(false);
	};

	const chips = [{ id: DEFAULT_ACCOUNT_ID, label: t(translation.Agents.AccountDefault) }, ...accounts];

	return (
		<div className="flex flex-col gap-1.5">
			<CaptionText tone="muted">{t(translation.Agents.Account)}</CaptionText>
			<div className="flex flex-wrap items-center gap-2">
				{chips.map((chip) => (
					<button
						key={chip.id}
						type="button"
						aria-pressed={chip.id === activeId}
						onClick={() => choose(chip.id)}
						className={clsx(
							CHIP,
							chip.id === activeId
								? "border-accent/50 bg-accent/10 text-text"
								: "border-border text-muted hover:border-accent/50 hover:text-text",
						)}
					>
						{chip.label}
					</button>
				))}

				{adding ? (
					<form
						className="flex items-center gap-2"
						onSubmit={(event) => {
							event.preventDefault();
							if (name.trim()) void create();
						}}
					>
						<input
							ref={nameInput}
							value={name}
							onChange={(event) => setName(event.target.value)}
							placeholder={t(translation.Agents.AccountName)}
							aria-label={t(translation.Agents.AccountName)}
							className="w-36 rounded-full border border-border bg-bg px-3 py-1 text-sm text-text"
						/>
						<button
							type="submit"
							disabled={!name.trim()}
							className={clsx(CHIP, "border-accent/50 text-accent disabled:opacity-45")}
						>
							{t(translation.Agents.AccountCreate)}
						</button>
					</form>
				) : (
					<button
						type="button"
						onClick={() => setAdding(true)}
						className={clsx(CHIP, "border-dashed border-border text-muted hover:border-accent/50 hover:text-accent")}
					>
						{t(translation.Agents.AccountAdd)}
					</button>
				)}
			</div>
		</div>
	);
}
