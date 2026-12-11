import { Plus, Rows3, Search } from "lucide-react";
import { useState } from "react";
import {
	type PickerOption,
	TrackerPropertyPicker,
} from "../../shared/TrackerPropertyPicker";
import {
	TRACKER_GROUP_BY_LABELS,
	type TrackerGroupBy,
} from "../../shared/trackerUtils";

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
					<span className="relative">
						<Search
							size={14}
							className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-neutral-600"
							aria-hidden
						/>
						<input
							type="search"
							value={search}
							onChange={(e) => onSearchChange(e.target.value)}
							className="h-9 w-full rounded-md border border-neutral-300 bg-neutral-100 pr-3 pl-8 text-neutral-900 text-sm any-pointer-coarse:h-11 hover:bg-neutral-200/70 focus:bg-white focus-visible:outline-2 focus-visible:outline-primary-600"
						/>
					</span>
				</label>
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
					/>
				)}
				<button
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
