import { type RefObject, useEffect, useId, useRef, useState } from "react";
import { ModalDialog } from "../../shared/ModalDialog";
import { useShowToast } from "../../shared/ToastContext";
import { isCanceled, isCompleted } from "../../shared/trackerRollup";
import { FormField, Select } from "../../shared/ui";
import { failureStatus, versionedSaveError } from "./projectSaveError";
import { BACKLOG, isClosedTask } from "./sprintPlanning";
import {
	primaryButtonClass,
	secondaryButtonClass,
} from "./trackerDialogButtons";
import type { SprintDestination, SprintEnding } from "./trackerSprintApi";
import type { TrackerSprint, WorkItem } from "./trackerTypes";

interface Props {
	/** Its latest state, also once it has ended. */
	sprint: TrackerSprint;
	/** The Tasks in it, in order. */
	items: WorkItem[];
	/** Where open Tasks can go. */
	planned: TrackerSprint[];
	onEnd: (ending: SprintEnding) => Promise<unknown>;
	onClose: () => void;
	/** Gets the focus once the sprint, and so the button that opened this, is gone. */
	focusAfterRef: RefObject<HTMLElement | null>;
}

const SAME = "same";
const NONE = "none";
const NEW = "new";
const toDestination = (value: string): SprintDestination =>
	value === NONE ? null : value === NEW ? NEW : Number(value);

function Destinations({
	chosen,
	planned,
}: {
	chosen: string;
	planned: TrackerSprint[];
}) {
	const known =
		[SAME, NONE, NEW].includes(chosen) ||
		planned.some(({ id }) => String(id) === chosen);
	return (
		<>
			<option value={NONE}>{BACKLOG}</option>
			{planned.map(({ id, name }) => (
				<option key={id} value={id}>
					{name}
				</option>
			))}
			<option value={NEW}>New sprint</option>
			{/* Kept, so that nobody's choice changes without a word. */}
			{!known && <option value={chosen}>No longer available</option>}
		</>
	);
}

/** Shows what a running sprint achieved, and ends it (#409). */
export function TrackerSprintEndDialog({
	sprint,
	items,
	planned,
	onEnd,
	onClose,
	focusAfterRef,
}: Props) {
	const showToast = useShowToast();
	const fieldId = useId();
	const returnFocusRef = useRef<HTMLElement | null>(null);
	const allRef = useRef<HTMLSelectElement>(null);
	const [all, setAll] = useState(NONE);
	/** Choices of single Tasks, by id. */
	const [own, setOwn] = useState<Record<number, string>>({});
	const savingRef = useRef(false);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const openTasks = items.filter((item) => !isClosedTask(item));
	const completed = items.filter(isCompleted).length;
	const canceled = items.filter(isCanceled).length;

	// While saving, a live event may tell of this very end before the answer does.
	const endedElsewhere = sprint.state !== "running" && !saving;
	useEffect(() => {
		if (!endedElsewhere) return;
		returnFocusRef.current = focusAfterRef.current;
		showToast("This sprint has ended.", "error");
		onClose();
	}, [endedElsewhere, focusAfterRef, showToast, onClose]);

	const end = async () => {
		if (savingRef.current) return;
		savingRef.current = true;
		setSaving(true);
		setError(null);
		try {
			await onEnd({
				version: sprint.version,
				moveTo: openTasks.length > 0 ? toDestination(all) : null,
				tasks: openTasks.flatMap(({ id }) =>
					(own[id] ?? SAME) === SAME
						? []
						: [{ id, moveTo: toDestination(own[id]) }],
				),
			});
			returnFocusRef.current = focusAfterRef.current;
			showToast(`${sprint.name} ended.`, "success");
			onClose();
		} catch (err) {
			setError(
				failureStatus(err) === 404
					? "This sprint is no longer available."
					: versionedSaveError(
							err,
							"Couldn't end the sprint.",
							"Someone else changed this sprint first. Check it, then end it again.",
						),
			);
			setSaving(false);
		} finally {
			savingRef.current = false;
		}
	};

	return (
		<ModalDialog
			title={`End ${sprint.name}?`}
			busy={saving}
			onClose={onClose}
			initialFocusRef={allRef}
			returnFocusRef={returnFocusRef}
		>
			<p role="status" className="mt-2 text-content text-sm tabular-nums">
				{completed} completed, {canceled} canceled, {openTasks.length} open.
			</p>
			<p className="mt-1 text-muted text-sm">
				An ended sprint keeps its results and can't be started again.
				{openTasks.length === 0 && " No tasks need to move."}
			</p>
			{openTasks.length > 0 && (
				<div className="mt-4 flex flex-col gap-4">
					<FormField id={fieldId} label="Move open tasks to">
						{(field) => (
							<Select
								{...field}
								ref={allRef}
								value={all}
								disabled={saving}
								onChange={(event) => setAll(event.target.value)}
							>
								<Destinations chosen={all} planned={planned} />
							</Select>
						)}
					</FormField>
					<ul
						aria-label="Open tasks"
						className="flex flex-col gap-3 border-line border-t pt-3"
					>
						{openTasks.map(({ id, key, title }) => (
							<li key={id}>
								<FormField
									id={`${fieldId}-${id}`}
									label={
										<span className="font-normal text-content wrap-anywhere">
											<span className="text-muted text-xs tabular-nums">
												{key}
											</span>{" "}
											{title}
										</span>
									}
								>
									{(field) => (
										<Select
											{...field}
											variant="compact"
											value={own[id] ?? SAME}
											disabled={saving}
											onChange={(event) =>
												setOwn((prev) => ({
													...prev,
													[id]: event.target.value,
												}))
											}
										>
											<option value={SAME}>Same as above</option>
											<Destinations
												chosen={own[id] ?? SAME}
												planned={planned}
											/>
										</Select>
									)}
								</FormField>
							</li>
						))}
					</ul>
				</div>
			)}
			{error && (
				<p role="alert" className="mt-3 text-error-700 text-sm">
					{error}
				</p>
			)}
			<div className="mt-4 flex flex-wrap justify-end gap-2">
				<button
					type="button"
					aria-disabled={saving}
					onClick={() => {
						if (!saving) onClose();
					}}
					className={secondaryButtonClass}
				>
					Cancel
				</button>
				<button
					type="button"
					aria-disabled={saving}
					onClick={() => void end()}
					className={primaryButtonClass}
				>
					End sprint
				</button>
			</div>
		</ModalDialog>
	);
}
