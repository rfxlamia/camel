import { ChevronLeft, ChevronRight } from "lucide-react";
import { useSyncExternalStore } from "react";
import { buttonSecondaryClass } from "../../shared/atomClasses";
import type { MyWorkItem, MyWorkScope } from "../../shared/myWorkTypes";
import {
	getMyWorkMutationRevision,
	myWorkMutationIdentity,
	subscribeToMyWorkMutations,
} from "../../shared/workItemMutations";
import MyWorkRow from "./MyWorkRow";
import { MY_WORK_GROUP_LABELS, MY_WORK_GROUP_STYLE } from "./myWorkGroupStyle";
import { projectMyWorkListItems } from "./myWorkMutationReconciliation";
import { staleAttributes } from "./myWorkStale";
import { deriveMyWorkGroups, type MyWorkStatusGroup } from "./myWorkStatus";

export interface MyWorkListProps {
	items: MyWorkItem[];
	scope?: MyWorkScope;
	/** Previous scope's list shown while the next scope loads: inert until it settles. */
	stale?: boolean;
	page: number;
	pageCount?: number;
	hasPrevious?: boolean;
	hasNext?: boolean;
	onPageChange: (page: number) => void;
	onSelect?: (item: MyWorkItem) => void;
	onRefresh?: () => void | Promise<void>;
}

const GROUP_ORDER: MyWorkStatusGroup[] = [
	"backlog",
	"started",
	"completed",
	"canceled",
	"other",
];

function GroupSection({
	group,
	items,
	stale,
	showWorkspace,
	onSelect,
	onRefresh,
}: {
	group: MyWorkStatusGroup;
	items: MyWorkItem[];
	stale: boolean;
	showWorkspace: boolean;
	onSelect?: (item: MyWorkItem) => void;
	onRefresh?: () => void | Promise<void>;
}) {
	const style = MY_WORK_GROUP_STYLE[group];
	const GroupIcon = style.icon;
	return (
		<section
			data-testid={`my-work-group-${group}`}
			aria-labelledby={`my-work-group-label-${group}`}
			className={`rounded-xl p-2 ${style.tray}`}
			{...staleAttributes(stale)}
		>
			<div className="flex items-center gap-2 px-2.5 pt-1.5 pb-2.5">
				<GroupIcon
					size={16}
					strokeWidth={2.2}
					className={`shrink-0 ${style.iconTone}`}
					aria-hidden
				/>
				<h2
					id={`my-work-group-label-${group}`}
					className="font-bold text-[0.9375rem] text-ink"
				>
					{MY_WORK_GROUP_LABELS[group]}
				</h2>
				<span className="rounded-full bg-white px-2 py-0.5 font-semibold text-neutral-700 text-xs tabular-nums">
					{items.length}
				</span>
			</div>
			<ul className="flex flex-col gap-1.5">
				{items.map((item) => (
					<MyWorkRow
						key={myWorkMutationIdentity(item)}
						item={item}
						showWorkspace={showWorkspace}
						onSelect={onSelect}
						onRefresh={onRefresh}
					/>
				))}
			</ul>
		</section>
	);
}

function PaginationControls({
	stale,
	page,
	pageCount,
	hasPrevious,
	hasNext,
	onPageChange,
}: Pick<Required<MyWorkListProps>, "page" | "pageCount" | "onPageChange"> &
	Partial<Pick<MyWorkListProps, "hasPrevious" | "hasNext">> & {
		stale: boolean;
	}) {
	const previous = hasPrevious ?? page > 1;
	const next = hasNext ?? page < pageCount;
	return (
		<nav
			className={`flex items-center justify-between gap-3 px-1 py-1`}
			aria-label="My Work pages"
			{...staleAttributes(stale)}
		>
			<button
				type="button"
				aria-label="Previous page"
				disabled={!previous}
				onClick={() => onPageChange(Math.max(1, page - 1))}
				className={buttonSecondaryClass}
			>
				<ChevronLeft size={14} aria-hidden />
				Previous
			</button>
			<span className="text-neutral-600 text-xs tabular-nums">
				Page {page}
				{pageCount > 1 ? ` of ${pageCount}` : ""}
			</span>
			<button
				type="button"
				aria-label="Next page"
				disabled={!next}
				onClick={() => onPageChange(page + 1)}
				className={buttonSecondaryClass}
			>
				Next
				<ChevronRight size={14} aria-hidden />
			</button>
		</nav>
	);
}

/** Grouped, paginated presentation for an already-authorized response. */
export default function MyWorkList({
	items,
	scope = "all",
	stale = false,
	page,
	pageCount = 1,
	hasPrevious = page > 1,
	hasNext = page < pageCount,
	onPageChange,
	onSelect,
	onRefresh,
}: MyWorkListProps) {
	const mutationRevision = useSyncExternalStore(
		subscribeToMyWorkMutations,
		getMyWorkMutationRevision,
		() => 0,
	);
	void mutationRevision;
	const projectedItems = projectMyWorkListItems(items, scope);
	const groups = deriveMyWorkGroups(projectedItems, scope);
	const visibleGroups = GROUP_ORDER.filter((group) => groups[group].length > 0);
	const showPagination = hasPrevious || hasNext || pageCount > 1;
	// Name workspaces only when the loaded page spans more than one.
	const showWorkspace = new Set(items.map((item) => item.workspaceId)).size > 1;

	return (
		<>
			{visibleGroups.map((group) => (
				<GroupSection
					key={group}
					group={group}
					items={groups[group]}
					stale={stale}
					showWorkspace={showWorkspace}
					onSelect={onSelect}
					onRefresh={onRefresh}
				/>
			))}
			{showPagination && (
				<PaginationControls
					stale={stale}
					page={page}
					pageCount={pageCount}
					hasPrevious={hasPrevious}
					hasNext={hasNext}
					onPageChange={onPageChange}
				/>
			)}
		</>
	);
}
