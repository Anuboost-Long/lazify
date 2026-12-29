import { Fragment, useState, type ReactNode } from "react";

import { useHighlightedLines } from "@/shared/ui/code/CodeText";
import { languageIdOf, PLAIN_LANGUAGE } from "@/shared/ui/code/highlighter/languages";
import { IconButton } from "@/shared/ui/IconButton";

import { useLabels } from "./labels";

export function Copy({ text }: Readonly<{ text: string }>) {
	const l = useLabels();
	const [result, set] = useState("");
	return (
		<>
			<IconButton
				icon="copy"
				title={l.copy}
				onClick={async () => {
					try {
						await navigator.clipboard.writeText(text);
						set(l.copied);
					} catch {
						set(l.failed);
					}
					setTimeout(() => set(""), 1800);
				}}
			/>
			{result && <span role="status">{result}</span>}
		</>
	);
}

function CodeBlock({ code, info }: Readonly<{ code: string; info: string }>) {
	const l = useLabels();
	const name = info.split(/\s+/)[0].toLowerCase();
	const extension = languageIdOf("snippet." + name);
	const language =
		typeof extension !== "string" || Object.hasOwn(Object.prototype, name)
			? PLAIN_LANGUAGE
			: extension === PLAIN_LANGUAGE
				? name || PLAIN_LANGUAGE
				: extension;
	const lines = useHighlightedLines(code, language);
	return (
		<div className="overflow-hidden rounded-xl border border-border">
			<div className="flex items-center justify-between gap-2 border-b border-border bg-soft/50 px-3 py-1.5 text-xs text-muted">
				{info || l.plainText}
				<Copy text={code} />
			</div>
			<pre tabIndex={0} className="overflow-auto p-3 font-mono text-[13px]/5">
				<code>
					{lines.map((line, index) => (
						<Fragment key={index}>
							{index > 0 && "\n"}
							{line}
						</Fragment>
					))}
				</code>
			</pre>
		</div>
	);
}

function inline(line: string) {
	return line.split(/(`[^`\n]+`|!?\[[^\]\n]*\]\([^()\s]+\)|\*\*[^*]+\*\*)/g).map((part, i) => {
		if (i % 2 === 0) return part;
		if (part.startsWith("`"))
			return (
				<code className="rounded bg-soft px-1 font-mono text-[13px]" key={i}>
					{part.slice(1, -1)}
				</code>
			);
		if (part.startsWith("**")) return <strong key={i}>{part.slice(2, -2)}</strong>;
		if (part.startsWith("!")) return part.slice(2, part.indexOf("]"));
		const url = part.slice(part.indexOf("](") + 2, -1);
		if (!/^https?:\/\//i.test(url) || !URL.canParse(url)) return part;
		return (
			<a
				key={i}
				href={url}
				title={url}
				className="text-accent underline"
				onClick={(e) => {
					e.preventDefault();
					void globalThis.lazify.openExternalUrl(url).catch(() => undefined);
				}}
				onAuxClick={(e) => e.preventDefault()}
			>
				{part.slice(1, part.indexOf("]"))}
			</a>
		);
	});
}
const cells = (line: string) =>
	line
		.trim()
		.replace(/^\||\|$/g, "")
		.split("|")
		.map((c) => c.trim());
