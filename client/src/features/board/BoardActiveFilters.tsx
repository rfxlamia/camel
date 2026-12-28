import { X } from "lucide-react";
import { type RefObject, useLayoutEffect, useRef } from "react";
import { linkClass, tagClass } from "../../shared/atomClasses";
import { type BoardCardFilters, EMPTY_BOARD_FILTERS } from "./boardCardFilters";
import {
	type BoardFilterOption,
	boardFilterOptionName,
	useBoardFilterOptions,
} from "./useBoardFilterOptions";

// Brief "Filter Row": clickable status tags (primary -200/-800), lighter on hover.
const BADGE_CLASS = `${tagClass} gap-1 bg-primary-200 text-primary-800 transition-colors hover:bg-primary-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 motion-reduce:transition-none`;

interface ActiveFilter {
	text: string;
	truncate?: boolean;
	clear: Partial<BoardCardFilters> | (() => void);
}

/** Active Board filters as removable badges, with Clear all (#283). */
export function BoardActiveFilters({
	filters,
	onChange,
	noMatches,
	focusAfterClearRef,
	activeEpic,
	sprints = [],
}: {
	filters: BoardCardFilters;
	onChange: (filters: BoardCardFilters) => void;
	/** True when filters are active and no card on the Board matches them. */
	noMatches: boolean;
	focusAfterClearRef?: RefObject<HTMLElement | null>;
	activeEpic?: { name: string; clear: () => void };
	sprints?: BoardFilterOption[];
}) {
	const options = useBoardFilterOptions();
	const rowRef = useRef<HTMLDivElement>(null);
	const pendingFocus = useRef<number | null>(null);

	const active: ActiveFilter[] = [];
	if (filters.labelId !== null)
		active.push({
			text: `Label: ${boardFilterOptionName(options.label, filters.labelId)}`,
			clear: { labelId: null },
		});
	if (filters.assigneeId !== null)
		active.push({
			text: `Assignee: ${boardFilterOptionName(options.assignee, filters.assigneeId)}`,
			clear: { assigneeId: null },
		});
	if (filters.projectId !== null)
		active.push({
			text: `Project: ${boardFilterOptionName(options.project, filters.projectId)}`,
			clear: { projectId: null },
		});
	if (filters.sprintId !== null)
		active.push({
			text: `Sprint: ${boardFilterOptionName(sprints, filters.sprintId)}`,
			clear: { sprintId: null },
		});
	if (activeEpic)
		active.push({
			truncate: true,
			text: `Epic: ${activeEpic.name}`,
			clear: activeEpic.clear,
		});
	if (filters.dueThisWeek)
		active.push({ text: "Due this week", clear: { dueThisWeek: false } });

	// A removed badge unmounts, so move focus to the next one (or Clear all).
	useLayoutEffect(() => {
		const index = pendingFocus.current;
		if (index === null || !rowRef.current) return;
		pendingFocus.current = null;
		const buttons = rowRef.current.querySelectorAll("button");
		buttons[Math.min(index, buttons.length - 1)]?.focus();
	});

	if (active.length === 0) return null;
	return (
		<div className="flex flex-wrap items-center gap-2 px-6 pt-3">
			<div
				ref={rowRef}
				role="group"
				aria-label="Active filters"
				className="flex flex-wrap items-center gap-2"
			>
				{active.map((filter, index) => (
					<button
						key={filter.text.split(":")[0]}
						type="button"
						aria-label={`Remove filter ${filter.text}`}
						onClick={() => {
							if (active.length === 1) focusAfterClearRef?.current?.focus();
							else pendingFocus.current = index;
							if (typeof filter.clear === "function") filter.clear();
							else onChange({ ...filters, ...filter.clear });
						}}
						className={BADGE_CLASS}
					>
						{filter.truncate ? (
							<span className="max-w-48 truncate" title={filter.text}>
								{filter.text}
							</span>
						) : (
							filter.text
						)}
						<X size={12} aria-hidden />
					</button>
				))}
				<button
					type="button"
					onClick={() => {
						activeEpic?.clear();
						onChange(EMPTY_BOARD_FILTERS);
						focusAfterClearRef?.current?.focus();
					}}
					className={`text-sm ${linkClass}`}
				>
					Clear all
				</button>
			</div>
			<p role="status" className="text-sm text-neutral-700">
				{noMatches ? "No cards match these filters." : ""}
			</p>
		</div>
	);
}
