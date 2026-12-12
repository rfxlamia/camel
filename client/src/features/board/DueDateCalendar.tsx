import {
	addDays,
	addMonths,
	format,
	isSameMonth,
	parseISO,
	startOfMonth,
} from "date-fns";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
	type KeyboardEvent,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { todayISODate } from "../../shared/boardViewUtils";
import { buildMonthGrid, type CalendarGridCell } from "./dueDateCalendarGrid";

interface Props {
	/** Selected day as "YYYY-MM-DD", parsed as a local calendar day. */
	value: string | null;
	onPick: (iso: string) => void;
}

const GRID_CELLS = 42;
const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const ARROW_STEP: Record<string, number> = {
	ArrowLeft: -1,
	ArrowRight: 1,
	ArrowUp: -7,
	ArrowDown: 7,
};

/** Six fixed weeks so the popover height never changes while paging. */
function sixWeekGrid(month: Date): CalendarGridCell[] {
	const cells = buildMonthGrid(month);
	while (cells.length < GRID_CELLS) {
		const date = addDays(cells[cells.length - 1].date, 1);
		cells.push({ iso: format(date, "yyyy-MM-dd"), inMonth: false, date });
	}
	return cells;
}

function dayClass(selected: boolean, today: boolean, inMonth: boolean) {
	const tone = selected
		? "bg-primary-100 font-semibold text-primary-800"
		: inMonth
			? "text-neutral-900 hover:bg-neutral-100"
			: "text-neutral-600 hover:bg-neutral-100";
	const ring = today ? "ring-1 ring-primary-600 ring-inset" : "";
	return `flex h-8 w-full items-center justify-center rounded-full text-sm tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary-600 motion-reduce:transition-none ${tone} ${ring}`;
}

/**
 * Month grid for picking a due date inside a popover. Rendered in the DOM
 * (unlike the native picker) so the popover can measure and flip it.
 */
export function DueDateCalendar({ value, onPick }: Props) {
	const today = todayISODate();
	const [month, setMonth] = useState(() =>
		startOfMonth(parseISO(value ?? today)),
	);
	const [activeIso, setActiveIso] = useState<string | null>(null);
	const pendingFocusRef = useRef<string | null>(null);
	const gridRef = useRef<HTMLDivElement>(null);

	// Follow a newly valid typed draft into its month.
	useEffect(() => {
		if (value) setMonth(startOfMonth(parseISO(value)));
	}, [value]);

	useLayoutEffect(() => {
		const iso = pendingFocusRef.current;
		if (!iso) return;
		const cell = gridRef.current?.querySelector<HTMLButtonElement>(
			`button[data-iso="${iso}"]`,
		);
		if (!cell) return;
		pendingFocusRef.current = null;
		cell.focus();
	});

	const cells = sixWeekGrid(month);
	const inView = (iso: string | null) =>
		iso !== null && cells.some((cell) => cell.inMonth && cell.iso === iso);
	const tabStop =
		[activeIso, value, today].find(inView) ?? format(month, "yyyy-MM-dd");

	const onDayKeyDown = (event: KeyboardEvent, cell: CalendarGridCell) => {
		const step = ARROW_STEP[event.key];
		if (step === undefined) return;
		event.preventDefault();
		const target = addDays(cell.date, step);
		const iso = format(target, "yyyy-MM-dd");
		setActiveIso(iso);
		pendingFocusRef.current = iso;
		if (!isSameMonth(target, month)) setMonth(startOfMonth(target));
	};

	const navButton =
		"rounded-full p-1 text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600";

	return (
		<div className="mt-2">
			<div className="flex items-center justify-between px-1 pb-1">
				<button
					type="button"
					aria-label="Previous month"
					onClick={() => setMonth((m) => addMonths(m, -1))}
					className={navButton}
				>
					<ChevronLeft size={16} aria-hidden />
				</button>
				<span
					aria-live="polite"
					className="text-sm font-semibold text-neutral-900"
				>
					{format(month, "MMMM yyyy")}
				</span>
				<button
					type="button"
					aria-label="Next month"
					onClick={() => setMonth((m) => addMonths(m, 1))}
					className={navButton}
				>
					<ChevronRight size={16} aria-hidden />
				</button>
			</div>
			<div
				aria-hidden
				className="grid grid-cols-7 pb-1 text-center text-xs font-medium text-neutral-600"
			>
				{WEEKDAYS.map((day) => (
					<span key={day}>{day}</span>
				))}
			</div>
			<div
				ref={gridRef}
				role="group"
				aria-label="Choose due date"
				className="grid grid-cols-7 gap-y-0.5"
			>
				{cells.map((cell) => {
					const selected = cell.iso === value;
					const isToday = cell.iso === today;
					return (
						<button
							key={cell.iso}
							type="button"
							data-iso={cell.iso}
							aria-label={format(cell.date, "EEEE, MMMM d, yyyy")}
							aria-pressed={selected}
							aria-current={isToday ? "date" : undefined}
							tabIndex={cell.inMonth && cell.iso === tabStop ? 0 : -1}
							onClick={() => onPick(cell.iso)}
							onFocus={() => {
								if (cell.inMonth) setActiveIso(cell.iso);
							}}
							onKeyDown={(event) => onDayKeyDown(event, cell)}
							className={dayClass(selected, isToday, cell.inMonth)}
						>
							{cell.date.getDate()}
						</button>
					);
				})}
			</div>
		</div>
	);
}
