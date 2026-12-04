import { X } from "lucide-react";
import { useCallback, useMemo, useRef, useState } from "react";
import {
	TaskMetadataCatalogProvider,
	type TaskMetadataCatalogs,
	useTaskMetadataCatalogs,
} from "../../shared/TaskMetadataCatalogProvider";
import {
	TaskTitleEditor,
	type TaskTitleEditorHandle,
} from "../../shared/TaskTitleEditor";
import type { TaskFieldCommandDefinition } from "../../shared/taskFieldDefinitions";
import {
	getBoardTaskFieldDefinitions,
	getTrackerTaskFieldDefinitions,
} from "../../shared/taskFieldDefinitions";
import { useWorkspace } from "../../shared/WorkspaceContext";
import {
	TrackerCreateMetadataFields,
	type TrackerCreatePickerName,
} from "../tracker";
import { MyWorkNewTaskSuccess } from "./MyWorkNewTaskSuccess";
import { MyWorkNewTaskTargetFields } from "./MyWorkNewTaskTargetFields";
import { isCreatedTaskHiddenByView } from "./myWorkNewTaskVisibility";
import type { MyWorkViewState } from "./myWorkUtils";
import {
	type CatalogRetryKey,
	type CreatedTask,
	useMyWorkNewTask,
} from "./useMyWorkNewTask";
import { useMyWorkNewTaskPruning } from "./useMyWorkNewTaskPruning";

export interface MyWorkNewTaskDialogProps {
	open: boolean;
	onClose: () => void;
	onCreated: (created: CreatedTask) => void;
	onOpen: (created: CreatedTask) => void;
	view: MyWorkViewState;
}

type Form = ReturnType<typeof useMyWorkNewTask>;

const DATE_FIELD_IDS = new Set(["dueDate", "startDate", "endDate"]);

function itemsOf<T>(entry: { status: string; items?: T[] }): T[] {
	return entry.status === "ready" && entry.items ? entry.items : [];
}

function titleFields(
	catalogs: TaskMetadataCatalogs,
	destination: Form["destination"],
): TaskFieldCommandDefinition[] {
	const all =
		destination === "board"
			? getBoardTaskFieldDefinitions(catalogs)
			: getTrackerTaskFieldDefinitions(catalogs);
	return all.filter(
		(f) =>
			!DATE_FIELD_IDS.has(f.id) &&
			!(destination === "board" && f.id === "statusId"),
	);
}

function DialogBody({
	form,
	retryRef,
	onClose,
}: {
	form: Form;
	retryRef: { current: ((key: CatalogRetryKey) => void) | undefined };
	onClose: () => void;
}) {
	const { workspaces } = useWorkspace();
	const catalogs = useTaskMetadataCatalogs();
	retryRef.current = catalogs.retry;
	useMyWorkNewTaskPruning(catalogs, form.draft, form.dispatchMetadata);
	const editorRef = useRef<TaskTitleEditorHandle>(null);
	const [description, setDescription] = useState("");
	const [titleFilled, setTitleFilled] = useState(false);
	const [openPicker, setOpenPicker] = useState<TrackerCreatePickerName | null>(
		null,
	);
	const fields = useMemo(
		() => titleFields(catalogs, form.destination),
		[catalogs, form.destination],
	);

	const fieldMessages = Object.entries(form.fieldErrors).filter(
		([field]) => field !== "columnId",
	);

	const handleSubmit = async (e?: { preventDefault: () => void }) => {
		e?.preventDefault();
		const candidate = editorRef.current?.getSubmitCandidate();
		if (!candidate?.valid) return;
		const text = description.trim();
		await form.submit({
			title: candidate.title,
			...(text ? { description: text } : {}),
		});
	};

	return (
		<form onSubmit={(e) => void handleSubmit(e)}>
			<div className="flex flex-col gap-4 px-4 py-3 md:px-5">
				<MyWorkNewTaskTargetFields
					workspaces={workspaces}
					target={form.target}
					destination={form.destination}
					columns={form.columns}
					columnId={form.columnId}
					statusUnset={form.draft.statusId === null}
					boardAvailable={form.boardAvailable}
					pending={form.pending}
					columnError={form.fieldErrors.columnId}
					onRetryColumns={form.reloadColumns}
					onTargetChange={form.setTarget}
					onColumnChange={form.setColumnId}
				/>
				<div data-field-error={form.fieldErrors.title ?? undefined}>
					<TaskTitleEditor
						ref={editorRef}
						fields={fields}
						draft={form.draft}
						dispatch={form.dispatchMetadata}
						placeholder="Task title"
						fieldErrors={form.fieldErrors}
						suppressPlainEnter
						layeredEscape
						onTitleChange={(plain) => setTitleFilled(plain.trim().length > 0)}
					/>
					<label htmlFor="my-work-new-task-description" className="sr-only">
						Description
					</label>
					<textarea
						id="my-work-new-task-description"
						value={description}
						onChange={(e) => setDescription(e.target.value)}
						rows={3}
						placeholder="Add description…"
						className="mt-2 w-full resize-none border-0 bg-transparent text-neutral-700 text-sm placeholder:text-neutral-500 focus:outline-none"
					/>
				</div>
				<TrackerCreateMetadataFields
					draft={form.draft}
					dispatch={form.dispatchMetadata}
					openPicker={openPicker}
					onOpenPickerChange={setOpenPicker}
					statuses={
						form.destination === "tracker" ? itemsOf(catalogs.status) : []
					}
					priorities={itemsOf(catalogs.priority)}
					labels={itemsOf(catalogs.label)}
					members={itemsOf(catalogs.assignee)}
					projects={itemsOf(catalogs.project)}
					fieldErrors={form.fieldErrors}
				/>
				{fieldMessages.length > 0 && (
					<ul role="alert" className="font-medium text-error-900 text-xs">
						{fieldMessages.map(([field, message]) => (
							<li key={field}>{message}</li>
						))}
					</ul>
				)}
				<p className="text-neutral-600 text-xs">You (always assigned)</p>
			</div>
			<div className="flex items-center justify-end gap-3 border-neutral-200 border-t px-4 py-3 md:px-5">
				{form.error && (
					<p
						role="alert"
						className="mr-auto font-medium text-error-900 text-sm"
					>
						{form.error.message}
					</p>
				)}
				<button
					type="button"
					onClick={onClose}
					className="rounded-md px-3 py-1.5 text-neutral-700 text-sm transition-colors hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
				>
					Cancel
				</button>
				<button
					type="submit"
					disabled={!form.canSubmit || !titleFilled}
					className="rounded-md bg-primary-600 px-3 py-1.5 font-medium text-sm text-white shadow-[0_1px_2px_rgba(0,0,0,0.1)] transition-colors hover:bg-primary-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 disabled:bg-neutral-200 disabled:text-neutral-400 disabled:shadow-none"
				>
					Create task
				</button>
			</div>
		</form>
	);
}

