import { CheckCheck, ChevronRight } from "lucide-react";
import { useNavigate } from "react-router";
import { buttonSecondaryClass } from "../../shared/atomClasses";
import EmptyState from "../../shared/EmptyState";
import {
	INBOX_EMPTY_COPY,
	type InboxFilter,
	inboxFilterMatches,
} from "./InboxFilterTabs";
import InboxNotificationItem from "./InboxNotificationItem";
import InboxSkeleton from "./InboxSkeleton";
import { groupInboxByDay } from "./inboxFormatting";
import { useNotificationsContext } from "./NotificationsContext";
import type { AppNotification } from "./notificationTypes";

/** Body of the bell dialog's tab panel for the selected filter. */
export default function NotificationBellList({
	filter,
	onSelect,
	onRetry,
	onClose,
}: {
	filter: InboxFilter;
	onSelect: (notification: AppNotification) => void;
	/** Whether the retry button held focus, so it can be restored afterwards. */
	onRetry: (hadFocus: boolean) => void;
	/** Closes the dialog before an action here leaves for another page. */
	onClose: () => void;
}) {
	const {
		notifications,
		loading,
		loadingMore,
		loadError,
		loadMoreError,
		hasMore,
		retry,
		loadMore,
	} = useNotificationsContext();
	const navigate = useNavigate();

	if (loadError) {
		return (
			<div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-error-500 bg-error-100 px-4 py-3 text-sm text-error-900">
				<p role="alert">
					Notifikasi gagal dimuat. Periksa koneksi dan coba lagi.
				</p>
				<button
					type="button"
					onClick={(event) => {
						if (loading) return;
						onRetry(event.currentTarget === document.activeElement);
						retry();
					}}
					aria-disabled={loading}
					className={`${buttonSecondaryClass} any-pointer-coarse:min-h-11 aria-disabled:cursor-wait`}
				>
					{loading ? "Memuat…" : "Coba lagi"}
				</button>
			</div>
		);
	}

	if (loading) return <InboxSkeleton />;

	if (notifications.length === 0) {
		return (
			<EmptyState
				icon={CheckCheck}
				title="Inbox kamu kosong"
				description="Kamu sudah menyusul semuanya. Penugasan kartu, pengingat tenggat, dan update tim akan muncul di sini."
				className="px-3 py-8"
				action={
					<button
						type="button"
						onClick={() => {
							onClose();
							navigate("/board");
						}}
						className={`${buttonSecondaryClass} any-pointer-coarse:min-h-11`}
					>
						Buka board
						<ChevronRight size={14} aria-hidden />
					</button>
				}
			/>
		);
	}

	const visible = notifications.filter((n) => inboxFilterMatches(filter, n));

	return (
		<>
			{visible.length === 0 ? (
				<div className="rounded-lg border border-dashed border-neutral-300 bg-neutral-50 px-6 py-8 text-center">
					<p className="text-sm font-medium text-neutral-700">
						{INBOX_EMPTY_COPY[filter].title}
					</p>
					<p className="mt-1 text-sm text-neutral-600">
						{INBOX_EMPTY_COPY[filter].description}
					</p>
				</div>
			) : (
				<div className="space-y-4">
					{Array.from(groupInboxByDay(visible), ([label, items]) => (
						<section key={label}>
							<h2 className="mb-2 px-1 text-[10px] font-bold uppercase tracking-[0.08em] text-neutral-600">
								{label}
							</h2>
							<ul className="divide-y divide-neutral-200 overflow-hidden rounded-lg border border-neutral-200 bg-white">
								{items.map((n) => (
									<InboxNotificationItem
										key={n.id}
										notification={n}
										onClick={onSelect}
									/>
								))}
							</ul>
						</section>
					))}
				</div>
			)}
			{loadMoreError && (
				<p role="alert" className="mt-3 text-center text-sm text-error-900">
					Notifikasi lama gagal dimuat. Coba lagi.
				</p>
			)}
			{hasMore && (
				<div className="mt-3 flex justify-center">
					<button
						type="button"
						onClick={() => void loadMore()}
						disabled={loadingMore}
						className={`${buttonSecondaryClass} any-pointer-coarse:min-h-11`}
					>
						{loadingMore
							? "Memuat…"
							: loadMoreError
								? "Coba lagi"
								: "Muat lagi"}
					</button>
				</div>
			)}
		</>
	);
}
