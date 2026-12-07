import { CheckCheck, ChevronRight, Inbox } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import {
	InboxFilterTab,
	InboxNotificationItem,
	InboxSkeleton,
	useNotificationsContext,
} from "../features/notifications";
import EmptyState from "../shared/EmptyState";
import PageHeader from "../shared/PageHeader";
import type { AppNotification } from "../types";

/**
 * InboxPage — workspace-scoped notification center.
 *
 * Colors, typography, and spacing follow docs/pocket/rule/creative-brief.md
 * (calm Notion/Linear, muted chroma). Each notification carries a type-specific
 * icon + semantic tint so its purpose is legible at a glance; rows are grouped
 * by day and an "Unread" filter narrows the view. Row, filter tab, and
 * skeleton views live in features/notifications. The empty state names what
 * lands here and offers a way back to the board — never a dead end.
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
	const [filter, setFilter] = useState<"all" | "unread">("all");

	const handleItemClick = useCallback(
		async (notification: AppNotification) => {
			if (notification.sourceDeleted) return;
			await markAsRead(notification.id);
			if (notification.cardId != null) {
				navigate(`/board?card=${notification.cardId}`);
			}
		},
		[markAsRead, navigate],
	);

	const visible = useMemo(
		() =>
			filter === "unread"
				? notifications.filter((n) => n.readAt === null)
				: notifications,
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
		<div className="mx-auto max-w-2xl px-4 py-6 md:px-6">
			<PageHeader
				icon={Inbox}
				title="Inbox"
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
							className="inline-flex items-center gap-1.5 rounded-full border border-neutral-300 bg-neutral-100 px-3 py-1.5 text-sm text-primary-700 transition-colors hover:bg-neutral-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
						>
							<CheckCheck size={14} aria-hidden />
							Mark all as read
						</button>
					) : undefined
				}
			/>

			{/* Filter — only meaningful once something has arrived. */}
			{!loading && notifications.length > 0 && (
				<div
					className="mt-5 inline-flex items-center gap-0.5 rounded-lg border border-neutral-200 bg-neutral-100 p-0.5"
					role="tablist"
					aria-label="Filter notifikasi"
				>
					<InboxFilterTab
						active={filter === "all"}
						onClick={() => setFilter("all")}
						label="Semua"
						count={notifications.length}
					/>
					<InboxFilterTab
						active={filter === "unread"}
						onClick={() => setFilter("unread")}
						label="Belum dibaca"
						count={unreadCount}
					/>
				</div>
			)}

			<div className="mt-5">
				{loading ? (
					<InboxSkeleton />
				) : notifications.length === 0 ? (
					<div className="flex min-h-[420px] items-center justify-center rounded-xl border border-neutral-200 bg-white px-6">
						<EmptyState
							icon={CheckCheck}
							title="Inbox kamu kosong"
							description="Kamu sudah menyusul semuanya. Penugasan kartu, pengingat tenggat, dan update tim akan muncul di sini."
							action={
								<button
									type="button"
									onClick={() => navigate("/board")}
									className="inline-flex items-center gap-1.5 rounded-full border border-neutral-300 bg-white px-3.5 py-1.5 text-sm font-medium text-primary-700 transition-colors hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
								>
									Buka board
									<ChevronRight size={14} aria-hidden />
								</button>
							}
						/>
					</div>
				) : visible.length === 0 ? (
					<div className="flex min-h-[280px] items-center justify-center rounded-xl border border-dashed border-neutral-300 bg-neutral-100/40 px-6 text-center">
						<div>
							<p className="text-sm font-medium text-neutral-700">
								Tidak ada yang belum dibaca
							</p>
							<p className="mt-1 text-sm text-neutral-500">
								Kamu sudah menyusul semuanya.
							</p>
						</div>
					</div>
				) : (
					<>
						<div className="space-y-6">
							{groups.map(([label, items]) => (
								<section key={label}>
									<h2 className="mb-2 px-1 text-xs font-semibold uppercase tracking-wide text-neutral-500">
										{label}
									</h2>
									<ul className="divide-y divide-neutral-200 overflow-hidden rounded-xl border border-neutral-200 bg-white">
										{items.map((n) => (
											<InboxNotificationItem
												key={n.id}
												notification={n}
												onClick={handleItemClick}
											/>
										))}
									</ul>
								</section>
							))}
						</div>
						{filter === "all" && hasMore && (
							<div className="mt-5 flex justify-center">
								<button
									type="button"
									onClick={() => void loadMore()}
									disabled={loadingMore}
									className="rounded-full border border-neutral-300 bg-neutral-100 px-4 py-2 text-sm text-primary-700 transition-colors hover:bg-neutral-200 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
								>
									{loadingMore ? "Loading..." : "Load more"}
								</button>
							</div>
						)}
					</>
				)}
			</div>
		</div>
	);
}