function DialogInner({
	onClose,
	onCreated,
	onOpen,
	view,
}: MyWorkNewTaskDialogProps) {
	const { workspaces } = useWorkspace();
	const [created, setCreated] = useState<CreatedTask | null>(null);
	const handleCreated = useCallback(
		(task: CreatedTask) => {
			setCreated(task);
			onCreated(task);
		},
		[onCreated],
	);
	const retryRef = useRef<((key: CatalogRetryKey) => void) | undefined>(
		undefined,
	);
	const catalogRetry = useCallback(
		(key: CatalogRetryKey) => retryRef.current?.(key),
		[],
	);
	const form = useMyWorkNewTask({ onCreated: handleCreated, catalogRetry });

	return (
		<div className="fixed inset-0 z-50 flex items-end justify-center bg-neutral-900/40 backdrop-blur-[2px] md:items-start md:p-4 md:pt-[10vh]">
			<div
				className="absolute inset-0"
				data-testid="my-work-new-task-backdrop"
				onMouseDown={onClose}
				aria-hidden
			/>
			<div
				role="dialog"
				aria-modal="true"
				aria-labelledby="my-work-new-task-title"
				className="relative flex max-h-[92vh] w-full flex-col overflow-y-auto rounded-t-lg border border-neutral-200 bg-white shadow-[0_16px_48px_rgba(23,42,62,0.18)] md:max-w-xl md:rounded-lg"
			>
				<header className="flex items-center justify-between px-4 pt-3.5 pb-1 md:px-5">
					<h2
						id="my-work-new-task-title"
						className="font-medium text-neutral-900 text-sm"
					>
						New task
					</h2>
					<button
						type="button"
						onClick={onClose}
						aria-label="Close dialog"
						className="rounded-md p-1 text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600"
					>
						<X size={16} aria-hidden />
					</button>
				</header>
				{created ? (
					<MyWorkNewTaskSuccess
						created={created}
						workspaceName={
							workspaces.find((w) => w.id === created.workspaceId)?.name ?? ""
						}
						hiddenByFilters={isCreatedTaskHiddenByView(view, created)}
						onOpen={() => onOpen(created)}
						onCreateAnother={() => {
							form.dispatchMetadata({ type: "reset" });
							setCreated(null);
						}}
						onClose={onClose}
					/>
				) : (
					<TaskMetadataCatalogProvider
						workspaceId={form.target?.workspaceId ?? null}
					>
						<DialogBody form={form} retryRef={retryRef} onClose={onClose} />
					</TaskMetadataCatalogProvider>
				)}
			</div>
		</div>
	);
}

export default function MyWorkNewTaskDialog(props: MyWorkNewTaskDialogProps) {
	if (!props.open) return null;
	return <DialogInner {...props} />;
}
