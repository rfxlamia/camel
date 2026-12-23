import { ListTodo, Menu } from "lucide-react";

import { useLocation } from "react-router";
import { BoardHeaderStats, useBoard } from "../features/board";
import { NotificationBellPopover } from "../features/notifications";
import { canEditWorkspaceSettings, InvitePopover } from "../features/settings";
import { StarButton } from "../features/starred";
import PresenceBar from "../shared/PresenceBar";
import { usePresence } from "../shared/PresenceContext";

import { useWorkspace } from "../shared/WorkspaceContext";
import PageIdentity from "./PageIdentity";
import { usePageHeaderSlot } from "./pageHeaderSlot";
import { NAV_ITEMS } from "./sidebar";

const TRACKER_DETAIL = {
	to: "/tracker",
	label: "Tracker",
	icon: ListTodo,
	tint: "bg-cat-mint-200 text-cat-mint-700",
};

const NEUTRAL_TINT = "bg-subtle text-label";

/** Exact-or-child match, so `/boardwalk` does not resolve to Tasks. */
function matchesRoute(pathname: string, to: string) {
	return pathname === to || pathname.startsWith(`${to}/`);
}

function AppBoardStats() {
	const { columns } = useBoard();
	return <BoardHeaderStats columns={columns} />;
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
	const { claimed, leadingClaimed, setSlot } = usePageHeaderSlot();
	const activeItem = pathname.startsWith("/tracker/")
		? TRACKER_DETAIL
		: NAV_ITEMS.find((item) => matchesRoute(pathname, item.to));
	const onBoard = activeItem?.to === "/board";
	const PageIcon = activeItem?.icon;
	const canInvite =
		activeWorkspace && canEditWorkspaceSettings(activeWorkspace.role);

	return (
		<header className="flex min-h-24 shrink-0 flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3 md:px-6">
			<div className="flex min-w-0 items-center gap-3">
				<button
					type="button"
					onClick={onOpenMenu}
					aria-label="Open menu"
					aria-haspopup="dialog"
					className="grid size-11 shrink-0 place-items-center rounded-md text-label hover:bg-contrast focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus md:hidden"
				>
					<Menu size={20} aria-hidden />
				</button>
				{activeItem && PageIcon && !leadingClaimed && (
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
					/>
				)}
				<div ref={setSlot} className="contents" />
			</div>

			<div className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-2 md:gap-3">
				{onBoard && <AppBoardStats />}
				{onBoard && activeWorkspaceId != null && (
					<StarButton
						kind="board"
						targetId={activeWorkspaceId}
						label={activeItem.label}
						size="header"
					/>
				)}
				<NotificationBellPopover />
				<PresenceBar users={presence} self={user} />
				{canInvite && <InvitePopover key={activeWorkspaceId} />}
			</div>
		</header>
	);
}
