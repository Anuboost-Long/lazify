import { Provider } from "jotai";
import React from "react";
import ReactDOM from "react-dom/client";

import { startResponseCleanup } from "@/platform/api-studio";
import { lazify } from "@/platform/lazify";
import { applyStoredZoom } from "@/platform/zoom";
import { installGlobalErrorLogging } from "@/shared/lib/diagnostics/global-errors";

import { dismissLaunchScreen, introPlayed } from "./app/launch-screen";
import { initialLanguageReady } from "./i18n/i18n";
import "./styles.css";

installGlobalErrorLogging();

globalThis.lazify = lazify;

// Nothing heavy starts until the intro has played: loading the app blocks the
// main thread, which stalls the intro. Zoom would also rescale it mid-play.
await introPlayed;

await applyStoredZoom();

await initialLanguageReady;

const { default: App } = await import("./app/App");

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
	<React.StrictMode>
		<Provider>
			<App />
		</Provider>
	</React.StrictMode>,
);

// Dismisses the splash. Two frames deep because the first only tells us the
// commit is scheduled — by the second, the app has actually been painted, so
// the window that replaces the splash is never handed over empty.
requestAnimationFrame(() => {
	requestAnimationFrame(() => {
		globalThis.lazify?.signalRendererReady();
		dismissLaunchScreen();
		// The first spawn also resolves the login-shell PATH (~1s) — pay it here,
		// not when the user opens their first agent.
		void lazify.listAgents().catch(() => undefined);
		startResponseCleanup();
	});
});