const list = /^\s*([-*+]|\d+\.)\s+/;
const fence = /^(\s*)(`{3,}(?=[^`]*$)|~{3,})(.*)$/;
export function Markdown({ text }: Readonly<{ text: string }>) {
	const lines = text.split(/\r?\n/);
	const nodes: ReactNode[] = [];
	const table = (i: number) =>
		lines[i]?.includes("|") && lines[i + 1]?.includes("|") && cells(lines[i + 1]).every((c) => /^:?-{3,}:?$/.test(c));
	for (let i = 0; i < lines.length;) {
		const key = i,
			line = lines[i++];
		if (!line.trim()) continue;
		const [, indent, mark, info] = fence.exec(line) ?? [];
		if (mark) {
			const start = i;
			const closes = (row: string) => row.startsWith(mark) && !row.replaceAll(mark[0], "");
			while (i < lines.length && !closes(lines[i].trim())) i++;
			if (i === lines.length) {
				nodes.push(
					<pre key={key} className="whitespace-pre-wrap">
						{lines.slice(key).join("\n")}
					</pre>,
				);
				break;
			}
			const code = lines
				.slice(start, i++)
				.map((row) => (row.startsWith(indent) ? row.slice(indent.length) : row.trimStart()))
				.join("\n");
			nodes.push(<CodeBlock key={key} info={info.trim()} code={code} />);
		} else if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
			nodes.push(<hr key={key} className="border-border" />);
		} else if (/^>/.test(line)) {
			while (i < lines.length && /^>/.test(lines[i])) i++;
			nodes.push(
				<blockquote key={key} className="whitespace-pre-wrap border-l-2 border-border pl-4 text-muted">
					{inline(
						lines
							.slice(key, i)
							.map((row) => row.replace(/^> ?/, ""))
							.join("\n"),
					)}
				</blockquote>,
			);
		} else if (table(key)) {
			i++;
			const rows = [];
			while (i < lines.length && lines[i].includes("|")) rows.push(cells(lines[i++]));
			nodes.push(
				<div key={key} tabIndex={0} className="overflow-auto rounded-xl border border-border">
					<table className="w-full text-left [&_td]:border-t [&_td]:border-border [&_td]:p-2 [&_th]:p-2 [&_th]:font-semibold">
						<thead className="bg-soft/60">
							<tr>
								{cells(line).map((c, j) => (
									<th key={j}>{inline(c)}</th>
								))}
							</tr>
						</thead>
						<tbody>
							{rows.map((r, j) => (
								<tr key={j}>
									{r.map((c, k) => (
										<td key={k}>{inline(c)}</td>
									))}
								</tr>
							))}
						</tbody>
					</table>
				</div>,
			);
		} else if (list.test(line)) {
			const Tag = /^\s*\d/.test(line) ? "ol" : "ul";
			const rows = [line];
			while (i < lines.length && list.test(lines[i]) && /^\s*\d/.test(lines[i]) === (Tag === "ol"))
				rows.push(lines[i++]);
			nodes.push(
				<Tag
					key={key}
					start={Tag === "ol" ? Number.parseInt(line, 10) : undefined}
					className={Tag === "ol" ? "list-decimal space-y-1.5 pl-5" : "list-disc space-y-1.5 pl-5"}
				>
					{rows.map((r, j) => (
						<li key={j}>{inline(r.replace(list, ""))}</li>
					))}
				</Tag>,
			);
		} else if (/^#{1,6} /.test(line)) {
			const Tag = ("h" + line.indexOf(" ")) as "h1";
			nodes.push(
				<Tag
					key={key}
					className={
						"font-semibold not-first:pt-2 " +
						(Tag === "h1" ? "text-xl" : line.startsWith("## ") ? "text-lg" : "text-base")
					}
				>
					{inline(line.slice(line.indexOf(" ") + 1))}
				</Tag>,
			);
		} else {
			while (
				i < lines.length &&
				lines[i].trim() &&
				!list.test(lines[i]) &&
				!/^(?:>|\s*(?:-{3,}|\*{3,}|_{3,})\s*$)/.test(lines[i]) &&
				!/^#{1,6} /.test(lines[i]) &&
				!fence.test(lines[i]) &&
				!table(i)
			)
				i++;
			nodes.push(
				<p className="whitespace-pre-wrap" key={key}>
					{inline(lines.slice(key, i).join("\n"))}
				</p>,
			);
		}
	}
	return <div className="min-w-0 max-w-[72ch] space-y-3 text-[14px] leading-[1.65]">{nodes}</div>;
}
