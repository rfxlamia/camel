import { CalendarClock, ListFilter } from "lucide-react";
import {
	type FocusEvent,
	type ReactNode,
	type RefObject,
	useCallback,
	useEffect,
	useId,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { Chip } from "../../shared/ui";
import {
	type AnchoredPopoverCloseReason,
	useAnchoredPopover,
} from "../../shared/useAnchoredPopover";
import { FilterChipGroup } from "./BoardFilterChips";
import type { BoardCardFilters } from "./boardCardFilters";
import {
	type BoardFilterOption,
	useBoardFilterOptions,
} from "./useBoardFilterOptions";

const PANEL_WIDTH = 320;
const PANEL_HEIGHT = 360;

type IdKey = "labelId" | "assigneeId" | "projectId" | "sprintId";

/** How many filters are set, for the trigger's count. */
function activeBoardFilterCount(filters: BoardCardFilters): number {
	return (
		(filters.labelId !== null ? 1 : 0) +
		(filters.assigneeId !== null ? 1 : 0) +
		(filters.projectId !== null ? 1 : 0) +
		(filters.sprintId !== null ? 1 : 0) +
		(filters.dueThisWeek ? 1 : 0)
	);
}

/** One text colour per state: an active filter wins, then the open panel. */
function triggerTone(open: boolean, count: number): string {
	const fill = open ? "bg-neutral-900/5" : "";
	if (count > 0) return `${fill} text-primary-700`;
	if (open) return `${fill} text-ink`;
	return "text-neutral-600 hover:text-ink";
}

/**
 * The Board toolbar's card filters (#283), behind one "Filters" trigger so the
 * toolbar stays quiet; the active ones still show as badges below it.
 */
export function BoardFilterControls({
	filters,
	onChange,
	triggerRef,
	hideProject,
	sprints = [],
	epicPicker,
	epicActive,
	subtasks,
}: {
	filters: BoardCardFilters;
	onChange: (filters: BoardCardFilters) => void;
	/** The trigger; focus lands here after the active filters are cleared. */
	triggerRef: RefObject<HTMLButtonElement | null>;
	/** A project's own Board already shows one project (#480). */
	hideProject?: boolean;
	/** The sprints to offer; without any there is no such group (#409). */
	sprints?: BoardFilterOption[];
	epicPicker?: ReactNode;
	epicActive?: boolean;
	subtasks?: { show: boolean; onChange: (show: boolean) => void };
}) {
	const options = useBoardFilterOptions();
	const [open, setOpen] = useState(false);
	const panelRef = useRef<HTMLDivElement>(null);
	const panelId = useId();
	const count = activeBoardFilterCount(filters) + Number(!!epicActive);
	const set = (key: IdKey) => (value: number | null) =>
		onChange({ ...filters, [key]: value });

	const handleClose = useCallback(
		(reason: AnchoredPopoverCloseReason) => {
			setOpen(false);
			if (reason === "escape") triggerRef.current?.focus();
		},
		[triggerRef],
	);
	const style = useAnchoredPopover({
		open,
		anchorRef: triggerRef,
		popoverRef: panelRef,
		onClose: handleClose,
		fallbackWidth: PANEL_WIDTH,
		fallbackHeight: PANEL_HEIGHT,
	});

	// The panel is hidden until the hook has placed it, so focus on the next
	// frame — and only if nothing else took focus in the meantime.
	useEffect(() => {
		if (!open) return;
		const frame = requestAnimationFrame(() => {
			const active = document.activeElement;
			if (active !== triggerRef.current && active !== document.body) return;
			panelRef.current?.querySelector("button")?.focus();
		});
		return () => cancelAnimationFrame(frame);
	}, [open, triggerRef]);

	// A focused chip can leave with its option (deleted in another tab), which
	// drops focus on <body> (#521). A row that kept focus itself ran first.
	useLayoutEffect(() => {
		if (open && document.activeElement === document.body)
			triggerRef.current?.focus();
	});

	// Tabbing out closes. A null target (window blur) does not, nor does an
	// ancestor: Safari doesn't focus a pressed button, so pressing the trigger
	// moves focus to the page's <main> before the click (#530).
	const onBlur = (event: FocusEvent<HTMLDivElement>) => {
		const next = event.relatedTarget;
		if (!(next instanceof Node)) return;
		if (
			event.currentTarget.contains(next) ||
			next.contains(event.currentTarget)
		)
			return;
		setOpen(false);
	};

	return (
		<div className="relative" onBlur={onBlur}>
			<button
				ref={triggerRef}
				type="button"
				aria-label={count > 0 ? `Filters, ${count} active` : "Filters"}
				aria-expanded={open}
				aria-controls={open ? panelId : undefined}
				onClick={() => setOpen((value) => !value)}
				className={`inline-flex min-h-9 items-center gap-1.5 rounded-full px-2.5 text-sm font-semibold transition-[scale,background-color,color] duration-150 ease-out hover:bg-neutral-900/5 focus-visible:outline-2 focus-visible:outline-primary-600 active:scale-[.97] motion-reduce:transition-none ${triggerTone(open, count)}`}
			>
				<ListFilter size={14} aria-hidden />
				Filters
				{count > 0 && (
					<span
						aria-hidden
						className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary-200 px-1.5 text-xs font-bold text-primary-800"
					>
						{count}
					</span>
				)}
			</button>
			{open && (
				<div
					ref={panelRef}
					id={panelId}
					role="group"
					aria-label="Filter cards"
					// A press on text or padding focuses the panel, not the page's <main>.
					tabIndex={-1}
					style={style}
					className="flex max-h-[calc(100vh-16px)] w-80 flex-col gap-3 overflow-y-auto rounded-lg border border-neutral-200 bg-white p-3 shadow-lg transition-[opacity,scale] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] starting:scale-[.97] starting:opacity-0 motion-reduce:transition-none"
				>
					<Chip
						selected={filters.dueThisWeek}
						onClick={() =>
							onChange({ ...filters, dueThisWeek: !filters.dueThisWeek })
						}
						leading={
							<CalendarClock size={14} className="shrink-0" aria-hidden />
						}
						className="self-start"
					>
						Due this week
					</Chip>
					<FilterChipGroup
						heading="Label"
						emptyText="No labels yet."
						kind="label"
						options={options.label}
						value={filters.labelId}
						onChange={set("labelId")}
					/>
					<FilterChipGroup
						heading="Assignee"
						emptyText="No members yet."
						kind="assignee"
						options={options.assignee}
						value={filters.assigneeId}
						onChange={set("assigneeId")}
					/>
					{!hideProject && (
						<FilterChipGroup
							heading="Project"
							emptyText="No projects yet."
							kind="project"
							options={options.project}
							value={filters.projectId}
							onChange={set("projectId")}
						/>
					)}
					{/* A chosen sprint that just ended stays until it is dropped, so
					    that focus on its chip is not lost. */}
					{(sprints.length > 0 || filters.sprintId !== null) && (
						<FilterChipGroup
							heading="Sprint"
							emptyText=""
							kind="sprint"
							options={sprints}
							value={filters.sprintId}
							onChange={set("sprintId")}
						/>
					)}
					{epicPicker && (
						<div className="flex flex-col gap-1">
							<span className="text-muted text-xs font-semibold">Epic</span>
							{epicPicker}
						</div>
					)}
					{subtasks && (
						<fieldset className="border-t border-line pt-2">
							<legend className="float-left w-full text-muted text-xs font-semibold">
								Display
							</legend>
							<label className="flex clear-both min-h-9 cursor-pointer items-center gap-2 text-sm any-pointer-coarse:min-h-11">
								<input
									type="checkbox"
									className="size-4 accent-primary-600"
									checked={subtasks.show}
									onChange={(event) =>
										subtasks.onChange(event.currentTarget.checked)
									}
								/>
								Show subtasks
							</label>
						</fieldset>
					)}
				</div>
			)}
		</div>
	);
}
