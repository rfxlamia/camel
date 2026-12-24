import {
	AlarmClock,
	AtSign,
	CalendarClock,
	Clock,
	Flag,
	Hand,
	Hourglass,
	Inbox,
	type LucideIcon,
	MessageSquare,
	Repeat,
	Reply,
	TriangleAlert,
	UserCheck,
	UserPlus,
} from "lucide-react";
import { useId } from "react";
import { UserAvatar } from "../../shared/UserAvatar";
import { formatInboxTime, inboxBody, inboxTitle } from "./inboxFormatting";
import type { AppNotification, AppNotificationType } from "./notificationTypes";

type TypeMeta = { icon: LucideIcon; chip: string; label: string };

/** Per-type icon, semantic tint (bg-100 / text-900 from the brief) and label. */
const TYPE_META: Record<AppNotificationType, TypeMeta> = {
	card_assigned: {
		icon: UserPlus,
		chip: "bg-primary-100 text-primary-700",
		label: "Penugasan",
	},
	due_date_changed: {
		icon: CalendarClock,
		chip: "bg-info-100 text-info-900",
		label: "Tenggat diubah",
	},
	due_date_reminder: {
		icon: AlarmClock,
		chip: "bg-warning-100 text-warning-900",
		label: "Pengingat tenggat",
	},
	welcome: {
		icon: Hand,
		chip: "bg-accent-100 text-accent-700",
		label: "Sambutan",
	},
	member_joined: {
		icon: UserCheck,
		chip: "bg-success-100 text-success-900",
		label: "Anggota baru",
	},
	system_alert: {
		icon: TriangleAlert,
		chip: "bg-error-100 text-error-900",
		label: "Peringatan sistem",
	},
	commented: {
		icon: MessageSquare,
		chip: "bg-info-100 text-info-900",
		label: "Komentar",
	},
	mentioned: {
		icon: AtSign,
		chip: "bg-primary-100 text-primary-700",
		label: "Sebutan",
	},
	replied: {
		icon: Reply,
		chip: "bg-accent-100 text-accent-700",
		label: "Balasan",
	},
	sprint_changed: {
		icon: Repeat,
		chip: "bg-info-100 text-info-900",
		label: "Perubahan sprint",
	},
	sprint_reminder: {
		icon: Flag,
		chip: "bg-warning-100 text-warning-900",
		label: "Pengingat sprint",
	},
	estimate_request: {
		icon: Clock,
		chip: "bg-primary-100 text-primary-700",
		label: "Permintaan estimasi",
	},
	estimate_reminder: {
		icon: Hourglass,
		chip: "bg-warning-100 text-warning-900",
		label: "Pengingat estimasi",
	},
};

const FALLBACK_META: TypeMeta = {
	icon: Inbox,
	chip: "bg-neutral-100 text-neutral-700",
	label: "Notifikasi",
};

/** Icon + tint for a notification type, with a neutral fallback. */
export function notificationTypeMeta(type: AppNotificationType): TypeMeta {
	return TYPE_META[type] ?? FALLBACK_META;
}

/** One inbox row: type chip, title, time, unread marker, and body preview. */
export default function InboxNotificationItem({
	notification: n,
	onClick,
	selected = false,
}: {
	notification: AppNotification;
	onClick: (n: AppNotification) => void;
	selected?: boolean;
}) {
	const isUnread = n.readAt === null;
	const isDeleted = n.sourceDeleted;
	const { icon: TypeIcon, chip, label } = notificationTypeMeta(n.type);
	const labelId = useId();
	const statusId = useId();
	const title = inboxTitle(n);
	const body = inboxBody(n);

	return (
		<li>
			<button
				type="button"
				className={`relative flex w-full items-start gap-3 px-4 py-3 text-left transition-colors active:underline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary-600 ${
					selected
						? "bg-primary-100"
						: isUnread && !isDeleted
							? "bg-primary-100 hover:bg-primary-200"
							: "hover:bg-neutral-100"
				}`}
				onClick={() => onClick(n)}
				aria-label={title}
				aria-describedby={`${statusId} ${labelId}`}
				aria-current={selected ? "true" : undefined}
				data-id={n.id}
			>
				<span id={statusId} className="sr-only">
					{isUnread ? "Belum dibaca," : "Dibaca,"}
				</span>
				{/* Unread accent rail */}
				{isUnread && !isDeleted && (
					<span
						className="absolute inset-y-0 left-0 w-0.5 bg-primary-600"
						aria-hidden
					/>
				)}

				{/* Who did it, or the type icon chip when nobody did */}
				{n.actorId !== null ? (
					<UserAvatar
						userId={n.actorId}
						name=""
						size={32}
						className="mt-0.5"
						tintClass={chip}
						fallback={<TypeIcon size={16} />}
					/>
				) : (
					<span
						className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${chip}`}
						aria-hidden
					>
						<TypeIcon size={16} />
					</span>
				)}

				<span className="min-w-0 flex-1">
					<span className="flex items-start gap-2">
						<span
							className={`min-w-0 flex-1 text-sm leading-snug ${
								isUnread ? "font-semibold text-neutral-900" : "text-neutral-700"
							}`}
						>
							{title}
						</span>
						<time
							dateTime={n.createdAt}
							className={`shrink-0 pt-0.5 text-xs tabular-nums ${
								isUnread && !isDeleted ? "text-neutral-700" : "text-neutral-600"
							}`}
						>
							{formatInboxTime(n.createdAt).relative}
						</time>
						{isUnread ? (
							<span
								data-testid={`unread-dot-${n.id}`}
								className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary-600"
								aria-hidden
							/>
						) : (
							<span className="mt-1.5 h-2 w-2 shrink-0" aria-hidden />
						)}
					</span>

					<span
						id={labelId}
						className={`mt-1 inline-flex rounded px-1.5 py-0.5 text-xs font-medium ${chip}`}
					>
						{label}
					</span>

					{body && (
						<span
							className={`mt-0.5 line-clamp-2 text-xs leading-relaxed ${
								isUnread && !isDeleted ? "text-neutral-700" : "text-neutral-600"
							}`}
						>
							{body}
						</span>
					)}

					{isDeleted && (
						<span className="mt-1.5 inline-flex items-center gap-1 rounded bg-neutral-200 px-1.5 py-0.5 text-xs text-neutral-600">
							Kartu sudah tidak tersedia
						</span>
					)}
				</span>
			</button>
		</li>
	);
}
