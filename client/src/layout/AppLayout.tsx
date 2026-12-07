import { Bell, ChevronRight, Menu, SquareKanban, UserPlus } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, Outlet, useLocation } from "react-router";
import { BoardHeaderStats, useBoard } from "../features/board";
import { parseMyWorkDetailState } from "../features/my-work";
import {
	NotificationsProvider,
	useNotificationsContext,
} from "../features/notifications";
import { canEditWorkspaceSettings } from "../features/settings";
import { AutoErrorListener } from "../shared/AutoErrorListener";
import { FloatingChatButton } from "../shared/FloatingChatButton";
import PresenceBar from "../shared/PresenceBar";
import { usePresence } from "../shared/PresenceContext";
import Toast from "../shared/Toast";
import { useToastState } from "../shared/ToastContext";
import { formatTitle, getFaviconLink } from "../shared/title";
import { useWorkspace } from "../shared/WorkspaceContext";
import FocusIndicator from "./FocusIndicator";
import Sidebar, { MobileNav, NAV_ITEMS, WorkspaceOverlays } from "./sidebar";
import { useSidebarMode } from "./sidebar/useSidebarMode";

const SIDEBAR_COLLAPSED_KEY = "camel.sidebar.collapsed";

function AppBoardStats() {
	const { columns } = useBoard();
	return <BoardHeaderStats columns={columns} />;
}

function BoardInboxLink() {
	const { unreadCount, loading } = useNotificationsContext();
	const hasUnread = !loading && unreadCount > 0;

	return (
		<Link
			to="/inbox"
			aria-label={
				hasUnread ? `Inbox, ${unreadCount} unread notifications` : "Inbox"
			}
			title="Inbox"
			className="relative inline-flex size-9 shrink-0 items-center justify-center rounded-md text-neutral-700 hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
		>
			<Bell size={18} aria-hidden />
			{hasUnread && (
				<span
					aria-hidden
					className="absolute top-0 right-0 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent-600 px-0.5 text-[10px] font-semibold text-white"
				>
					{unreadCount > 9 ? "9+" : unreadCount}
				</span>
			)}
		</Link>
	);
}

function ToastHost() {
	const toast = useToastState();
	if (!toast) return null;
	return <Toast message={toast.message} type={toast.type} />;
}

export default function AppLayout() {
	const { activeWorkspace, user, settings } = useWorkspace();
	const { presence } = usePresence();
	const [mode, setMode] = useSidebarMode();
	const [collapsed, setCollapsed] = useState(
		() => localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "1",
	);
	const [mobileNavOpen, setMobileNavOpen] = useState(false);
	const location = useLocation();

	const onBoard =
		location.pathname === "/board" || location.pathname.startsWith("/board/");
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

	const activeItem = NAV_ITEMS.find((item) =>
		location.pathname.startsWith(item.to),
	);
	const PageIcon = activeItem?.icon ?? SquareKanban;
	const pageTitle = activeItem?.label ?? "Board";

	// Focus mode takes the whole window: no sidebar, header, or chat button.
	// A screen whose job is to hold attention on one task cannot also show the
	// rest of the app. FocusPage carries its own exit (button + Escape).
	if (onFocus) {
		return (
			<NotificationsProvider>
				<div className="h-dvh overflow-auto">
					{/* Kept: without it a user with no workspace selected gets a
					    blank screen and no picker, since the sidebar is gone. */}
					<WorkspaceOverlays />
					<Outlet />
					<ToastHost />
					<AutoErrorListener />
				</div>
			</NotificationsProvider>
		);
	}

	return (
		<NotificationsProvider>
			<div className="flex h-dvh min-h-0 overflow-hidden bg-canvas">
				<WorkspaceOverlays />
				<Sidebar
					collapsed={collapsed}
					onToggle={() => setCollapsed((c) => !c)}
					mode={mode}
					onModeChange={setMode}
				/>
				<MobileNav
					open={mobileNavOpen}
					onClose={() => setMobileNavOpen(false)}
					mode={mode}
					onModeChange={setMode}
				/>

				<div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-white md:my-3 md:mr-3 md:rounded-xl md:shadow-md">
					<header
						className={`flex shrink-0 items-center justify-between gap-3 border-b border-neutral-200 px-4 md:px-6 ${
							onBoard ? "min-h-24 flex-wrap py-3" : "h-14"
						}`}
					>
						<div className="flex min-w-0 items-center gap-3">
							<button
								onClick={() => setMobileNavOpen(true)}
								aria-label="Open menu"
								className="rounded-md p-2 text-neutral-700 hover:bg-neutral-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 md:hidden"
							>
								<Menu size={20} aria-hidden />
							</button>
							{onBoard ? (
								<div className="flex min-w-0 items-center gap-3">
									<span className="grid size-11 shrink-0 place-items-center rounded-md bg-cat-peach-200 text-cat-peach-700">
										<SquareKanban size={22} aria-hidden />
									</span>
									<div className="min-w-0">
										{activeWorkspace && (
											<nav
												aria-label="Breadcrumb"
												className="flex min-w-0 items-center gap-1 text-sm text-neutral-600"
											>
												<span className="truncate">{activeWorkspace.name}</span>
												<ChevronRight
													size={12}
													className="shrink-0"
													aria-hidden
												/>
												<span className="sr-only" aria-current="page">
													Board
												</span>
											</nav>
										)}
										<h1 className="text-xl font-bold text-ink md:text-2xl">
											Board
										</h1>
									</div>
								</div>
							) : (
								<span className="flex items-center gap-1.5 text-sm font-medium text-neutral-700">
									<PageIcon
										size={15}
										className="text-neutral-400"
										aria-hidden
									/>
									{pageTitle}
								</span>
							)}
						</div>

						<div
							className={
								onBoard
									? "ml-auto flex min-w-0 flex-wrap items-center justify-end gap-2 md:gap-3"
									: "flex items-center gap-3"
							}
						>
							{onBoard ? (
								<div className="flex min-w-0 items-center gap-2 md:gap-3">
									<AppBoardStats />
									<BoardInboxLink />
								</div>
							) : (
								<FocusIndicator />
							)}
							<PresenceBar users={presence} self={user} />
							{onBoard &&
								activeWorkspace &&
								canEditWorkspaceSettings(activeWorkspace.role) && (
									<Link
										to="/settings#invite-member"
										className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full bg-ink px-3 text-sm font-semibold text-white shadow-sm hover:bg-neutral-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
									>
										<UserPlus size={15} aria-hidden />
										Invite
									</Link>
								)}
						</div>
					</header>

					<main
						className={`min-h-0 flex-1 ${onChat ? "flex flex-col overflow-hidden" : "overflow-auto overscroll-y-contain"}`}
					>
						<Outlet />
					</main>
				</div>

				<ToastHost />
				{!onChat && !myWorkDetailOpen && <FloatingChatButton />}
				<AutoErrorListener />
			</div>
		</NotificationsProvider>
	);
}
