import { Link2, Menu, UserPlus } from "lucide-react";
import { useState } from "react";
import { useLocation } from "react-router";
import { BoardHeaderStats, useBoard } from "../features/board";
import { NotificationBellPopover } from "../features/notifications";
import {
	canEditWorkspaceSettings,
	copyInviteLink,
	useSettingsModal,
} from "../features/settings";
import { StarButton } from "../features/starred";
import PresenceBar from "../shared/PresenceBar";
import { usePresence } from "../shared/PresenceContext";
import { useShowToast } from "../shared/ToastContext";
import { useWorkspace } from "../shared/WorkspaceContext";
import PageIdentity from "./PageIdentity";
import { usePageHeaderSlot } from "./pageHeaderSlot";
import { NAV_ITEMS } from "./sidebar";

const NEUTRAL_TINT = "bg-subtle text-label";

/** Exact-or-child match, so `/boardwalk` does not resolve to Board. */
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
	const { claimed, setSlot } = usePageHeaderSlot();
	const { openSettings } = useSettingsModal();
	const showToast = useShowToast();
	const [copying, setCopying] = useState(false);

	async function handleCopyLink() {
		if (activeWorkspaceId == null) return;
		if (copying) return;
		setCopying(true);
		try {
			const { created } = await copyInviteLink(activeWorkspaceId);
			showToast(
				created ? "Invite link created and copied" : "Invite link copied",
				"success",
			);
		} catch {
			showToast("Couldn't copy the invite link. Try again.", "error");
		} finally {
			setCopying(false);
		}
	}

	const activeItem = NAV_ITEMS.find((item) => matchesRoute(pathname, item.to));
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
						label="board"
						size="header"
					/>
				)}
				<NotificationBellPopover />
				<PresenceBar users={presence} self={user} />
				{canInvite && (
					<button
						type="button"
						disabled={copying}
						onClick={() => void handleCopyLink()}
						className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-pill border border-line px-3 text-sm font-semibold text-label hover:bg-contrast focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
					>
						<Link2 size={15} aria-hidden />
						Copy invite link
					</button>
				)}
				{canInvite && (
					<button
						type="button"
						aria-haspopup="dialog"
						onClick={() => openSettings("workspace", { focusInvite: true })}
						className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-pill bg-action px-3 text-sm font-semibold text-on-action shadow-sm hover:bg-action-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
					>
						<UserPlus size={15} aria-hidden />
						Invite
					</button>
				)}
			</div>
		</header>
	);
}
