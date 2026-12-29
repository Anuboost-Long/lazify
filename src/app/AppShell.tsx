import clsx from "clsx";
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Outlet, useLocation, useNavigate } from "react-router-dom";

import { AgentDoneToast } from "@/features/agents/components/AgentDoneToast";
import { AssistantPill } from "@/features/agents/components/assistant/AssistantPill";
import { SwarmBridge } from "@/features/agents/components/swarm/SwarmBridge";
import { useAgentActivityRecorder } from "@/features/agents/hooks/use-agent-activity";
import { BrowserSurface } from "@/features/browser/components/BrowserSurface";
import { useFirstLaunchImport } from "@/features/migration/hooks/useFirstLaunchImport";
import { availableTools } from "@/features/tools/catalog";
import { usePinnedTools } from "@/features/tools/hooks/use-pinned-tools";
import { translation } from "@/i18n/translation";
import { useAccentColor } from "@/shared/hooks/use-accent-color";
import { useAppZoom } from "@/shared/hooks/use-app-zoom";
import { useInterfaceSettings } from "@/shared/hooks/use-interface-settings";
import { useLazifyStore } from "@/shared/hooks/use-lazify-store";
import { sortByRecentlyOpened, useRecentProjects } from "@/shared/hooks/use-recent-projects";
import { useRouteMemory } from "@/shared/hooks/use-route-memory";
import { useShortcut } from "@/shared/hooks/use-shortcuts";
import { useSetResolvedTheme, useTheme } from "@/shared/hooks/use-theme";
import { codeAtlasEnabled } from "@/shared/lib/features";
import UiIcon from "@/shared/ui/icons/UiIcon";
import { FailureToastHost } from "@/shared/ui/toast/FailureToastHost";
import { Tooltip } from "@/shared/ui/Tooltip";

import { appRoute } from "./app-routes";
import { appSidebarPages, type AppPageId } from "./app-sidebar.constant";
import { PageChromeContext } from "./components/PageChrome";
import { Sidebar } from "./components/Sidebar";

function RouteFallback() {
	return <div className="h-full w-full" aria-busy="true" />;
}

