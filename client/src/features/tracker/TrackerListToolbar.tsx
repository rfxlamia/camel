import { Plus, Rows3, Search } from "lucide-react";
import { type RefObject, useState } from "react";
import { buttonSecondaryClass } from "../../shared/atomClasses";
import {
	type PickerOption,
	TrackerPropertyPicker,
} from "../../shared/TrackerPropertyPicker";
import {
	TRACKER_GROUP_BY_LABELS,
	type TrackerGroupBy,
} from "../../shared/trackerUtils";
import { Input } from "../../shared/ui";

const GROUP_BY_ORDER: TrackerGroupBy[] = ["status", "project", "priority"];

const CREATE_BUTTON_CLASS =
	"ml-auto inline-flex min-h-9 min-w-11 shrink-0 items-center gap-1.5 bg-ink pr-3 pl-2.5 text-sm text-white active:bg-neutral-800 rounded-full font-semibold shadow-sm transition-[background-color,box-shadow,translate] any-pointer-coarse:min-h-11 hover:bg-neutral-900 hover:shadow-md hover:-translate-y-px motion-reduce:transition-none motion-reduce:hover:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600";

interface GroupByControl {
	value: TrackerGroupBy;
	onChange: (next: TrackerGroupBy) => void;
}

interface TrackerListToolbarProps {
	/** Visible label of the search field. */
	searchLabel: string;
	/** Singular noun for the "N matching …" status line. */
	noun: string;
	visibleCount: number;
	search: string;
	onSearchChange: (next: string) => void;
	/** Omit on surfaces that do not group (Projects). */
	groupBy?: GroupByControl;
	createLabel: string;
	onCreate: () => void;
	createButtonRef?: RefObject<HTMLButtonElement | null>;
	/** A switch beside the search, off by default. */
	filter?: { label: string; on: boolean; onToggle: () => void };
}

/** Sticky list header shared by Tracker and Projects: search, group, create. */
export default function TrackerListToolbar({
	searchLabel,
	noun,
	visibleCount,
	search,
	onSearchChange,
	groupBy,
	createLabel,
	onCreate,
	createButtonRef,
	filter,
}: TrackerListToolbarProps) {
	const [groupByOpen, setGroupByOpen] = useState(false);
	const groupByOptions: PickerOption[] = groupBy
		? GROUP_BY_ORDER.map((option) => ({
				id: option,
				label: TRACKER_GROUP_BY_LABELS[option],
				selected: option === groupBy.value,
			}))
		: [];

	return (
		<div className="sticky top-0 z-20 bg-white">
			<div className="flex flex-wrap items-end gap-x-3 gap-y-2 border-neutral-200 border-b px-4 py-2 md:px-6">
				<label className="grid min-w-0 basis-full gap-1 font-medium text-neutral-700 text-xs sm:max-w-xs sm:flex-1">
					{searchLabel}
					<Input
						variant="toolbar"
						type="search"
						leadingIcon={<Search size={15} />}
						className="w-full"
						value={search}
						onChange={(e) => onSearchChange(e.target.value)}
					/>
				</label>
				{filter && (
					<button
						type="button"
						aria-pressed={filter.on}
						onClick={filter.onToggle}
						className={`${buttonSecondaryClass} min-h-9 aria-pressed:border-focus aria-pressed:bg-selected any-pointer-coarse:min-h-11`}
					>
						{filter.label}
					</button>
				)}
				{groupBy && (
					<TrackerPropertyPicker
						placeholder="Group by"
						triggerLabel={`Group by: ${TRACKER_GROUP_BY_LABELS[groupBy.value]}`}
						value={`Group by: ${TRACKER_GROUP_BY_LABELS[groupBy.value]}`}
						icon={<Rows3 size={14} className="text-neutral-600" aria-hidden />}
						searchPlaceholder="Group by…"
						options={groupByOptions}
						open={groupByOpen}
						onOpenChange={setGroupByOpen}
						onSelect={(id) => groupBy.onChange(id as TrackerGroupBy)}
						fitViewport
					/>
				)}
				<button
					ref={createButtonRef}
					type="button"
					onClick={onCreate}
					className={CREATE_BUTTON_CLASS}
				>
					<Plus size={15} aria-hidden />
					{createLabel}
				</button>
				{search.trim() && (
					<p
						role="status"
						className="w-full text-neutral-600 text-xs tabular-nums"
					>
						{visibleCount} matching {noun}
						{visibleCount === 1 ? "" : "s"}
					</p>
				)}
			</div>
		</div>
	);
}
