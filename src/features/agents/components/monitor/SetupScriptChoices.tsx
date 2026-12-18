import { useState } from "react";
import { useTranslation } from "react-i18next";

import { translation } from "@/i18n/translation";
import { groupScriptsByApp, splitScriptKey } from "@/shared/lib/environment/sub-projects";
import { CaptionText } from "@/shared/typography";
import { ScriptAppTabs } from "@/shared/ui/ScriptAppTabs";

import { SetupChoiceRow } from "./SetupChoiceRow";

interface SetupScriptChoicesProps {
	scripts: Record<string, string> | null;
	visibleScripts: [string, string][];
	isSearching: boolean;
	onPickScript: (scriptName: string) => void;
}

export function SetupScriptChoices({
	scripts,
	visibleScripts,
	isSearching,
	onPickScript,
}: Readonly<SetupScriptChoicesProps>) {
	const { t } = useTranslation();
	const [selectedFolder, setSelectedFolder] = useState("");

	if (scripts === null) {
		return (
			<CaptionText tone="muted" className="px-6">
				{t(translation.GlobalTerm.Loading)}
			</CaptionText>
		);
	}

	if (Object.keys(scripts).length === 0) {
		return (
			<CaptionText tone="muted" className="px-6">
				{t(translation.Agents.MonitorNoScripts)}
			</CaptionText>
		);
	}

	const apps = groupScriptsByApp(Object.entries(scripts));
	const splitByApp = apps.length > 1 && !isSearching;
	const selectedApp = apps.find((app) => app.folder === selectedFolder) ?? apps[0];
	const shown = splitByApp ? selectedApp.entries : visibleScripts;

	return (
		<div className="flex flex-col gap-2 px-6">
			{splitByApp && (
				<div className="overflow-hidden rounded-xl border border-border">
					<ScriptAppTabs apps={apps} selectedFolder={selectedApp.folder} onSelect={setSelectedFolder} />
				</div>
			)}
			{shown.map(([key, command]) => {
				const { folder, name } = splitScriptKey(key);

				return (
					<SetupChoiceRow
						key={key}
						icon="play"
						title={name}
						subtitle={folder && !splitByApp ? `${folder} · ${command}` : command}
						mono
						onClick={() => onPickScript(key)}
					/>
				);
			})}
		</div>
	);
}
