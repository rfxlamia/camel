import { ArrowLeft, ChevronRight } from "lucide-react";
import { type Ref, useId } from "react";
import { Link } from "react-router";
import {
	buttonGhostClass,
	buttonSecondaryClass,
	tagClass,
} from "../../shared/atomClasses";
import { useTaskLink } from "../../shared/taskLink";
import { useBoard } from "../board";
import { CommentsSection } from "../comments";
import { notificationTypeMeta } from "./InboxNotificationItem";
import {
	formatInboxTime,
	inboxBody,
	inboxLink,
	inboxTitle,
	isSimpleInboxNotice,
} from "./inboxFormatting";
import type { AppNotification } from "./notificationTypes";

interface InboxDetailPaneProps {
	notification: AppNotification;
	headingRef?: Ref<HTMLHeadingElement>;
	onBack: () => void;
	onOpenCard: (cardId: number) => void;
	/** Keep the back button on wide screens, where there is no list beside it. */
	showBack?: boolean;
}

const COMMENT_TYPES = new Set<string>(["commented", "mentioned", "replied"]);

/**
 * Detail for one notification, linking back to the card or the project. Comment, mention
 * and reply notifications for a card that still exists also show that card's
 * comment thread with a composer, so the user can answer from the inbox.
 * The thread refetches on board refreshes, so replies show up live.
 */
export default function InboxDetailPane({
	notification: n,
	headingRef,
	onBack,
	onOpenCard,
	showBack,
}: InboxDetailPaneProps) {
	const titleId = useId();
	// Bumps on every workspace change, a teammate's new comment included.
	const { refreshTick } = useBoard();
	const isUnread = n.readAt === null;
	const { icon: TypeIcon, chip, label } = notificationTypeMeta(n.type);
	const { absolute, relative } = formatInboxTime(n.createdAt);
	const simple = isSimpleInboxNotice(n);
	const body = inboxBody(n);
	const link = inboxLink(n);

	return (
		<section
			aria-labelledby={titleId}
			data-testid="inbox-detail"
			className={
				simple
					? "flex flex-col gap-3 py-4 md:px-4"
					: "flex flex-col gap-5 p-5 md:p-6"
			}
		>
			<button
				type="button"
				onClick={onBack}
				className={`${buttonGhostClass} -ml-3 self-start any-pointer-coarse:min-h-11 ${showBack ? "" : "md:hidden"}`}
			>
				<ArrowLeft size={14} aria-hidden />
				Kembali
			</button>

			<div className="flex items-start gap-3">
				{!simple && (
					<span
						className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-md ${chip}`}
						aria-hidden
					>
						<TypeIcon size={18} />
					</span>
				)}
				<div className="min-w-0 flex-1">
					<h2
						id={titleId}
						ref={headingRef}
						tabIndex={-1}
						className={`font-semibold text-ink leading-[1.3] rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ${simple ? "text-base" : "text-[1.25rem]"}`}
					>
						{inboxTitle(n)}
					</h2>
					<div className="mt-2 flex flex-wrap items-center gap-2 text-neutral-600 text-sm">
						<time dateTime={n.createdAt} title={absolute}>
							{simple ? absolute : `${relative} · ${absolute}`}
						</time>
						{(!simple || isUnread) && (
							<span
								className={`${tagClass} ${
									isUnread
										? "bg-primary-100 text-primary-800"
										: "bg-neutral-100 text-neutral-700"
								}`}
							>
								{isUnread ? "Belum dibaca" : "Dibaca"}
							</span>
						)}
						{!simple && <span className={`${tagClass} ${chip}`}>{label}</span>}
					</div>
				</div>
			</div>

			{body && (
				<p className="whitespace-pre-line text-base text-neutral-700 leading-relaxed">
					{body}
				</p>
			)}

			{n.sourceDeleted && (
				<p className="rounded-md bg-neutral-100 px-3 py-2 text-neutral-600 text-sm">
					Kartu sudah tidak tersedia
				</p>
			)}

			{n.cardId != null && !n.sourceDeleted && COMMENT_TYPES.has(n.type) && (
				<div className="-mx-4">
					{/* Keyed by notification so each one fetches the thread fresh. */}
					<CommentsSection
						key={n.id}
						cardId={n.cardId}
						refreshTick={refreshTick}
					/>
				</div>
			)}

			{/* The Task of a request may be on no board. */}
			{n.cardId != null &&
				!n.sourceDeleted &&
				!n.taskKey &&
				n.type !== "estimate_request" && (
					<div>
						<button
							type="button"
							onClick={() => onOpenCard(n.cardId as number)}
							className={buttonSecondaryClass}
						>
							Buka kartu
							<ChevronRight size={14} aria-hidden />
						</button>
					</div>
				)}
			{link && <OwnLink {...link} arrow={n.type !== "welcome"} />}
		</section>
	);
}

/** Opens a task over the page, and any other page as usual. */
function OwnLink({
	to,
	label,
	arrow,
}: {
	to: string;
	label: string;
	arrow: boolean;
}) {
	const taskLink = useTaskLink();
	return (
		<div>
			<Link
				{...taskLink(to)}
				className={`${buttonSecondaryClass} any-pointer-coarse:min-h-11`}
			>
				{label}
				{arrow && <ChevronRight size={14} aria-hidden />}
			</Link>
		</div>
	);
}
