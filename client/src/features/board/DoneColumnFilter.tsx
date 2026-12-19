import { CalendarDays } from "lucide-react";
import {
	type FocusEvent,
	useCallback,
	useEffect,
	useId,
	useRef,
	useState,
} from "react";
import { createPortal } from "react-dom";
import { Chip, Input } from "../../shared/ui";
import {
	type AnchoredPopoverCloseReason,
	useAnchoredPopover,
} from "../../shared/useAnchoredPopover";
import { validDateOnly } from "../../shared/workspaceDates";
import type {
	CompletionPreset,
	CompletionSelection,
} from "./doneCompletionFilter";

const OPTIONS: ReadonlyArray<readonly [CompletionPreset, string]> = [
	["semua", "Semua"],
	["hari-ini", "Hari ini"],
	["kemarin", "Kemarin"],
	["minggu-ini", "Minggu ini"],
	["rentang", "Rentang tanggal"],
];

const MONTHS = [
	"Jan",
	"Feb",
	"Mar",
	"Apr",
	"May",
	"Jun",
	"Jul",
	"Aug",
	"Sep",
	"Oct",
	"Nov",
	"Dec",
];

const PANEL_WIDTH = 320;
const PANEL_HEIGHT = 280;

function dayMonth(iso: string): string | null {
	const valid = validDateOnly(iso);
	if (!valid) return null;
	const [, month, day] = valid.split("-").map(Number);
	const name = MONTHS[month - 1];
	if (!name || day === undefined) return null;
	return `${day} ${name}`;
}

/** Quiet when every card is shown. A set filter names itself on the pill. */
function triggerText(value: CompletionSelection): string | null {
	if (value.preset === "semua") return null;
	const named = OPTIONS.find(([preset]) => preset === value.preset);
	if (value.preset !== "rentang") return named?.[1] ?? null;
	const start = value.start ? dayMonth(value.start) : null;
	const end = value.end ? dayMonth(value.end) : null;
	if (start && end) return `${start} – ${end}`;
	return "Rentang";
}

function triggerClass(open: boolean, active: boolean): string {
	const tone = active
		? "bg-white text-primary-700"
		: open
			? "bg-neutral-900/5 text-ink"
			: "text-neutral-600 hover:text-ink";
	return [
		"inline-flex h-7 shrink-0 items-center justify-center gap-1 rounded-full text-sm font-semibold",
		"transition-[scale,background-color,color] duration-150 ease-out",
		"hover:bg-neutral-900/5",
		"focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600",
		"active:scale-[.97] motion-reduce:transition-none",
		active ? "max-w-36 px-2" : "size-7",
		tone,
	].join(" ");
}

export default function DoneColumnFilter({
	value,
	onChange,
}: {
	value: CompletionSelection;
	onChange: (next: CompletionSelection) => void;
}) {
	const [open, setOpen] = useState(false);
	const triggerRef = useRef<HTMLButtonElement>(null);
	const panelRef = useRef<HTMLDivElement>(null);
	const panelId = useId();
	const label = triggerText(value);
	const handleClose = useCallback((reason: AnchoredPopoverCloseReason) => {
		setOpen(false);
		if (reason === "escape") triggerRef.current?.focus();
	}, []);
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
	}, [open]);

	const pick = (preset: CompletionPreset) => {
		onChange({ ...value, preset });
		if (preset !== "rentang") setOpen(false);
	};

	// Tabbing out closes. A null target (window blur) does not. The panel is
	// portaled, so the check cannot use a wrapper around the trigger.
	const onPanelBlur = (event: FocusEvent<HTMLDivElement>) => {
		const next = event.relatedTarget;
		if (!(next instanceof Node)) return;
		if (panelRef.current?.contains(next)) return;
		if (triggerRef.current?.contains(next)) return;
		setOpen(false);
	};

	return (
		<>
			<button
				ref={triggerRef}
				type="button"
				aria-label={label ? `Completion date, ${label}` : "Completion date"}
				aria-expanded={open}
				aria-controls={open ? panelId : undefined}
				onClick={() => setOpen((current) => !current)}
				className={triggerClass(open, label !== null)}
			>
				<CalendarDays size={15} aria-hidden />
				{label && <span className="truncate">{label}</span>}
			</button>
			{open &&
				createPortal(
					<div
						ref={panelRef}
						id={panelId}
						role="group"
						aria-label="Completion date"
						style={style}
						onBlur={onPanelBlur}
						className="flex max-h-[calc(100vh-16px)] w-80 flex-col gap-3 overflow-y-auto rounded-lg border border-neutral-200 bg-white p-3 shadow-lg transition-[opacity,scale] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] starting:scale-[.97] starting:opacity-0 motion-reduce:transition-none"
					>
						<div className="flex flex-wrap gap-1.5">
							{OPTIONS.map(([preset, text]) => (
								<Chip
									key={preset}
									selected={value.preset === preset}
									onClick={() => pick(preset)}
								>
									{text}
								</Chip>
							))}
						</div>
						{value.preset === "rentang" && (
							<div className="flex flex-col gap-2 border-t border-neutral-200 pt-3">
								<label className="flex flex-col gap-1 text-xs font-semibold text-neutral-700">
									Dari
									<Input
										variant="compact"
										className="w-full"
										type="date"
										value={value.start ?? ""}
										onChange={(event) =>
											onChange({ ...value, start: event.target.value })
										}
									/>
								</label>
								<label className="flex flex-col gap-1 text-xs font-semibold text-neutral-700">
									Sampai
									<Input
										variant="compact"
										className="w-full"
										type="date"
										value={value.end ?? ""}
										onChange={(event) =>
											onChange({ ...value, end: event.target.value })
										}
									/>
								</label>
							</div>
						)}
					</div>,
					document.body,
				)}
		</>
	);
}
