import { type KeyboardEvent, useRef } from "react";
import type { AppNotification } from "./notificationTypes";

export type InboxFilter = "all" | "unread" | "mentions";

const ORDER: readonly InboxFilter[] = ["all", "unread", "mentions"];

/** Whether a notification belongs in the list for `filter`. */
export function inboxFilterMatches(
	filter: InboxFilter,
	n: AppNotification,
): boolean {
	if (filter === "unread") return n.readAt === null;
	if (filter === "mentions") return n.type === "mentioned";
	return true;
}

/** Empty-list copy per filter ("all" is covered by the page's empty state). */
export const INBOX_EMPTY_COPY: Record<
	InboxFilter,
	{ title: string; description: string }
> = {
	all: { title: "Belum ada notifikasi", description: "" },
	unread: {
		title: "Tidak ada yang belum dibaca",
		description: "Kamu sudah menyusul semuanya.",
	},
	mentions: {
		title: "Belum ada sebutan",
		description:
			"Saat seseorang menyebut @kamu di komentar, notifikasinya muncul di sini.",
	},
};

/**
 * Id of the tab for `filter`; the panel uses it for `aria-labelledby`.
 * A second tablist on the same document passes its own prefix.
 */
export function inboxTabId(filter: InboxFilter, prefix = "inbox"): string {
	return `${prefix}-tab-${filter}`;
}

/** Segmented All / Unread / Mention filter tab with a count pill. */
export default function InboxFilterTab({
	active,
	onClick,
	label,
	count,
	id,
	controls,
	buttonRef,
	singleLine,
}: {
	active: boolean;
	onClick: () => void;
	label: string;
	count: number;
	id?: string;
	controls?: string;
	buttonRef?: (node: HTMLButtonElement | null) => void;
	/** Bell track: no viewport padding, and the label stays on one line. */
	singleLine?: boolean;
}) {
	return (
		<button
			ref={buttonRef}
			type="button"
			role="tab"
			id={id}
			aria-selected={active}
			aria-controls={controls}
			tabIndex={active ? 0 : -1}
			onClick={onClick}
			className={`inline-flex min-h-11 min-w-11 items-center rounded-full py-1 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 ${
				singleLine
					? "gap-1 whitespace-nowrap px-1.5"
					: "gap-1 px-2 sm:gap-1.5 sm:px-3"
			} ${
				active
					? "bg-white font-medium text-neutral-900 shadow-sm"
					: "text-neutral-600 hover:text-neutral-900"
			}`}
		>
			{label}
			<span
				className={`rounded-full px-1.5 text-xs tabular-nums ${
					active ? "bg-primary-100 text-primary-700" : "text-neutral-600"
				}`}
			>
				{count}
			</span>
		</button>
	);
}

/**
 * All / Unread tablist with roving focus: only the active tab is in the Tab
 * order, and Arrow keys, Home and End move selection and focus together.
 */
export function InboxFilterTabs({
	filter,
	onChange,
	allCount,
	unreadCount,
	mentionCount,
	panelId,
	idPrefix,
	singleLine,
}: {
	filter: InboxFilter;
	onChange: (next: InboxFilter) => void;
	allCount: number;
	unreadCount: number;
	mentionCount: number;
	panelId: string;
	idPrefix?: string;
	/** One row that hugs the tabs. The inbox page keeps the wrapping track. */
	singleLine?: boolean;
}) {
	const tabs = useRef<Partial<Record<InboxFilter, HTMLButtonElement | null>>>(
		{},
	);

	const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
		const index = ORDER.indexOf(filter);
		let next: InboxFilter | undefined;
		if (event.key === "ArrowRight") next = ORDER[(index + 1) % ORDER.length];
		else if (event.key === "ArrowLeft")
			next = ORDER[(index - 1 + ORDER.length) % ORDER.length];
		else if (event.key === "Home") next = ORDER[0];
		else if (event.key === "End") next = ORDER[ORDER.length - 1];
		if (!next) return;
		event.preventDefault();
		onChange(next);
		tabs.current[next]?.focus();
	};

	const tab = (value: InboxFilter, label: string, count: number) => (
		<InboxFilterTab
			id={inboxTabId(value, idPrefix)}
			controls={panelId}
			active={filter === value}
			onClick={() => onChange(value)}
			label={label}
			count={count}
			singleLine={singleLine}
			buttonRef={(node) => {
				tabs.current[value] = node;
			}}
		/>
	);

	return (
		<div
			className={`inline-flex max-w-full ${
				singleLine ? "flex-nowrap" : "flex-wrap"
			} items-center gap-0.5 rounded-lg border border-neutral-200 bg-neutral-100 p-0.5`}
			role="tablist"
			aria-label="Filter notifikasi"
			onKeyDown={onKeyDown}
		>
			{tab("all", "Semua", allCount)}
			{tab("unread", "Belum dibaca", unreadCount)}
			{tab("mentions", "Sebutan", mentionCount)}
		</div>
	);
}
