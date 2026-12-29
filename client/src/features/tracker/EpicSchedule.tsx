// #633: when an Epic starts and when it should be done, and where it stands among the project's Epics.
import { ChevronDown, ChevronUp } from "lucide-react";
import { buttonSecondaryClass } from "../../shared/atomClasses";
import { FormField, Input } from "../../shared/ui";
import type { TrackerEpic } from "./trackerTypes";

interface DatesProps {
	id: string;
	startDate: string | null;
	targetDate: string | null;
	onChange: (field: "startDate" | "targetDate", value: string | null) => void;
	onCommit: () => void;
}

/** An emptied date input answers "", which the server reads as no date. */
export function EpicDates({
	id,
	startDate,
	targetDate,
	onChange,
	onCommit,
}: DatesProps) {
	const field = (
		name: "startDate" | "targetDate",
		label: string,
		value: string | null,
	) => (
		<FormField id={`${id}-${name}`} label={label}>
			{(props) => (
				<Input
					{...props}
					type="date"
					value={value ?? ""}
					onChange={(event) => {
						onChange(name, event.target.value || null);
						// A browser answers "" while one part of the date is
						// being retyped, so only a whole date is saved at once.
						if (event.target.value) onCommit();
					}}
					onBlur={onCommit}
					className="w-44"
				/>
			)}
		</FormField>
	);
	return (
		<div className="flex flex-wrap gap-4">
			{field("startDate", "Start date", startDate)}
			{field("targetDate", "Target date", targetDate)}
		</div>
	);
}

interface OrderProps {
	epic: TrackerEpic;
	/** The project's Epics in saved order. */
	siblings: TrackerEpic[];
	/** Nothing moves while a save or a move is running. */
	busy: boolean;
	/** `null` puts the Epic first. */
	onMove: (afterEpicId: number | null) => void;
}

const BUTTON = `${buttonSecondaryClass} any-pointer-coarse:min-h-11 any-pointer-coarse:min-w-11`;

/** Position N of M, with a step earlier and a step later. */
export function EpicOrder({ epic, siblings, busy, onMove }: OrderProps) {
	const index = siblings.findIndex(({ id }) => id === epic.id);
	if (index === -1 || siblings.length < 2) return null;
	const last = siblings.length - 1;
	return (
		<div className="flex flex-wrap items-center gap-3">
			<p role="status" aria-live="polite" className="text-sm tabular-nums">
				Position {index + 1} of {siblings.length}
			</p>
			<button
				type="button"
				aria-label={`Move ${epic.key} earlier`}
				disabled={busy || index === 0}
				onClick={() => onMove(index >= 2 ? siblings[index - 2]!.id : null)}
				className={BUTTON}
			>
				<ChevronUp size={14} aria-hidden />
				Earlier
			</button>
			<button
				type="button"
				aria-label={`Move ${epic.key} later`}
				disabled={busy || index === last}
				onClick={() => onMove(siblings[index + 1]!.id)}
				className={BUTTON}
			>
				<ChevronDown size={14} aria-hidden />
				Later
			</button>
		</div>
	);
}
