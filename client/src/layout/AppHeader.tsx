import { Bell, Menu, UserPlus } from "lucide-react";
import { Link, useLocation } from "react-router";
import { BoardHeaderStats, useBoard } from "../features/board";
import { useNotificationsContext } from "../features/notifications";
import { canEditWorkspaceSettings } from "../features/settings";
import { StarButton } from "../features/starred";
import PresenceBar from "../shared/PresenceBar";
import { usePresence } from "../shared/PresenceContext";
import { useWorkspace } from "../shared/WorkspaceContext";
import FocusIndicator from "./FocusIndicator";
import PageIdentity from "./PageIdentity";
import { usePageHeaderSlot } from "./pageHeaderSlot";
import { NAV_ITEMS } from "./sidebar";

const NEUTRAL_TINT = "bg-neutral-100 text-neutral-700";

/** Exact-or-child match, so `/boardwalk` does not resolve to Board. */
function matchesRoute(pathname: string, to: string) {
	return pathname === to || pathname.startsWith(`${to}/`);
}

function AppBoardStats() {
	const { columns } = useBoard();
	return <BoardHeaderStats columns={columns} />;
}

function InboxLink({ current }: { current: boolean }) {
	const { unreadCount, loading } = useNotificationsContext();
	const hasUnread = !loading && unreadCount > 0;

	return (
		<Link
			to="/inbox"
			aria-label={
				hasUnread ? `Inbox, ${unreadCount} unread notifications` : "Inbox"
			}
			aria-current={current ? "page" : undefined}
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

/**
 * The one page header every routed view shares (camel-2.0 reference): a pastel
 * icon tile, workspace breadcrumb over a large title, then stats, inbox,
 * presence, and Invite. Pages put their own subtitle/actions below it.
 */
export default function AppHeader({ onOpenMenu }: { onOpenMenu: () => void }) {
	const { activeWorkspace, activeWorkspaceId, user } = useWorkspace();
	const { presence } = usePresence();
	const { pathname } = useLocation();
	const { claimed, setSlot } = usePageHeaderSlot();

	const activeItem = NAV_ITEMS.find((item) => matchesRoute(pathname, item.to));
	const onBoard = activeItem?.to === "/board";
	const PageIcon = activeItem?.icon;
	const canInvite =
		activeWorkspace && canEditWorkspaceSettings(activeWorkspace.role);

	return (
		<header className="flex min-h-24 shrink-0 flex-wrap items-center justify-between gap-3 border-b border-neutral-200 px-4 py-3 md:px-6">
			<div className="flex min-w-0 items-center gap-3">
				<button
					type="button"
					onClick={onOpenMenu}
					aria-label="Open menu"
					aria-haspopup="dialog"
					className="grid size-11 shrink-0 place-items-center rounded-md text-neutral-700 hover:bg-neutral-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 md:hidden"
				>
					<Menu size={20} aria-hidden />
				</button>
				{activeItem && PageIcon && (
					<span
						data-testid="page-icon-tile"
						className={`grid size-12 shrink-0 place-items-center rounded-md md:size-13 ${activeItem.tint ?? NEUTRAL_TINT}`}
					>
						<PageIcon size={24} className="md:size-[26px]" aria-hidden />
					</span>
				)}
				{activeItem && !claimed && (
					<PageIdentity
						workspaceName={activeWorkspace?.name}
						title={activeItem.label}
						actions={
							onBoard && activeWorkspaceId != null ? (
								<StarButton
									kind="board"
									targetId={activeWorkspaceId}
									label="board"
								/>
							) : undefined
						}
					/>
				)}
				<div ref={setSlot} className="contents" />
			</div>

			<div className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-2 md:gap-3">
				{onBoard ? <AppBoardStats /> : <FocusIndicator />}
				<InboxLink current={matchesRoute(pathname, "/inbox")} />
				<PresenceBar users={presence} self={user} />
				{canInvite && (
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
	);
}