export function AppShell() {
	useFirstLaunchImport();
	const location = useLocation();
	const navigate = useNavigate();
	const { t } = useTranslation();
	const { themePreference, setThemePreference } = useTheme();
	const setResolvedTheme = useSetResolvedTheme();
	const { accentColor } = useAccentColor();
	const { compactSidebar, reduceMotion, rememberRoute } = useInterfaceSettings();
	const { remember, recall } = useRouteMemory();
	const { pinnedToolIds } = usePinnedTools();
	const [systemPrefersDark, setSystemPrefersDark] = useState(
		() => globalThis.matchMedia("(prefers-color-scheme: dark)").matches,
	);
	const [sidebarOpen, setSidebarOpen] = useState<boolean>(() => {
		const stored = globalThis.localStorage.getItem("lazify-sidebar-open");
		return stored === null ? true : stored === "true";
	});
	const { bootstrap, bindEvents, syncedWorkspaceProjects, removeMissingWorkspaceProjects, activeProjectPath } =
		useLazifyStore();
	const { recent } = useRecentProjects("agents");
	const { zoomIn, zoomOut, resetZoom } = useAppZoom();
	const sidebarCollapsed = compactSidebar || !sidebarOpen;

	// Sidebar links and their shortcuts both return to the sub-route last seen there.
	function goTo(path: string) {
		void navigate(rememberRoute ? recall(path) : path);
	}

	function toggleSidebar() {
		if (!compactSidebar) setSidebarOpen((open) => !open);
	}

	useShortcut("toggle-sidebar", toggleSidebar);
	useShortcut("new-workflow", () => navigate(appRoute.initProject));
	useShortcut("open-settings", () => navigate(appRoute.settings));
	useShortcut("go-home", () => goTo(appRoute.home));
	useShortcut("go-workspace", () => goTo(appRoute.workspace));
	useShortcut("go-agents", () => goTo(appRoute.agents));
	useShortcut("go-browser", () => goTo(appRoute.browser));
	useShortcut("go-templates", () => goTo(appRoute.templates));
	useShortcut("go-tools", () => goTo(appRoute.tools));
	useShortcut("go-atlas", () => goTo(appRoute.atlas), codeAtlasEnabled);
	useShortcut("zoom-in", zoomIn);
	useShortcut("zoom-out", zoomOut);
	useShortcut("reset-zoom", resetZoom);

	// Recorded here rather than on the agents page: an agent asks or finishes
	// while the user is wherever they happen to be, and the feed has to have it.
	useAgentActivityRecorder();

	const sysPreference = systemPrefersDark ? "dark" : "light";

	const resolvedTheme: "dark" | "light" = themePreference === "system" ? sysPreference : themePreference;

	useEffect(() => {
		void bootstrap();
		const cleanup = bindEvents();
		return cleanup;
	}, [bindEvents, bootstrap]);

	useEffect(() => {
		void removeMissingWorkspaceProjects();
		const onFocus = () => void removeMissingWorkspaceProjects();
		globalThis.addEventListener("focus", onFocus);
		return () => globalThis.removeEventListener("focus", onFocus);
	}, [removeMissingWorkspaceProjects]);

	// Track system preference changes
	useEffect(() => {
		const mq = globalThis.matchMedia("(prefers-color-scheme: dark)");
		const handler = (e: MediaQueryListEvent) => setSystemPrefersDark(e.matches);
		mq.addEventListener("change", handler);
		return () => mq.removeEventListener("change", handler);
	}, []);

	// Apply resolved theme and accent to DOM
	useEffect(() => {
		document.documentElement.dataset.theme = resolvedTheme;
		setResolvedTheme(resolvedTheme);
	}, [resolvedTheme, setResolvedTheme]);

	useEffect(() => {
		document.documentElement.dataset.accent = accentColor;
	}, [accentColor]);

	useEffect(() => {
		document.documentElement.dataset.reduceMotion = String(reduceMotion);
	}, [reduceMotion]);

	useEffect(() => {
		globalThis.localStorage.setItem("lazify-sidebar-open", String(sidebarOpen));
	}, [sidebarOpen]);

	// A page link leads back to the sub-route last seen there, so returning to
	// the workbench or a tool does not mean picking the project out again.
	useEffect(() => {
		if (rememberRoute) remember(location.pathname);
	}, [location.pathname, rememberRoute, remember]);

	// Each page fades in, as in Mneme. Only the pathname counts, so a query change
	// such as opening another file in the workbench does not blink the page.
	const content = useRef<HTMLDivElement>(null);
	const previousPath = useRef(location.pathname);
	useLayoutEffect(() => {
		const from = previousPath.current;
		previousPath.current = location.pathname;
		if (from === location.pathname || reduceMotion || globalThis.matchMedia("(prefers-reduced-motion: reduce)").matches)
			return;
		const animation = content.current?.animate([{ opacity: 0 }, { opacity: 1 }], {
			duration: 160,
			easing: "ease-out",
		});
		return () => animation?.cancel();
	}, [location.pathname, reduceMotion]);

	// The pages this OS can offer. Computed here rather than beside the list so
	// it is not a module-load-time read of the preload bridge — a constant that
	// throws on import would take the whole window down with it.
	const pages = useMemo(
		() => appSidebarPages.filter((page) => !page.macOnly || globalThis.lazify.platform === "darwin"),
		[],
	);
	const pinnedTools = availableTools(globalThis.lazify.platform).filter((tool) => pinnedToolIds.includes(tool.id));

	const activePageId: AppPageId | null =
		pages.find(
			(page) =>
				location.pathname === page.path ||
				(page.id === "workspace" && location.pathname.startsWith("/workspace/project/")) ||
				(page.id === "templates" && location.pathname.startsWith(`${appRoute.templates}/`)) ||
				(page.id === "tools" && location.pathname.startsWith(`${appRoute.tools}/`)) ||
				// Legal documents are reached from Settings, so keep it highlighted.
				(page.id === "settings" && location.pathname.startsWith("/legal/")),
		)?.id ?? null;

	const activePage = location.pathname.startsWith(appRoute.initProject)
		? {
				path: appRoute.initProject,
				label: translation.Sidebar.InitProject,
				description: translation.Sidebar.InitProjectDesc,
				icon: "plus" as const,
			}
		: (pages.find((page) => page.id === activePageId) ?? pages[0]);

	// The project workbench and the agents wall both manage their own height and
	// scrolling, so they opt out of the padded, scrolling container every other
	// route uses. Terminals are the reason: they need every pixel of width a big
	// screen has, and a fixed max-width would leave them stranded mid-window.
	const browserShown = location.pathname === appRoute.browser;

	const fullBleed =
		location.pathname.startsWith("/workspace/project/") ||
		location.pathname === appRoute.agents ||
		// The home desktop places its windows against the pane itself, so it needs
		// the whole height and no max-width to place them in.
		location.pathname === appRoute.home ||
		// Code Atlas is one 3D world that fills the pane, with its own side panels.
		location.pathname === appRoute.atlas ||
		// Settings keeps its menu still and scrolls only the section beside it.
		location.pathname === appRoute.settings ||
		// Tools are workbenches: they fill the window and scroll their own panes,
		// rather than sitting as a card in a scrolling page.
		location.pathname.startsWith(`${appRoute.tools}/`);

	// Slots pages portal their breadcrumb tail and actions into.
	const [crumbSlot, setCrumbSlot] = useState<HTMLElement | null>(null);
	const [actionSlot, setActionSlot] = useState<HTMLElement | null>(null);
	const chromeSlots = useMemo(() => ({ crumb: crumbSlot, actions: actionSlot }), [crumbSlot, actionSlot]);

	return (
		<main className="flex h-screen bg-bg text-text">
			<FailureToastHost />
			<SwarmBridge projects={syncedWorkspaceProjects} />
			<AssistantPill />

			{/* min-w-0 is load-bearing: without it this flex item cannot shrink below
          its content's min-content width, so any page holding one long
          unbreakable string pushes the whole window wider than the screen. */}
			<div className="flex min-h-0 min-w-0 flex-1">
				<Sidebar
					pages={pages}
					pinnedTools={pinnedTools}
					recentProjects={sortByRecentlyOpened(syncedWorkspaceProjects, recent).filter((project) =>
						recent.includes(project.projectPath),
					)}
					openProjectPath={location.pathname === appRoute.agents ? activeProjectPath : null}
					activePath={location.pathname}
					activePage={activePageId}
					collapsed={sidebarCollapsed}
					theme={resolvedTheme}
					onStartWorkflow={() => navigate(appRoute.initProject)}
					onNavigate={goTo}
					onOpenProject={(projectPath) => navigate(`${appRoute.agents}?project=${encodeURIComponent(projectPath)}`)}
					themePreference={themePreference}
					onThemeChange={setThemePreference}
					onToggleCollapse={compactSidebar ? undefined : toggleSidebar}
				/>

				<section className="relative flex min-w-0 flex-1 flex-col">
					{/* Breadcrumb bar. One line instead of a label-over-description
              stack, and pages fill the tail and the action slot themselves —
              so this is 40px that does work rather than 56px that repeats
              the sidebar. The description rides along inline when there is
              room, and stays as the hover title when there is not. */}
					<div
						// Covered by the browser page, so it must stop taking presses: Chain
						// drags the window from a region's box, whatever is drawn over it.
						data-chain-drag-region={browserShown ? "false" : "true"}
						className={clsx("flex h-10 shrink-0 items-center gap-2", "border-b border-border bg-bg px-4")}
					>
						{/* Shown only where there is somewhere to go up to, so the bar
                stays a breadcrumb rather than growing a permanent control. */}
						{location.pathname !== activePage.path ? (
							<Tooltip content={t(translation.GlobalTerm.Back)} side="bottom">
								<button
									type="button"
									aria-label={t(translation.GlobalTerm.Back)}
									onClick={() => navigate(activePage.path)}
									className={clsx(
										"-ml-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-md",
										"text-muted transition-colors hover:bg-text/4 hover:text-accent",
									)}
								>
									<UiIcon name="arrow-left" className="h-3.5 w-3.5" />
								</button>
							</Tooltip>
						) : null}

						<UiIcon name={activePage.icon} className="h-3.5 w-3.5 shrink-0 text-accent" />

						<Tooltip content={t(activePage.description)} side="bottom">
							<button
								type="button"
								onClick={() => navigate(activePage.path)}
								className="shrink-0 truncate text-xs font-semibold text-text transition-colors hover:text-accent"
							>
								{t(activePage.label)}
							</button>
						</Tooltip>

						<div ref={setCrumbSlot} className="peer flex min-w-0 items-center gap-2" />

						{/* Says what the page is for, but only where there is room and
                only while the page has not pushed a crumb of its own — a
                breadcrumb tail is more specific than a static blurb. */}
						<span className="hidden min-w-0 truncate text-[11px] text-muted lg:peer-empty:block">
							{t(activePage.description)}
						</span>

						<div ref={setActionSlot} className="ml-auto flex shrink-0 items-center gap-2" />
					</div>

					<PageChromeContext.Provider value={chromeSlots}>
						<div
							ref={content}
							className={clsx("relative min-h-0 flex-1", fullBleed ? "overflow-hidden" : "overflow-y-auto")}
						>
							<div
								className={clsx(
									"mx-auto w-full",
									fullBleed ? "h-full max-w-none p-4" : "max-w-[1560px] px-6 py-6 lg:px-8",
								)}
							>
								<Suspense fallback={<RouteFallback />}>
									<Outlet />
								</Suspense>
							</div>
						</div>
					</PageChromeContext.Provider>

					{/* Mounted by the shell, not by its route: leaving the page moves
              this aside instead of unmounting it, so a video or a track keeps
              playing while the user works elsewhere. It covers the content
              area — including the breadcrumb bar, which a browser does not
              need — whenever the browser page is the one being shown. */}
					<BrowserSurface visible={browserShown} />

					{/* Shell-level so a turn that ends while the user is on another page
              still announces itself, and can take them back to the tab. */}
					<AgentDoneToast />
				</section>
			</div>
		</main>
	);
}
