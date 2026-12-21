import { ListTodo } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import type { WorkItem } from "./trackerTypes";

export function GroupedList<
	G extends { key: string; label: string; items: WorkItem[] },
>({
	visibleGroups,
	itemCount,
	searchQuery,
	columns,
	groupLabel,
	icon,
	renderGroup,
}: {
	visibleGroups: G[];
	itemCount: number;
	searchQuery?: string;
	columns?: ReactNode;
	groupLabel: string;
	icon: (group: G) => ReactNode;
	renderGroup: (group: G) => ReactNode;
}) {
	const listId = useId();
	const [selectedKey, setSelectedKey] = useState<string | null>(null);

	const selectedGroup = visibleGroups.find(
		(group) => group.key === selectedKey,
	);
	if (selectedKey !== null && !selectedGroup) setSelectedKey(null);
	const displayedGroups = selectedGroup ? [selectedGroup] : visibleGroups;

	return (
		<div className="grid min-w-0 items-start gap-4 px-4 py-4 md:px-6 lg:grid-cols-[11rem_minmax(0,1fr)]">
			<div
				role="group"
				aria-label={`Filter items by ${groupLabel}`}
				className="grid min-w-0 grid-cols-2 gap-1.5 rounded-lg border border-neutral-200 bg-neutral-50 p-1.5 lg:grid-cols-1"
			>
				<GroupFilter
					label="All items"
					count={itemCount}
					active={!selectedGroup}
					listId={listId}
					icon={
						<ListTodo
							size={15}
							className="shrink-0 text-primary-700"
							aria-hidden
						/>
					}
					onClick={() => setSelectedKey(null)}
				/>
				{visibleGroups.map((group) => (
					<GroupFilter
						key={group.key}
						label={group.label}
						count={group.items.length}
						active={selectedGroup?.key === group.key}
						listId={listId}
						icon={icon(group)}
						onClick={() => setSelectedKey(group.key)}
					/>
				))}
			</div>

			<div id={listId} className="grid min-w-0 grid-cols-1 gap-3">
				{itemCount > 0 && columns}
				{itemCount === 0 && searchQuery && (
					<p className="px-4 py-12 text-center text-neutral-600 text-sm wrap-anywhere">
						No items match “{searchQuery}”.
					</p>
				)}
				{displayedGroups.map(renderGroup)}
			</div>
		</div>
	);
}
function GroupFilter({
	label,
	count,
	active,
	listId,
	icon,
	onClick,
}: {
	label: string;
	count: number;
	active: boolean;
	listId: string;
	icon: ReactNode;
	onClick: () => void;
}) {
	return (
		<button
			type="button"
			aria-label={`${label}, ${count} ${count === 1 ? "item" : "items"}`}
			aria-pressed={active}
			aria-controls={listId}
			onClick={onClick}
			className="flex min-h-11 min-w-0 cursor-pointer items-center gap-1.5 rounded-md border border-transparent px-2 text-left font-semibold text-sm hover:bg-primary-100 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary-600 aria-pressed:border-primary-600 aria-pressed:bg-primary-100 aria-pressed:text-primary-800 lg:min-h-9"
		>
			<span className="grid size-5 shrink-0 place-items-center rounded-full bg-white">
				{icon}
			</span>
			<span className="min-w-0 flex-1 wrap-anywhere">{label}</span>
			<span
				aria-hidden="true"
				className="min-w-5 shrink-0 rounded-full bg-white px-1 text-center text-neutral-700 text-xs tabular-nums"
			>
				{count}
			</span>
		</button>
	);
}
