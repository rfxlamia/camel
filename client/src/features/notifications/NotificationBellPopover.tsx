import { Bell } from "lucide-react";
import {
	type RefObject,
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { computePopoverPosition } from "../../shared/popoverPlacement";
import { useWorkspace } from "../../shared/WorkspaceContext";
import {
	type InboxFilter,
	InboxFilterTabs,
	inboxFilterMatches,
	inboxTabId,
} from "./InboxFilterTabs";
import InboxNotificationItem from "./InboxNotificationItem";
import { useNotificationsContext } from "./NotificationsContext";

const PANEL_WIDTH = 360;
const VIEWPORT_GUTTER = 8;
const PANEL_ID = "inbox-filter-panel";
const TAB_PREFIX = "bell";

/** The open panel. Its state lives here, so every open starts on Semua. */
function BellDialog({
	anchorRef,
}: {
	anchorRef: RefObject<HTMLButtonElement>;
}) {
	const { notifications, unreadCount } = useNotificationsContext();
	const [filter, setFilter] = useState<InboxFilter>("all");
	const [position, setPosition] = useState({ top: 0, left: 0 });
	const dialogRef = useRef<HTMLDivElement>(null);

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
				id={PANEL_ID}
				role="tabpanel"
				aria-labelledby={inboxTabId(filter, TAB_PREFIX)}
				className="mt-3"
			>
				<ul className="divide-y divide-neutral-200">
					{notifications
						.filter((n) => inboxFilterMatches(filter, n))
						.map((n) => (
							<InboxNotificationItem
								key={n.id}
								notification={n}
								// Rows get an action when the dialog gains a detail view.
								onClick={() => undefined}
							/>
						))}
				</ul>
			</div>
		</div>
	);
}

/** Header bell that toggles the notification list without leaving the page. */
export default function NotificationBellPopover() {
	const { unreadCount, loading } = useNotificationsContext();
	const { activeWorkspaceId } = useWorkspace();
	const [open, setOpen] = useState(false);
	const buttonRef = useRef<HTMLButtonElement>(null);
	const hasUnread = !loading && unreadCount > 0;

	const close = useCallback(() => {
		setOpen(false);
		buttonRef.current?.focus();
	}, []);

	// Bubble phase on document: a control inside the panel (the mention list)
	// can consume the first Escape with stopPropagation.
	useEffect(() => {
		if (!open) return;
		const handler = (event: KeyboardEvent) => {
			if (event.key === "Escape") close();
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
			{open && <BellDialog anchorRef={buttonRef} />}
		</>
	);
}
