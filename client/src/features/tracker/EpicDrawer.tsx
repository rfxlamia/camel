import { ArrowLeft } from "lucide-react";
import {
	type KeyboardEvent,
	type RefObject,
	useEffect,
	useId,
	useRef,
	useState,
} from "react";
import { useBlocker } from "react-router";
import {
	buttonGhostClass,
	buttonSecondaryClass,
} from "../../shared/atomClasses";
import { ModalDialog } from "../../shared/ModalDialog";
import { rollup } from "../../shared/trackerRollup";
import { FormField, Input, Select, Textarea } from "../../shared/ui";
import { EpicActionsMenu } from "./EpicActionsMenu";
import { EpicDrawerTasks } from "./EpicDrawerTasks";
import { EpicLeaveDialog } from "./EpicLeaveDialog";
import { EpicDates, EpicOrder } from "./EpicSchedule";
import { canOfferDone, EPIC_STATES } from "./epicState";
import type {
	EpicState,
	TrackerEpic,
	TrackerProject,
	TrackerVocabulary,
	WorkItem,
} from "./trackerTypes";
import { type SaveEpic, useEpicDraft } from "./useEpicDraft";

interface Props {
	/** The Epic at its latest version. Render the drawer under its id as `key`. */
	epic: TrackerEpic;
	/** The Epic's Tasks, in list order. */
	items: WorkItem[];
	statuses: TrackerVocabulary[];
	/** The workspace's projects; the Epic can move to another one. */
	projects: TrackerProject[];
	showEstimates: boolean;
	save: SaveEpic;
	/** The project's Epics in saved order, to place this one among them. */
	siblings: TrackerEpic[];
	/** Puts the Epic after another one (`null`: first), on this version. */
	onReorder: (afterEpicId: number | null, version: number) => Promise<void>;
	/** Starts a new Task in this Epic, after the drawer closed. */
	onAddTask: () => void;
	/** The same for a move to another project (#478). */
	onMove: (epic: TrackerEpic, project: TrackerProject) => void;
	/** Filters Planning to this Epic, after the drawer closed. */
	onShowInPlanning: () => void;
	/** Back to the list the Epic was chosen from. */
	onBack?: () => void;
	onClose: () => void;
	returnFocusRef?: RefObject<HTMLElement | null>;
}

/** A way out of the drawer: what happens once it may go, or when it stays. */
interface Exit {
	go: () => void;
	stay?: () => void;
}

const TITLE_MISSING = "Enter a title for this epic.";

