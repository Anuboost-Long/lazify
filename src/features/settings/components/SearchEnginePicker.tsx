import { useBrowserSettings } from "@/shared/hooks/use-browser-settings";
import { SEARCH_ENGINES } from "@/shared/lib/search-engines";

import { SearchEngineCard } from "./SearchEngineCard";
import { SETTINGS_PANEL } from "./settings-layout";

export function SearchEnginePicker() {
	const { searchEngine, setSearchEngine } = useBrowserSettings();

	return (
		<div className={SETTINGS_PANEL}>
			{SEARCH_ENGINES.map((engine) => (
				<SearchEngineCard
					key={engine.id}
					engine={engine}
					selected={engine.id === searchEngine}
					onSelect={() => setSearchEngine(engine.id)}
				/>
			))}
		</div>
	);
}
