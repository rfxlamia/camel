import {
	lazy,
	type MouseEvent,
	Suspense,
	useCallback,
	useEffect,
	useState,
} from "react";
import { Outlet, useLocation } from "react-router";
import { parseMyWorkDetailState } from "../features/my-work";
import { NotificationsProvider } from "../features/notifications";
import { GlobalSearch } from "../features/search";
import { SettingsModalProvider, useSettingsModal } from "../features/settings";
import { AutoErrorListener } from "../shared/AutoErrorListener";
import { FloatingChatButton } from "../shared/FloatingChatButton";
import { ToastHost } from "../shared/Toast";

import { openTaskKey } from "../shared/taskLink";
import { formatTitle, getFaviconLink } from "../shared/title";
import { WorkItemPromptHost } from "../shared/WorkItemPromptHost";
import { useWorkspace } from "../shared/WorkspaceContext";
import AppHeader from "./AppHeader";
import { PageHeaderSlotProvider } from "./pageHeaderSlot";
import Sidebar, { MobileNav, WorkspaceOverlays } from "./sidebar";
import { workspaceOverlayRequired } from "./sidebar/shared";
import { useSidebarMode } from "./sidebar/useSidebarMode";

const TaskDrawer = lazy(() => import("./TaskDrawer"));

const SIDEBAR_COLLAPSED_KEY = "camel.sidebar.collapsed";
const MAIN_ID = "main-content";

/** Focuses main without touching the URL hash, which some routes use. */
function skipToMain(event: MouseEvent<HTMLAnchorElement>) {
	event.preventDefault();
	document.getElementById(MAIN_ID)?.focus();
}

export default function AppLayout() {
	return (
		<SettingsModalProvider>
			<AppLayoutInner />
		</SettingsModalProvider>
	);
}

function AppLayoutInner() {
	const workspace = useWorkspace();
	const { settings } = workspace;
	const { isOpen: settingsOpen, closeSettings } = useSettingsModal();
	const overlayRequired = workspaceOverlayRequired(workspace);
	const [mode, setMode] = useSidebarMode();
	const [collapsed, setCollapsed] = useState(() => {
		try {
			return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "1";
		} catch {
			return false;
		}
	});
	const [mobileNavOpen, setMobileNavOpen] = useState(false);
	const closeMobileNav = useCallback(() => setMobileNavOpen(false), []);
	const location = useLocation();

	const onChat = location.pathname.startsWith("/chat");
	const onMessageThread = location.pathname.startsWith("/messages/");
	const onFocus = location.pathname.startsWith("/focus");
	const myWorkDetailOpen =
		location.pathname === "/my-work" &&
		parseMyWorkDetailState(location.search) !== null;

	// A workspace overlay renders under the drawer, so the drawer waits for it.
	// One that is open stays: it may hold a draft.
	const taskKey = openTaskKey(location.search);
	const [taskShown, setTaskShown] = useState(false);
	const showTask =
		taskKey !== null &&
		(taskShown || (!overlayRequired && workspace.activeWorkspaceId !== null));
	if (showTask !== taskShown) setTaskShown(showTask);

	useEffect(() => {
		try {
			localStorage.setItem(SIDEBAR_COLLAPSED_KEY, collapsed ? "1" : "0");
		} catch {
			// Keep the sidebar toggle usable for this session.
		}
	}, [collapsed]);

	// Workspace overlays (invite, picker, create) render under the modal, so
	// Settings steps aside whenever one of them has to be answered.
	useEffect(() => {
		if (overlayRequired) closeSettings();
	}, [overlayRequired, closeSettings]);

	useEffect(() => {
		// Spec Story 5: while Settings is open the tab reads
		// "Settings — <board>"; otherwise the default "<board> — Kanban".
		document.title = settingsOpen
			? `Settings — ${settings.boardName}`
			: formatTitle(settings.boardName);

		// Update favicon
		let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
		if (!link) {
			link = document.createElement("link");
			link.rel = "icon";
			document.head.appendChild(link);
		}
		link.href = getFaviconLink(settings.logoPath);
	}, [settings.boardName, settings.logoPath, settingsOpen]);

	// Focus mode takes the whole window: no sidebar, header, or chat button.
	// A screen whose job is to hold attention on one task cannot also show the
	// rest of the app. FocusPage carries its own exit (button + Escape).
	if (onFocus) {
		return (
			<NotificationsProvider>
				<div data-app-ui className="h-dvh overflow-auto">
					{/* Kept: without it a user with no workspace selected gets a
					    blank screen and no picker, since the sidebar is gone. */}
					<WorkspaceOverlays />
					<GlobalSearch />
					<Outlet />
					<WorkItemPromptHost />
					<ToastHost />
					<AutoErrorListener />
				</div>
			</NotificationsProvider>
		);
	}

	return (
		<NotificationsProvider>
			<div data-app-ui className="flex h-dvh min-h-0 overflow-hidden bg-canvas">
				<a
					href={`#${MAIN_ID}`}
					onClick={skipToMain}
					className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[70] focus:rounded-md focus:bg-surface focus:px-4 focus:py-2 focus:font-medium focus:text-ink focus:text-sm focus:shadow-md focus:outline-2 focus:outline-offset-2 focus:outline-focus"
				>
					Skip to main content
				</a>
				<WorkspaceOverlays />
				<GlobalSearch />
				<Sidebar
					collapsed={collapsed}
					onToggle={() => setCollapsed((c) => !c)}
					mode={mode}
					onModeChange={setMode}
				/>
				<MobileNav
					open={mobileNavOpen}
					onClose={closeMobileNav}
					mode={mode}
					onModeChange={setMode}
				/>

				<div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-surface md:my-3 md:mr-3 md:rounded-xl md:shadow-md">
					<PageHeaderSlotProvider>
						<AppHeader onOpenMenu={() => setMobileNavOpen(true)} />

						<main
							id={MAIN_ID}
							tabIndex={-1}
							className={`min-h-0 flex-1 focus-visible:outline-2 focus-visible:-outline-offset-2! focus-visible:outline-focus ${onChat ? "flex flex-col overflow-hidden" : "overflow-auto overscroll-y-contain"}`}
						>
							<Outlet />
						</main>
					</PageHeaderSlotProvider>
				</div>

				{showTask && (
					<Suspense fallback={null}>
						<TaskDrawer taskKey={taskKey} />
					</Suspense>
				)}
				<WorkItemPromptHost />
				{/* The drawer shows them itself: this one would be behind it. */}
				{!showTask && <ToastHost />}
				{!onChat && !onMessageThread && !myWorkDetailOpen && !settingsOpen && (
					<FloatingChatButton />
				)}
				<AutoErrorListener />
			</div>
		</NotificationsProvider>
	);
}
