import { Bell, CheckCheck } from "lucide-react";
import {
	type MouseEvent,
	type RefObject,
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { useNavigate } from "react-router";
import { buttonSecondaryClass } from "../../shared/atomClasses";
import { computePopoverPosition } from "../../shared/popoverPlacement";
import { useWorkspace } from "../../shared/WorkspaceContext";
import InboxDetailPane from "./InboxDetailPane";
import {
	type InboxFilter,
	InboxFilterTabs,
	inboxTabId,
} from "./InboxFilterTabs";
import NotificationBellList from "./NotificationBellList";
import { useNotificationsContext } from "./NotificationsContext";
import type { AppNotification } from "./notificationTypes";

const PANEL_WIDTH = 360;
const VIEWPORT_GUTTER = 8;
const PANEL_ID = "bell-filter-panel";
const TAB_PREFIX = "bell";

/** The open panel. Its state lives here, so every open starts on Semua. */
function BellDialog({
	anchorRef,
	onClose,
	onDismiss,
}: {
	anchorRef: RefObject<HTMLButtonElement>;
	/** Closes and returns focus to the bell. */
	onClose: () => void;
	/** Closes and leaves focus with whatever took over. */
	onDismiss: () => void;
}) {
	const {
		notifications,
		unreadCount,
		loading,
		loadError,
		markAsRead,
		markAllAsRead,
	} = useNotificationsContext();
	const navigate = useNavigate();
	const [filter, setFilter] = useState<InboxFilter>("all");
	const [selectedId, setSelectedId] = useState<number | null>(null);
	const [position, setPosition] = useState({ top: 0, left: 0 });
	const dialogRef = useRef<HTMLDivElement>(null);
	const headingRef = useRef<HTMLHeadingElement>(null);
	const listRef = useRef<HTMLDivElement>(null);
	const backFocusId = useRef<number | null>(null);
	const retryFocus = useRef(false);
	// Looked up in the whole snapshot, not the filtered list.
	const selected = notifications.find((n) => n.id === selectedId) ?? null;

	const select = (notification: AppNotification) => {
		setSelectedId(notification.id);
		if (!notification.sourceDeleted && notification.readAt === null) {
			void markAsRead(notification.id);
		}
	};

	// A successful retry removes the focused button; put focus back in the panel.
	useEffect(() => {
		if (loading || loadError || !retryFocus.current) return;
		retryFocus.current = false;
		if (document.activeElement !== document.body) return;
		(headingRef.current ?? listRef.current)?.focus();
	}, [loading, loadError]);

	// Never cancels the press, so the control underneath still gets its click.
	useEffect(() => {
		const handler = (event: Event) => {
			// The path, not contains(): a pressed mention option can already be gone.
			const path = event.composedPath();
			// The bell is left to its click handler; closing here would reopen.
			const own = [dialogRef.current, anchorRef.current];
			if (own.some((node) => node && path.includes(node))) return;
			onDismiss();
		};
		document.addEventListener("mousedown", handler);
		return () => document.removeEventListener("mousedown", handler);
	}, [anchorRef, onDismiss]);

	// The pane's welcome link navigates on its own; only the close is added.
	// Other anchors, such as comment attachments, leave the dialog open.
	const closeOnWelcomeLink = ({ target }: MouseEvent) => {
		if (selected?.type !== "welcome") return;
		if ((target as Element).closest('a[href="/board"]')) onClose();
	};

	useLayoutEffect(() => {
		const place = () => {
			const anchor = anchorRef.current;
			if (!anchor) return;
			const { top, left } = computePopoverPosition({
				trigger: anchor.getBoundingClientRect(),
				popoverWidth: PANEL_WIDTH,
				popoverHeight: dialogRef.current?.offsetHeight ?? 0,
				align: "right",
				viewportWidth: window.innerWidth,
				viewportHeight: window.innerHeight,
			});
			setPosition({ top, left });
		};
		place();
		window.addEventListener("resize", place);
		return () => window.removeEventListener("resize", place);
	}, [anchorRef]);

	useLayoutEffect(() => {
		dialogRef.current?.focus();
	}, []);

	// The activated row leaves the DOM, so move focus into the detail.
	useLayoutEffect(() => {
		if (selectedId !== null) {
			// A scrolled list must not leave Kembali above the visible area.
			if (dialogRef.current) dialogRef.current.scrollTop = 0;
			headingRef.current?.focus();
			return;
		}
		const id = backFocusId.current;
		if (id === null) return;
		backFocusId.current = null;
		const list = listRef.current;
		const row = list?.querySelector<HTMLElement>(`[data-id="${id}"]`);
		(row ?? list)?.focus();
	}, [selectedId]);

	return (
		<div
			ref={dialogRef}
			role="dialog"
			aria-label="Notifikasi"
			tabIndex={-1}
			style={{
				...position,
				maxHeight: `calc(100dvh - ${position.top + VIEWPORT_GUTTER}px)`,
			}}
			className="fixed z-50 w-[360px] max-w-[calc(100vw-16px)] overflow-y-auto overscroll-contain rounded-xl border border-neutral-200 bg-white p-3 text-ink shadow-lg"
		>
			{/* A refetch or its failure takes over, as on the inbox page. */}
			{selected && !loading && !loadError ? (
				<div onClick={closeOnWelcomeLink}>
					<InboxDetailPane
						notification={selected}
						headingRef={headingRef}
						onBack={() => {
							backFocusId.current = selectedId;
							setSelectedId(null);
						}}
						onOpenCard={(cardId) => {
							onClose();
							navigate(`/board/card/${cardId}`);
						}}
						showBack
					/>
				</div>
			) : (
				<>
					{!loading && !loadError && unreadCount > 0 && (
						<div className="mb-2 flex justify-end">
							<button
								type="button"
								onClick={() => void markAllAsRead()}
								className={`${buttonSecondaryClass} any-pointer-coarse:min-h-11`}
							>
								<CheckCheck size={14} aria-hidden />
								Tandai semua sudah dibaca
							</button>
						</div>
					)}
					<InboxFilterTabs
						filter={filter}
						onChange={setFilter}
						allCount={notifications.length}
						unreadCount={unreadCount}
						mentionCount={
							notifications.filter((n) => n.type === "mentioned").length
						}
						panelId={PANEL_ID}
						idPrefix={TAB_PREFIX}
					/>
					<div
						ref={listRef}
						id={PANEL_ID}
						role="tabpanel"
						tabIndex={-1}
						aria-labelledby={inboxTabId(filter, TAB_PREFIX)}
						className="mt-3 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
					>
						<NotificationBellList
							filter={filter}
							onSelect={select}
							onRetry={(hadFocus) => {
								retryFocus.current = hadFocus;
							}}
							onClose={onClose}
						/>
					</div>
				</>
			)}
		</div>
	);
}

/** Header bell that toggles the notification list without leaving the page. */
export default function NotificationBellPopover() {
	const { unreadCount, loading } = useNotificationsContext();
	const { activeWorkspaceId } = useWorkspace();
	const [open, setOpen] = useState(false);
	const [workspaceId, setWorkspaceId] = useState(activeWorkspaceId);
	const buttonRef = useRef<HTMLButtonElement>(null);
	const hasUnread = !loading && unreadCount > 0;

	const close = useCallback(() => {
		setOpen(false);
		buttonRef.current?.focus();
	}, []);
	const dismiss = useCallback(() => setOpen(false), []);

	// Closed during render, so the panel never shows another workspace.
	if (workspaceId !== activeWorkspaceId) {
		setWorkspaceId(activeWorkspaceId);
		setOpen(false);
	}

	// Bubble phase on document: a control inside the panel (the mention list)
	// can consume the first Escape with stopPropagation.
	useEffect(() => {
		if (!open) return;
		const handler = (event: KeyboardEvent) => {
			if (event.key !== "Escape") return;
			// One Escape closes one layer: not also the card panel behind.
			event.stopPropagation();
			close();
		};
		document.addEventListener("keydown", handler);
		return () => document.removeEventListener("keydown", handler);
	}, [open, close]);

	return (
		<>
			<button
				ref={buttonRef}
				type="button"
				onClick={() => {
					if (open) close();
					else if (activeWorkspaceId !== null) setOpen(true);
				}}
				aria-label={
					hasUnread ? `Notifikasi, ${unreadCount} belum dibaca` : "Notifikasi"
				}
				aria-expanded={open}
				aria-haspopup="dialog"
				title="Notifikasi"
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
			</button>
			{open && (
				<BellDialog anchorRef={buttonRef} onClose={close} onDismiss={dismiss} />
			)}
		</>
	);
}
