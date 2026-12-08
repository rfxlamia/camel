import { CheckCheck, ChevronRight } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router";
import {
	INBOX_EMPTY_COPY,
	InboxDetailPane,
	type InboxFilter,
	InboxFilterTabs,
	InboxNotificationItem,
	InboxSkeleton,
	inboxFilterMatches,
	inboxTabId,
	useNotificationsContext,
} from "../features/notifications";
import { buttonSecondaryClass } from "../shared/atomClasses";
import EmptyState from "../shared/EmptyState";
import PageHeader from "../shared/PageHeader";
import type { AppNotification } from "../types";

/**
 * InboxPage — workspace-scoped notification center.
 *
 * Colors, typography, and spacing follow docs/pocket/rule/creative-brief.md
 * (playful surfaces, calm structure). Each notification carries a type-specific
 * icon + semantic tint so its purpose is legible at a glance; rows are grouped
 * by day and an "Unread" filter narrows the view. Row, filter tab, and
 * skeleton views live in features/notifications. Choosing a row opens a
 * detail pane beside the list (comment notifications include the card's
 * thread and a composer); below `md` the detail replaces the
 * list and "Kembali" returns to it. The empty state names what lands here and
 * offers a way back to the board — never a dead end.
 */

/** Bucket a notification into a human day group, preserving input order. */
function dayGroup(iso: string): "Hari ini" | "Kemarin" | "Sebelumnya" {
	const startOfDay = (d: Date) => {
		const x = new Date(d);
		x.setHours(0, 0, 0, 0);
		return x.getTime();
	};
	const diffDays = Math.round(
		(startOfDay(new Date()) - startOfDay(new Date(iso))) / 86_400_000,
	);
	if (diffDays <= 0) return "Hari ini";
	if (diffDays === 1) return "Kemarin";
	return "Sebelumnya";
}

const MOBILE_QUERY = "(max-width: 767.98px)";

function isMobileViewport(): boolean {
	return typeof window.matchMedia === "function"
		? window.matchMedia(MOBILE_QUERY).matches
		: false;
}

