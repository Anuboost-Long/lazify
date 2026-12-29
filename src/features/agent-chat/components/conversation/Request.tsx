import { useState, useLayoutEffect, useRef } from "react";

import type { AgentRequest, RequestAnswer, Resolution, ConversationPort } from "@/shared/lib/agents/chat/contract";
import { TextInput } from "@/shared/ui/form/FormInput";
import { LabelButton } from "@/shared/ui/LabelButton";

import { strongButton } from "./Action";
import { useLabels } from "./labels";
import { Markdown } from "./Markdown";

type Answers = Extract<RequestAnswer, { kind: "question" }>["answers"];
export function Request({
	request: r,
	resolution,
	port,
	monitor,
	owner,
	incomplete,
}: Readonly<{
	request: AgentRequest;
	resolution?: Resolution;
	port?: ConversationPort;
	monitor?: () => void;
	owner: string;
	incomplete?: boolean;
}>) {
	const l = useLabels();
	const [answers, set] = useState<Answers>({});
	const [confirm, choose] = useState("");
	const [busy, lock] = useState(false);
	const [failed, fail] = useState(false);
	const [result, finish] = useState<Resolution>();
	const card = useRef<HTMLElement>(null);
	const outcome = resolution ?? result;
	useLayoutEffect(() => {
		card.current?.querySelectorAll("button").forEach((b) => (b.dataset.agentRisk = "write"));
	});
	async function send(answer: RequestAnswer) {
		if (!port || busy || outcome) return;
		lock(true);
		fail(false);
		try {
			finish(await port.respond(r.id, answer));
		} catch {
			fail(true);
		} finally {
			lock(false);
		}
	}
	const blocked =
		incomplete ||
		(r.kind === "approval" &&
			(!r.previewComplete || !r.detail.trim() || !r.folder.trim() || r.preview?.some((f) => f.truncated || !f.diff))) ||
		(r.kind === "plan" && !r.plan.trim());
	const interactive = port && !outcome;
	return (
		<section
			ref={card}
			tabIndex={-1}
			data-pending={outcome ? undefined : r.id}
			className="space-y-3 rounded-xl border border-border bg-soft/50 p-3 @min-[600px]:p-4 data-pending:border-l-[3px] data-pending:border-l-warning focus:outline-accent"
		>
			<h3 className="font-semibold">
				{r.kind === "terminal"
					? l["terminal-prompt"]
					: r.kind === "approval"
						? r.title
						: r.kind === "plan"
							? l.plan
							: l.waiting}
			</h3>
			<div className="mt-0.5! text-xs text-muted">{owner}</div>
			{r.kind === "approval" && (
				<>
					{!owner.startsWith(r.folder + " · ") && <div>{r.folder}</div>}
					<pre className="border-y border-border py-2.5 font-mono text-[13px] whitespace-pre-wrap">{r.detail}</pre>
					{r.reason && <p className="text-muted">{r.reason}</p>}
					{r.preview?.map((f) => (
						<div key={f.path}>
							<div className="mb-1 flex items-baseline gap-2 text-xs">
								<code className="min-w-0 flex-1">{f.path}</code>
								<span className={f.added ? "text-success" : "text-muted"}>+{f.added}</span>
								<span className={f.removed ? "text-error" : "text-muted"}>−{f.removed}</span>
							</div>
							<pre tabIndex={0} className="overflow-auto">
								{f.diff}
							</pre>
						</div>
					))}
					{interactive && (
						<div className="flex flex-wrap gap-2">
							{r.choices.map((c) => {
								if (c.kind === "wider" && !c.scopeLabel?.trim()) return null;
								return (
									<div key={c.id} className="flex flex-wrap items-center gap-2">
										<LabelButton
											className={c.kind === "once" ? strongButton : undefined}
											disabled={busy || (!!blocked && c.kind !== "deny")}
											label={confirm === c.id ? l.confirm : l[c.kind]}
											onClick={() =>
												c.kind === "wider" && confirm !== c.id
													? choose(c.id)
													: send({ kind: "approval", choiceId: c.id })
											}
										/>
										{confirm === c.id && <LabelButton label={l.cancel} disabled={busy} onClick={() => choose("")} />}
										{c.scopeLabel && <span className="text-xs text-muted">{c.scopeLabel}</span>}
									</div>
								);
							})}
						</div>
					)}
				</>
			)}
			{r.kind === "plan" && (
				<>
					<Markdown text={r.plan} />
					{interactive && (
						<div className="flex flex-wrap gap-2">
							{[false, true].map((approved) => (
								<LabelButton
									key={String(approved)}
									disabled={busy || (approved && !!blocked)}
									label={approved ? l.approve : l.deny}
									onClick={() => send({ kind: "plan", approved })}
								/>
							))}
						</div>
					)}
				</>
			)}
			{r.kind === "question" && (
				<>
					{r.questions.map((q) => {
						const a = answers[q.id] ?? { optionIds: [] };
						const update = (optionIds: string[], other?: string) =>
							set({ ...answers, [q.id]: { optionIds, ...(other ? { other } : {}) } });
						return (
							<fieldset
								key={q.id}
								disabled={!interactive || busy}
								className="min-w-0 [&>label+label]:border-t [&>label+label]:border-border [&>label+div]:mt-2"
							>
								<legend className="mb-2 font-medium">{q.text}</legend>
								{q.options.map((o) => (
									<label
										key={o.id}
										className="flex w-full items-start gap-2 px-2 py-2 any-pointer-coarse:min-h-11 has-enabled:cursor-pointer has-enabled:hover:bg-text/5 has-checked:bg-accentSoft has-focus-visible:outline-2 has-focus-visible:outline-accent"
									>
										<input
											className="mt-1 shrink-0 accent-accent"
											type={q.multiple ? "checkbox" : "radio"}
											name={r.id + ":" + q.id}
											checked={a.optionIds.includes(o.id)}
											onChange={(e) =>
												update(
													!q.multiple
														? [o.id]
														: e.target.checked
															? [...a.optionIds, o.id]
															: a.optionIds.filter((id) => id !== o.id),
													q.multiple ? a.other : undefined,
												)
											}
										/>{" "}
										<span>
											{o.label} <span className="block text-xs leading-relaxed text-muted">{o.description}</span>
										</span>
									</label>
								))}
								{(q.allowOther || !q.options.length) && (
									<TextInput
										aria-label={l.other}
										placeholder={l.other}
										value={a.other ?? ""}
										onChange={(e) => update(q.multiple ? a.optionIds : [], e.target.value)}
									/>
								)}
							</fieldset>
						);
					})}
					{interactive && (
						<LabelButton
							variant="accent"
							label={l.submit}
							disabled={
								busy ||
								!!blocked ||
								!r.questions.length ||
								r.questions.some((q) => !answers[q.id]?.optionIds.length && !answers[q.id]?.other?.trim())
							}
							onClick={() => send({ kind: "question", answers })}
						/>
					)}
				</>
			)}
			{blocked && <p className="text-warning">{l.truncated}</p>}
			{!outcome && monitor && (r.kind === "terminal" || blocked || !port) && (
				<LabelButton label={l.monitor} onClick={monitor} />
			)}
			{failed && !outcome && <div role="alert">{l.rejected}</div>}
			<div role="status">{outcome ? l[outcome] : busy ? l.sending : null}</div>
		</section>
	);
}
