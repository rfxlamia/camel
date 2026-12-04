import { useEffect, useMemo, useRef, useState } from "react";
import {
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
import { MyWorkNewTaskTargetFields } from "./MyWorkNewTaskTargetFields";
import type { CatalogRetryKey, useMyWorkNewTask } from "./useMyWorkNewTask";
import { useMyWorkNewTaskPruning } from "./useMyWorkNewTaskPruning";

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

export function MyWorkNewTaskDialogBody({
	form,
	retryRef,
	escapeRef,
	onClose,
}: {
	form: Form;
	retryRef: { current: ((key: CatalogRetryKey) => void) | undefined };
	escapeRef: { current: (() => boolean) | undefined };
	onClose: () => void;
}) {
	const { workspaces } = useWorkspace();
	const catalogs = useTaskMetadataCatalogs();
	const { retry } = catalogs;
	useEffect(() => {
		retryRef.current = retry;
		return () => {
			retryRef.current = undefined;
		};
	}, [retryRef, retry]);
	useMyWorkNewTaskPruning(catalogs, form.draft, form.dispatchMetadata);
	const editorRef = useRef<TaskTitleEditorHandle>(null);
	const [description, setDescription] = useState("");
	const [titleFilled, setTitleFilled] = useState(false);
	const [openPicker, setOpenPicker] = useState<TrackerCreatePickerName | null>(
		null,
	);
	useEffect(() => {
		escapeRef.current = () => {
			if (openPicker) {
				setOpenPicker(null);
				return true;
			}
			return editorRef.current?.peelEscapeLayer() ?? false;
		};
		return () => {
			escapeRef.current = undefined;
		};
	}, [escapeRef, openPicker]);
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
					disabled={form.pending}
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
