import type { Ref } from "react";
import {
	TaskTitleEditor,
	type TaskTitleEditorHandle,
} from "../../shared/TaskTitleEditor";
import type { TaskFieldCommandDefinition } from "../../shared/taskFieldDefinitions";
import type {
	TaskMetadataAction,
	TaskMetadataDraft,
} from "../../shared/taskMetadataDraft";
import { FOCUS_RING } from "./myWorkNewTaskStyles";
import type { NewTaskFormError } from "./useMyWorkNewTask";

export function TitleBlock({
	editorRef,
	fields,
	draft,
	dispatch,
	fieldErrors,
	description,
	onDescriptionChange,
	onTitleFilled,
}: {
	editorRef: Ref<TaskTitleEditorHandle>;
	fields: TaskFieldCommandDefinition[];
	draft: TaskMetadataDraft;
	dispatch: (action: TaskMetadataAction) => void;
	fieldErrors: Record<string, string>;
	description: string;
	onDescriptionChange: (value: string) => void;
	onTitleFilled: (filled: boolean) => void;
}) {
	return (
		<div data-field-error={fieldErrors.title ?? undefined}>
			{/* Escape that only deselects a title chip must not reach the
			    dialog's document-level Escape handler and close the dialog. */}
			<div
				onKeyDown={(event) => {
					if (
						event.key === "Escape" &&
						event.target instanceof HTMLTextAreaElement &&
						event.currentTarget.querySelector('[data-selected="true"]')
					) {
						event.stopPropagation();
					}
				}}
			>
				<TaskTitleEditor
					ref={editorRef}
					fields={fields}
					draft={draft}
					dispatch={dispatch}
					placeholder="Task title"
					fieldErrors={fieldErrors}
					suppressPlainEnter
					layeredEscape
					onTitleChange={(plain) => onTitleFilled(plain.trim().length > 0)}
				/>
			</div>
			<label htmlFor="my-work-new-task-description" className="sr-only">
				Description
			</label>
			<textarea
				id="my-work-new-task-description"
				value={description}
				onChange={(e) => onDescriptionChange(e.target.value)}
				rows={3}
				placeholder="Add description…"
				className="mt-2 w-full resize-none border-0 bg-transparent text-neutral-700 text-sm placeholder:text-neutral-500 focus:outline-none"
			/>
		</div>
	);
}

export function FieldMessages({
	fieldErrors,
}: {
	fieldErrors: Record<string, string>;
}) {
	const messages = Object.entries(fieldErrors).filter(
		([field]) => field !== "columnId",
	);
	if (messages.length === 0) return null;
	return (
		<ul role="alert" className="font-medium text-error-900 text-xs">
			{messages.map(([field, message]) => (
				<li key={field}>{message}</li>
			))}
		</ul>
	);
}

export function Footer({
	error,
	pending,
	canSubmit,
	onClose,
}: {
	error: NewTaskFormError | null;
	pending: boolean;
	canSubmit: boolean;
	onClose: () => void;
}) {
	return (
		<div className="flex items-center justify-end gap-3 border-neutral-200 border-t px-4 py-3 md:px-5">
			{error && (
				<p role="alert" className="mr-auto font-medium text-error-900 text-sm">
					{error.message}
				</p>
			)}
			<button
				type="button"
				onClick={onClose}
				disabled={pending}
				className={`rounded-full px-3 py-1.5 text-neutral-700 text-sm transition-colors hover:bg-neutral-100 ${FOCUS_RING}`}
			>
				Cancel
			</button>
			<button
				type="submit"
				disabled={!canSubmit}
				className={`bg-ink px-3 py-1.5 text-sm text-white hover:bg-neutral-900 font-semibold rounded-full shadow-sm transition-[background-color,box-shadow,translate] hover:shadow-md hover:-translate-y-px motion-reduce:transition-none motion-reduce:hover:translate-y-0 ${FOCUS_RING} disabled:bg-neutral-100 disabled:text-neutral-500 disabled:shadow-none disabled:translate-y-0 disabled:cursor-not-allowed`}
			>
				Create task
			</button>
		</div>
	);
}
