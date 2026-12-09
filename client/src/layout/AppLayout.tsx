import { useCallback, useEffect, useState } from "react";
import { Outlet, useLocation } from "react-router";
import { parseMyWorkDetailState } from "../features/my-work";
import { NotificationsProvider } from "../features/notifications";
import { GlobalSearch } from "../features/search";
import { AutoErrorListener } from "../shared/AutoErrorListener";
import { FloatingChatButton } from "../shared/FloatingChatButton";
import Toast from "../shared/Toast";
import { useToastState } from "../shared/ToastContext";
import { formatTitle, getFaviconLink } from "../shared/title";
import { useWorkspace } from "../shared/WorkspaceContext";
import AppHeader from "./AppHeader";
import { PageHeaderSlotProvider } from "./pageHeaderSlot";
import Sidebar, { MobileNav, WorkspaceOverlays } from "./sidebar";
import { useSidebarMode } from "./sidebar/useSidebarMode";

const SIDEBAR_COLLAPSED_KEY = "camel.sidebar.collapsed";

function ToastHost() {
	const toast = useToastState();
	if (!toast) return null;
	return <Toast message={toast.message} type={toast.type} />;
}

export default function AppLayout() {
	const { settings } = useWorkspace();
	const [mode, setMode] = useSidebarMode();
	const [collapsed, setCollapsed] = useState(
		() => localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "1",
	);
	const [mobileNavOpen, setMobileNavOpen] = useState(false);
	const closeMobileNav = useCallback(() => setMobileNavOpen(false), []);
	const location = useLocation();

	const onSettings = location.pathname.startsWith("/settings");
	const onChat = location.pathname.startsWith("/chat");
	const onFocus = location.pathname.startsWith("/focus");
	const myWorkDetailOpen =
		location.pathname === "/my-work" &&
		parseMyWorkDetailState(location.search) !== null;

	useEffect(() => {
		localStorage.setItem(SIDEBAR_COLLAPSED_KEY, collapsed ? "1" : "0");
	}, [collapsed]);

	useEffect(() => {
		// Spec Story 5: the Settings page tab reads "Settings — <board>";
		// every other route uses the default "<board> — Kanban".
		document.title = onSettings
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
	}, [settings.boardName, settings.logoPath, onSettings]);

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
					<ToastHost />
					<AutoErrorListener />
				</div>
			</NotificationsProvider>
		);
	}

	return (
		<NotificationsProvider>
			<div data-app-ui className="flex h-dvh min-h-0 overflow-hidden bg-canvas">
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

				<div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-white md:my-3 md:mr-3 md:rounded-xl md:shadow-md">
					<PageHeaderSlotProvider>
						<AppHeader onOpenMenu={() => setMobileNavOpen(true)} />

						<main
							className={`min-h-0 flex-1 ${onChat ? "flex flex-col overflow-hidden" : "overflow-auto overscroll-y-contain"}`}
						>
							<Outlet />
						</main>
					</PageHeaderSlotProvider>
				</div>

				<ToastHost />
				{!onChat && !myWorkDetailOpen && <FloatingChatButton />}
				<AutoErrorListener />
			</div>
		</NotificationsProvider>
	);
}