export default function InboxPage() {
	const {
		notifications,
		unreadCount,
		loading,
		loadingMore,
		hasMore,
		loadMore,
		markAsRead,
		markAllAsRead,
	} = useNotificationsContext();
	const navigate = useNavigate();
	const [filter, setFilter] = useState<InboxFilter>("all");
	const [selectedId, setSelectedId] = useState<number | null>(null);
	const listRef = useRef<HTMLDivElement>(null);
	const headingRef = useRef<HTMLHeadingElement>(null);
	const pendingFocusIdRef = useRef<number | null>(null);

	// Derived, so a notification that leaves the list drops the selection.
	const selected =
		selectedId === null
			? null
			: (notifications.find((n) => n.id === selectedId) ?? null);

	const handleItemClick = useCallback(
		(notification: AppNotification) => {
			setSelectedId(notification.id);
			if (!notification.sourceDeleted && notification.readAt === null) {
				void markAsRead(notification.id);
			}
		},
		[markAsRead],
	);

	const handleBack = () => {
		pendingFocusIdRef.current = selectedId;
		setSelectedId(null);
	};

	// Below md the detail replaces the list, so move focus into it.
	useEffect(() => {
		if (selectedId !== null && isMobileViewport()) headingRef.current?.focus();
	}, [selectedId]);

	// After Back, return focus to the row; fall back to the list when the row
	// is gone (for example, filtered out once it was read). Without a Back,
	// re-home focus that fell to the body because its element left the DOM:
	// into the detail while one is open, otherwise onto the list.
	// biome-ignore lint/correctness/useExhaustiveDependencies: list changes can remove the focused row
	useEffect(() => {
		if (pendingFocusIdRef.current === null) {
			if (document.activeElement && document.activeElement !== document.body)
				return;
			if (selected) headingRef.current?.focus();
			else if (selectedId !== null) listRef.current?.focus();
			return;
		}
		if (selected !== null) return;
		const id = pendingFocusIdRef.current;
		pendingFocusIdRef.current = null;
		const row = listRef.current?.querySelector<HTMLElement>(
			`[data-id="${id}"]`,
		);
		(row ?? listRef.current)?.focus();
	}, [selected, selectedId, notifications, filter]);

	const visible = useMemo(
		() => notifications.filter((n) => inboxFilterMatches(filter, n)),
		[notifications, filter],
	);

	// Ordered day buckets (notifications arrive newest-first).
	const groups = useMemo(() => {
		const order: string[] = [];
		const map = new Map<string, AppNotification[]>();
		for (const n of visible) {
			const key = dayGroup(n.createdAt);
			if (!map.has(key)) {
				map.set(key, []);
				order.push(key);
			}
			map.get(key)?.push(n);
		}
		return order.map((key) => [key, map.get(key) ?? []] as const);
	}, [visible]);

	return (
		<div className="mx-auto max-w-5xl px-4 py-6 md:px-6">
			<PageHeader
				subtitle={
					unreadCount > 0
						? `${unreadCount} notifikasi belum dibaca`
						: "Semua notifikasi sudah dibaca"
				}
				actions={
					unreadCount > 0 ? (
						<button
							type="button"
							onClick={() => void markAllAsRead()}
							className={buttonSecondaryClass}
						>
							<CheckCheck size={14} aria-hidden />
							Mark all as read
						</button>
					) : undefined
				}
			/>

			{loading ? (
				<div className="mt-5">
					<InboxSkeleton />
				</div>
			) : notifications.length === 0 ? (
				<div className="mt-5 flex min-h-[420px] items-center justify-center rounded-lg border border-neutral-200 bg-white px-6">
					<EmptyState
						icon={CheckCheck}
						title="Inbox kamu kosong"
						description="Kamu sudah menyusul semuanya. Penugasan kartu, pengingat tenggat, dan update tim akan muncul di sini."
						action={
							<button
								type="button"
								onClick={() => navigate("/board")}
								className={buttonSecondaryClass}
							>
								Buka board
								<ChevronRight size={14} aria-hidden />
							</button>
						}
					/>
				</div>
			) : (
				<div className="mt-5 md:grid md:grid-cols-[360px_minmax(0,1fr)] md:items-start md:gap-6">
					<div
						ref={listRef}
						tabIndex={-1}
						data-testid="inbox-list"
						className={`focus:outline-none ${selected ? "hidden md:block" : ""}`}
					>
						<InboxFilterTabs
							filter={filter}
							onChange={setFilter}
							allCount={notifications.length}
							unreadCount={unreadCount}
							mentionCount={
								notifications.filter((n) => n.type === "mentioned").length
							}
							panelId="inbox-filter-panel"
						/>

						<div
							id="inbox-filter-panel"
							role="tabpanel"
							aria-labelledby={inboxTabId(filter)}
							className="mt-4"
						>
							{visible.length === 0 ? (
								<div className="flex min-h-[280px] items-center justify-center rounded-lg border border-dashed border-neutral-300 bg-neutral-50 px-6 text-center">
									<div>
										<p className="text-sm font-medium text-neutral-700">
											{INBOX_EMPTY_COPY[filter].title}
										</p>
										<p className="mt-1 text-sm text-neutral-600">
											{INBOX_EMPTY_COPY[filter].description}
										</p>
									</div>
								</div>
							) : (
								<div className="space-y-6">
									{groups.map(([label, items]) => (
										<section key={label}>
											<h2 className="mb-2 px-1 text-[10px] font-bold uppercase tracking-[0.08em] text-neutral-600">
												{label}
											</h2>
											<ul className="divide-y divide-neutral-200 overflow-hidden rounded-lg border border-neutral-200 bg-white shadow-sm">
												{items.map((n) => (
													<InboxNotificationItem
														key={n.id}
														notification={n}
														selected={n.id === selected?.id}
														onClick={handleItemClick}
													/>
												))}
											</ul>
										</section>
									))}
								</div>
							)}
							{hasMore && (
								<div className="mt-5 flex justify-center">
									<button
										type="button"
										onClick={() => void loadMore()}
										disabled={loadingMore}
										className={buttonSecondaryClass}
									>
										{loadingMore ? "Loading..." : "Load more"}
									</button>
								</div>
							)}
						</div>
					</div>

					<div
						data-testid="inbox-detail-column"
						className={`rounded-lg border border-neutral-200 bg-white shadow-md md:sticky md:top-6 ${
							selected ? "" : "hidden md:block"
						}`}
					>
						{selected ? (
							<InboxDetailPane
								notification={selected}
								headingRef={headingRef}
								onBack={handleBack}
								onOpenCard={(cardId) => navigate(`/board?card=${cardId}`)}
							/>
						) : (
							<p className="px-6 py-16 text-center text-neutral-600 text-sm">
								Pilih notifikasi untuk melihat detail
							</p>
						)}
					</div>
				</div>
			)}
		</div>
	);
}
