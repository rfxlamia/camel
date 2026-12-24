import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import {
	buttonGhostClass,
	buttonPrimaryClass,
	buttonSecondaryClass,
} from "../../shared/atomClasses";
import { Avatar } from "../../shared/TrackerGlyphs";
import {
	EstimateTimeFields,
	type TimeText,
	timeText,
} from "./EstimateTimeFields";
import { formatMinutes, readTime } from "./estimateTime";
import type { EstimatePerson } from "./trackerTypes";

/** Why a save did not happen, and the time the next one replaces. */
export interface RefusedPart {
	error: string;
	from: number | null;
}

interface Editing {
	text: TimeText;
	/** The time shown when the form opened, so an unseen change is refused. */
	from: number | null;
	error: string | null;
	/** The fields hold no time, as opposed to a refused save. */
	invalid: boolean;
}

const touch = "any-pointer-coarse:min-h-11";

/** One assignee's time, with fields for those who may change it. */
export function EstimatePartRow({
	person,
	canEdit,
	onSave,
}: {
	person: EstimatePerson;
	canEdit: boolean;
	/** Resolves to null once saved. */
	onSave: (
		minutes: number | null,
		from: number | null,
	) => Promise<RefusedPart | null>;
}) {
	const [editing, setEditing] = useState<Editing | null>(null);
	const [saving, setSaving] = useState(false);
	const savingRef = useRef(false);
	const hoursRef = useRef<HTMLInputElement>(null);
	const openRef = useRef<HTMLButtonElement>(null);
	const errorId = useId();
	const open = editing !== null;

	const wasOpen = useRef(false);
	useEffect(() => {
		if (open) {
			hoursRef.current?.focus();
			hoursRef.current?.select();
		} else if (wasOpen.current) openRef.current?.focus();
		wasOpen.current = open;
	}, [open]);

	const save = async (minutes: number | null) => {
		if (!editing || savingRef.current) return;
		savingRef.current = true;
		setSaving(true);
		const refused = await onSave(minutes, editing.from);
		savingRef.current = false;
		setSaving(false);
		setEditing((now) =>
			refused && now ? { ...now, ...refused, invalid: false } : null,
		);
	};

	const submit = (event: FormEvent) => {
		event.preventDefault();
		if (!editing) return;
		const time = readTime(editing.text.hours, editing.text.minutes);
		if ("error" in time)
			setEditing({ ...editing, error: time.error, invalid: true });
		else void save(time.minutes);
	};

	return (
		<li className="py-2">
			<div className="flex min-h-9 items-center gap-3">
				<Avatar name={person.displayName} size={22} />
				<span className="min-w-0 flex-1 truncate text-content text-sm">
					{person.displayName}
				</span>
				<span
					className={`text-sm tabular-nums ${person.minutes === null ? "text-muted" : "text-content"}`}
				>
					{person.minutes === null
						? "Not estimated"
						: formatMinutes(person.minutes)}
				</span>
				{canEdit && !editing && (
					<button
						ref={openRef}
						type="button"
						className={`${buttonGhostClass} ${touch}`}
						onClick={() =>
							setEditing({
								text: timeText(person.minutes),
								from: person.minutes,
								error: null,
								invalid: false,
							})
						}
					>
						{person.minutes === null ? "Set" : "Change"}
						<span className="sr-only"> {person.displayName}'s estimate</span>
					</button>
				)}
			</div>
			{canEdit && editing && (
				<form
					onSubmit={submit}
					noValidate
					aria-label={`${person.displayName}'s estimate`}
					className="mt-2 flex flex-wrap items-end gap-2"
				>
					<EstimateTimeFields
						value={editing.text}
						onChange={(text) => setEditing({ ...editing, text })}
						invalid={editing.invalid}
						errorId={editing.error ? errorId : undefined}
						hoursRef={hoursRef}
					/>
					<button type="submit" className={`${buttonPrimaryClass} ${touch}`}>
						{saving ? "Saving…" : "Save"}
					</button>
					{editing.from !== null && (
						<button
							type="button"
							className={`${buttonSecondaryClass} ${touch}`}
							onClick={() => void save(null)}
						>
							Clear
						</button>
					)}
					<button
						type="button"
						className={`${buttonGhostClass} ${touch}`}
						onClick={() => {
							if (!savingRef.current) setEditing(null);
						}}
					>
						Cancel
					</button>
					{editing.error && (
						<p
							id={errorId}
							role="alert"
							className="w-full text-error-900 text-sm"
						>
							{editing.error}
						</p>
					)}
				</form>
			)}
		</li>
	);
}