/** One Epic beside the page, edited in place (#602). */
export function EpicDrawer({
	epic,
	items,
	statuses,
	projects,
	showEstimates,
	save,
	siblings,
	onReorder,
	onAddTask,
	onMove,
	onShowInPlanning,
	onBack,
	onClose,
	returnFocusRef,
}: Props) {
	const id = useId();
	const progress = rollup(items);
	const draft = useEpicDraft(epic, save);
	const { values, saving, unsaved, error, titleMissing } = draft;
	const exitRef = useRef<Exit | null>(null);
	const [asking, setAsking] = useState(false);
	const [moving, setMoving] = useState(false);
	const reorder = async (afterEpicId: number | null) => {
		setMoving(true);
		try {
			await onReorder(afterEpicId, draft.latest().version);
		} finally {
			setMoving(false);
		}
	};

	const settle = (outcome: "go" | "stay") => {
		const exit = exitRef.current;
		exitRef.current = null;
		setAsking(false);
		exit?.[outcome]?.();
	};

	/** Every way out saves first, and asks when that did not work. */
	const leave = async (exit: Exit) => {
		const earlier = exitRef.current;
		exitRef.current = exit;
		if (earlier) {
			// The newest way out wins; the first one's save is still running. The
			// router holds one navigation, so a second one took the first's place
			// already, and cancelling the first would cancel both.
			if (!exit.stay) earlier.stay?.();
			return;
		}
		if (await draft.flush()) settle("go");
		else setAsking(true);
	};

	/** Closes first, so only the action's own message shows. */
	const closeAnd = (action: (epic: TrackerEpic) => void) =>
		void leave({
			go: () => {
				onClose();
				action(draft.latest());
			},
		});

	const blocker = useBlocker(
		() => exitRef.current !== null || draft.isUnsaved(),
	);
	// biome-ignore lint/correctness/useExhaustiveDependencies: once per blocked navigation.
	useEffect(() => {
		if (blocker.state !== "blocked") return;
		void leave({ go: blocker.proceed, stay: blocker.reset });
	}, [blocker]);

	const pending = saving || unsaved;
	useEffect(() => {
		if (!pending) return;
		const warn = (event: BeforeUnloadEvent) => event.preventDefault();
		window.addEventListener("beforeunload", warn);
		return () => window.removeEventListener("beforeunload", warn);
	}, [pending]);

	const saveOnEnter = (event: KeyboardEvent) => {
		if (event.key !== "Enter" || !(event.metaKey || event.ctrlKey)) return;
		event.preventDefault();
		void draft.commit();
	};
	const status = saving
		? "Saving…"
		: unsaved
			? "Unsaved changes"
			: "All changes saved";

	return (
		<>
			<ModalDialog
				title={epic.key}
				busy={false}
				placement="right"
				onClose={() => void leave({ go: onClose })}
				returnFocusRef={returnFocusRef}
				actions={
					<EpicActionsMenu
						epic={epic}
						projects={projects.filter(({ id }) => id !== epic.projectId)}
						onStart={closeAnd}
						onMove={onMove}
					/>
				}
			>
				{onBack && (
					<button
						type="button"
						onClick={() => void leave({ go: onBack })}
						className={`${buttonGhostClass} mt-2 -ml-2 self-start any-pointer-coarse:min-h-11`}
					>
						<ArrowLeft size={14} aria-hidden />
						Back to all epics
					</button>
				)}
				<div className="mt-4 flex flex-col gap-4 pb-6">
					<FormField
						id={`${id}-title`}
						label="Title"
						error={titleMissing ? TITLE_MISSING : undefined}
					>
						{(field) => (
							<Input
								{...field}
								value={values.title}
								required
								onChange={(event) => draft.edit("title", event.target.value)}
								onBlur={() => void draft.commit()}
								onKeyDown={saveOnEnter}
								className="w-full"
							/>
						)}
					</FormField>
					<FormField id={`${id}-state`} label="State">
						{(field) => (
							<Select
								{...field}
								value={values.state}
								onChange={(event) => {
									draft.edit("state", event.target.value as EpicState);
									void draft.commit();
								}}
								className="w-44"
							>
								{EPIC_STATES.map(({ value, label }) => (
									<option
										key={value}
										value={value}
										disabled={value === "done" && !canOfferDone(epic, progress)}
									>
										{label}
									</option>
								))}
							</Select>
						)}
					</FormField>
					<EpicDates
						id={id}
						startDate={values.startDate}
						targetDate={values.targetDate}
						onChange={draft.edit}
						onCommit={() => void draft.commit()}
					/>
					<EpicOrder
						epic={epic}
						siblings={siblings}
						busy={moving || saving || unsaved}
						onMove={(after) => void reorder(after)}
					/>
					<FormField id={`${id}-description`} label="Description">
						{(field) => (
							<Textarea
								{...field}
								value={values.description}
								rows={6}
								placeholder="What should be true when it's done?"
								onChange={(event) =>
									draft.edit("description", event.target.value)
								}
								onBlur={() => void draft.commit()}
								onKeyDown={saveOnEnter}
								className="w-full"
							/>
						)}
					</FormField>
					<EpicDrawerTasks
						progress={progress}
						items={items}
						statuses={statuses}
						showEstimates={showEstimates}
						onAddTask={
							values.state === "done" ? undefined : () => closeAnd(onAddTask)
						}
						onShowInPlanning={() => closeAnd(onShowInPlanning)}
					/>
				</div>
				<div className="sticky -bottom-4 -mx-4 mt-auto -mb-4 flex min-h-14 items-center justify-between gap-3 border-line border-t bg-elevated px-4 py-2 text-sm">
					{error && !saving ? (
						<p role="alert" className="text-error-700">
							{error}
						</p>
					) : (
						<p role="status" className="text-muted">
							{status}
						</p>
					)}
					{error && unsaved && !saving && (
						<button
							type="button"
							onClick={() => void draft.retry()}
							className={`${buttonSecondaryClass} shrink-0 any-pointer-coarse:min-h-11`}
						>
							Try again
						</button>
					)}
				</div>
			</ModalDialog>
			{asking && (
				<EpicLeaveDialog
					reason={
						error ?? (titleMissing ? TITLE_MISSING : "Something isn't saved.")
					}
					onStay={() => settle("stay")}
					onDiscard={() => {
						draft.discard();
						settle("go");
					}}
				/>
			)}
		</>
	);
}
