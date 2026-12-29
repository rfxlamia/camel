import { Activity as ActivityIcon, ArrowRight } from "lucide-react";
import { Link } from "react-router";
import { describeEvent, useBoard } from "../features/board";
import { tagClass } from "../shared/atomClasses";
import EmptyState from "../shared/EmptyState";
import PageHeader from "../shared/PageHeader";
import type { ActivityEvent } from "../types";
import { formatRelativeTime } from "../types";

// Kept for existing importers; the helper lives in the board module.
export { describeEvent };

type TypeMeta = { label: string; badge: string; dot: string };

const CHECKLIST_META: TypeMeta = {
	label: "Checklist",
	badge: "bg-primary-100 text-primary-800",
	dot: "bg-primary-500",
};

const TYPE_META: Record<ActivityEvent["type"], TypeMeta> = {
	create: {
		label: "Added",
		badge: "bg-success-100 text-success-900",
		dot: "bg-success-500",
	},
	move: {
		label: "Moved",
		badge: "bg-info-100 text-info-900",
		dot: "bg-info-500",
	},
	update: {
		label: "Updated",
		badge: "bg-primary-100 text-primary-800",
		dot: "bg-primary-500",
	},
	delete: {
		label: "Deleted",
		badge: "bg-error-100 text-error-900",
		dot: "bg-error-500",
	},
	attachment_added: {
		label: "Attachment added",
		badge: "bg-success-100 text-success-900",
		dot: "bg-success-500",
	},
	attachment_removed: {
		label: "Attachment removed",
		badge: "bg-error-100 text-error-900",
		dot: "bg-error-500",
	},
	comment_added: {
		label: "Commented",
		badge: "bg-info-100 text-info-900",
		dot: "bg-info-500",
	},
	reorder: {
		label: "Moved",
		badge: "bg-info-100 text-info-900",
		dot: "bg-info-500",
	},
	checklist_item_added: CHECKLIST_META,
	checklist_item_renamed: CHECKLIST_META,
	checklist_item_checked: CHECKLIST_META,
	checklist_item_unchecked: CHECKLIST_META,
	checklist_item_removed: CHECKLIST_META,
	linear_ticket_created: {
		label: "Linear",
		badge: "bg-neutral-100 text-neutral-800",
		dot: "bg-neutral-500",
	},
	github_repo_connected: {
		label: "GitHub",
		badge: "bg-neutral-100 text-neutral-800",
		dot: "bg-neutral-500",
	},
	github_repo_disconnected: {
		label: "GitHub",
		badge: "bg-neutral-100 text-neutral-800",
		dot: "bg-neutral-500",
	},
};

export default function ActivityPage() {
	const { activity } = useBoard();

	return (
		<div className="mx-auto max-w-2xl p-6 md:p-8">
			<PageHeader
				subtitle="Everything your team changed on the board, newest first."
				actions={
					<Link
						to="/board"
						className="inline-flex items-center gap-1.5 rounded-full border border-neutral-200 bg-white px-3 py-1.5 text-sm font-medium text-primary-700 hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
					>
						Back to board
						<ArrowRight size={14} aria-hidden />
					</Link>
				}
			/>

			{activity.length === 0 ? (
				<div className="mt-10 rounded-xl border border-neutral-200 bg-white px-6 py-14">
					<EmptyState
						icon={ActivityIcon}
						title="No activity yet"
						description="Once your team starts adding and moving cards, every change lands here as a running timeline."
						action={
							<Link
								to="/board"
								className="inline-flex items-center gap-1.5 bg-ink px-4 py-2 text-sm text-white rounded-full font-semibold shadow-sm transition-[background-color,box-shadow,translate] hover:bg-neutral-900 hover:shadow-md hover:-translate-y-px motion-reduce:transition-none motion-reduce:hover:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
							>
								Go to board
								<ArrowRight size={14} aria-hidden />
							</Link>
						}
					/>
				</div>
			) : (
				<ol className="mt-8 ml-1.5 border-l border-neutral-200">
					{activity.map((e) => {
						const meta = TYPE_META[e.type] ?? TYPE_META.update;
						return (
							<li key={e.id} className="relative py-3 pl-6 last:pb-0">
								<span
									className={`absolute -left-[5px] top-4 h-2.5 w-2.5 rounded-full ring-4 ring-neutral-100 ${meta.dot}`}
									aria-hidden
								/>
								<div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
									<span className={`shrink-0 ${tagClass} ${meta.badge}`}>
										{meta.label}
									</span>
									<p className="min-w-0 text-sm text-neutral-800">
										<span className="font-medium text-neutral-900">
											{e.actor?.displayName ?? "Someone"}
										</span>{" "}
										{describeEvent(e)}
									</p>
								</div>
								<p className="mt-1 text-xs text-neutral-500">
									{formatRelativeTime(e.createdAt)}
								</p>
							</li>
						);
					})}
				</ol>
			)}
		</div>
	);
}
