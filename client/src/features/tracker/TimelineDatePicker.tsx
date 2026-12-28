import { type PointerEvent, useRef, useState } from "react";
import { formatDueDate } from "../../shared/boardViewUtils";
import {
	GanttBarContent,
	type GanttBarContentProps,
	useGantt,
} from "../../shared/gantt";
import { ganttBarBox } from "../../shared/gantt/GanttFeatures";
import { addDays, type DateSpan } from "../../shared/gantt/ganttDates";

export function TimelineDatePicker({
	label,
	barClass,
	content,
	onPick,
}: {
	label: string;
	barClass: string;
	content: Omit<GanttBarContentProps, "start" | "end">;
	onPick: (dates: DateSpan) => void;
}) {
	const { windowStart, columnWidth, days } = useGantt();
	const [anchor, setAnchor] = useState<number | null>(null);
	const [cursor, setCursor] = useState<number | null>(null);
	const press = useRef<{ id: number; day: number; second: boolean } | null>(
		null,
	);
	const clamp = (day: number) => Math.max(0, Math.min(days - 1, day));
	function column(e: PointerEvent<HTMLButtonElement>) {
		const rect = e.currentTarget.getBoundingClientRect();
		return clamp(
			Math.floor((e.clientX - rect.left) / (rect.width / days || columnWidth)),
		);
	}
	function cancel() {
		press.current = null;
		setAnchor(null);
		setCursor(null);
	}
	function finish(from: number, to: number) {
		cancel();
		onPick({
			start: addDays(windowStart, Math.min(from, to)),
			end: addDays(windowStart, Math.max(from, to)),
		});
	}
	function choose(day: number) {
		if (anchor === null) {
			setAnchor(day);
			setCursor(day);
		} else finish(anchor, day);
	}
	const day = cursor ?? anchor ?? 0;
	const first = Math.min(anchor ?? day, day);
	const last = Math.max(anchor ?? day, day);
	const date = (i: number) => formatDueDate(addDays(windowStart, i));
	const duration = last - first + 1;
	const preview =
		anchor === null
			? `Set dates · ${date(day)}`
			: `${date(first)} – ${date(last)} · ${duration} ${duration === 1 ? "day" : "days"}`;
	return (
		<button
			type="button"
			aria-label={`Schedule ${label}`}
			aria-description="Drag or select two dates. Use arrow keys and Enter. Escape cancels."
			className="group relative h-full w-full touch-auto cursor-crosshair select-none text-left text-xs text-muted hover:bg-primary-50/50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus"
			onFocus={() => setCursor((c) => c ?? 0)}
			onBlur={cancel}
			onPointerDown={(e) => {
				if (e.button !== 0 || press.current) return;
				const day = column(e);
				e.currentTarget.focus({ preventScroll: true });
				e.currentTarget.setPointerCapture?.(e.pointerId);
				press.current = { id: e.pointerId, day, second: anchor !== null };
				setAnchor(anchor ?? day);
				setCursor(day);
			}}
			onPointerMove={(e) => {
				if (
					e.pointerType === "touch" &&
					press.current &&
					column(e) !== press.current.day
				) {
					cancel();
					return;
				}
				if (!press.current || press.current.id === e.pointerId)
					setCursor(column(e));
			}}
			onPointerLeave={() => {
				if (!press.current && anchor === null) setCursor(null);
			}}
			onPointerCancel={cancel}
			onLostPointerCapture={() => {
				if (press.current) cancel();
			}}
			onPointerUp={(e) => {
				const down = press.current;
				if (!down || down.id !== e.pointerId) return;
				press.current = null;
				const end = column(e);
				// A touch swipe scrolls the calendar. Only separate taps choose dates.
				if (e.pointerType === "touch" && down.day !== end) {
					cancel();
					return;
				}
				if (down.second || down.day !== end) finish(anchor ?? down.day, end);
				else setCursor(end);
			}}
			onClick={(e) => {
				if (e.detail === 0) choose(day);
			}}
			onKeyDown={(e) => {
				if (e.key === "Escape") {
					cancel();
					e.stopPropagation();
					e.preventDefault();
					return;
				}
				if (press.current) return;
				switch (e.key) {
					case "ArrowRight":
						setCursor(clamp(day + 1));
						break;
					case "ArrowLeft":
						setCursor(clamp(day - 1));
						break;
					case "Home":
						setCursor(0);
						break;
					case "End":
						setCursor(days - 1);
						break;
					case "Enter":
					case " ":
						if (!e.repeat) choose(day);
						break;
					default:
						return;
				}
				e.preventDefault();
			}}
		>
			{cursor === null ? (
				<span className="sticky left-(--gantt-sidebar-width) px-2 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 any-pointer-coarse:opacity-100">
					Set dates
				</span>
			) : (
				<>
					{anchor === null ? (
						<span
							aria-hidden
							className="pointer-events-none absolute top-1/2 z-10 size-3 -translate-1/2 rounded-full border-2 border-primary-600 bg-white"
							style={{ left: `${((day + 0.5) * 100) / days}%` }}
						/>
					) : (
						<span
							aria-hidden
							className={`pointer-events-none absolute z-10 overflow-hidden rounded-full ${barClass}`}
							style={ganttBarBox(first, duration)}
						>
							<GanttBarContent
								{...content}
								start={addDays(windowStart, first)}
								end={addDays(windowStart, last)}
							/>
						</span>
					)}
					<span
						role="status"
						className="pointer-events-none absolute bottom-[calc(100%-4px)] z-30 w-max rounded-md bg-ink px-2 py-1 text-white shadow-sm"
						style={{
							left: `clamp(6rem,${((day + 0.5) * 100) / days}%,calc(100% - 6rem))`,
							transform: "translateX(-50%)",
						}}
					>
						{preview}
					</span>
				</>
			)}
		</button>
	);
}
