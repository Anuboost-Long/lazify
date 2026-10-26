import { whenWindowShown } from "@/platform/app-window";

const INTRO_MS = 2650;

function reducesMotion() {
	return globalThis.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export const introPlayed = whenWindowShown().then(() => {
	document.getElementById("launch-screen")?.setAttribute("data-shown", "");
	return new Promise<void>((resolve) => setTimeout(resolve, reducesMotion() ? 0 : INTRO_MS));
});

export function dismissLaunchScreen() {
	void introPlayed.then(() => {
		const screen = document.getElementById("launch-screen");
		if (!screen) return;
		if (reducesMotion()) {
			screen.remove();
			return;
		}
		screen.style.pointerEvents = "none";
		screen.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, easing: "ease-out" }).onfinish = () =>
			screen.remove();
	});
}
