import clsx from "clsx";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";

import type { SavedExample } from "../types";
import { RowMenuButton, useRowMenu } from "./RowMenuButton";

interface ExampleRowProps {
	example: SavedExample;
	open: boolean;
	onOpen: () => void;
	onRemove: () => void;
}

export function ExampleRow({ example, open, onOpen, onRemove }: Readonly<ExampleRowProps>) {
	const { t } = useTranslation();
	const [menuAt, setMenuAt] = useRowMenu();

	return (
		<li
			onContextMenu={(event) => {
				event.preventDefault();
				setMenuAt({ x: event.clientX, y: event.clientY });
			}}
			className={clsx(
				"group/example flex items-center gap-1 rounded-md px-1 py-1",
				open ? "bg-accent/8" : "hover:bg-text/3",
			)}
		>
			<button
				type="button"
				title={[example.name, example.statusText, new Date(example.receivedAt).toLocaleString()].join("\n")}
				onClick={onOpen}
				className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
			>
				{example.name.startsWith(String(example.status)) ? null : (
					<span aria-hidden className="font-mono text-[11px] font-semibold text-text">
						{example.status}
					</span>
				)}
				<span className={clsx("truncate text-[11px]", open ? "text-accent" : "text-muted")}>{example.name}</span>
			</button>

			<RowMenuButton
				label={example.name}
				openAt={menuAt}
				onOpenAtChange={setMenuAt}
				items={[
					{
						key: "remove",
						label: t(translation.ApiStudio.RemoveExample),
						destructive: true,
						onSelect: onRemove,
					},
				]}
			/>
		</li>
	);
}
