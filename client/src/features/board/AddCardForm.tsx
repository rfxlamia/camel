import type { Dispatch, Ref } from "react";
import {
	type TaskActionCommandDefinition,
	type TaskFieldCommandDefinition,
	type TaskFileCommandDefinition,
	TaskTitleEditor,
	type TaskTitleEditorHandle,
} from "../../shared/TaskTitleEditor";
import type {
	TaskMetadataAction,
	TaskMetadataDraft,
} from "../../shared/taskMetadataDraft";
import {
	AddCardDetailChips,
	type AddCardDetailChipsProps,
} from "./AddCardDetailChips";
import { AddCardImageChips } from "./AddCardImageChips";
import type { StagedImage } from "./addCardImageStaging";

interface AddCardFormProps {
	submitting: boolean;
	hasUnreadyStaged: boolean;
	stagedImages: StagedImage[];
	stageCapMessage: string | null;
	fields: TaskFieldCommandDefinition[];
	fileCommand: TaskFileCommandDefinition;
	actionCommands: TaskActionCommandDefinition[];
	details: AddCardDetailChipsProps;
	draft: TaskMetadataDraft;
	dispatch: Dispatch<TaskMetadataAction>;
	editorRef: Ref<TaskTitleEditorHandle>;
	editorShellRef: Ref<HTMLDivElement>;
	onSubmit: () => void;
	onCancel: () => void;
	onRemoveImage: (id: string) => void;
	onRetryUpload: () => void;
}

export function AddCardForm({
	submitting,
	hasUnreadyStaged,
	stagedImages,
	stageCapMessage,
	fields,
	fileCommand,
	actionCommands,
	details,
	draft,
	dispatch,
	editorRef,
	editorShellRef,
	onSubmit,
	onCancel,
	onRemoveImage,
	onRetryUpload,
}: AddCardFormProps) {
	return (
		<div className="mt-2 space-y-2">
			{submitting ? (
				<div
					className="rounded-md border border-neutral-300 bg-white px-3 py-4 text-neutral-700 text-sm"
					aria-busy="true"
				>
					Adding card…
				</div>
			) : null}
			<form
				className={submitting ? "hidden" : undefined}
				aria-hidden={submitting ? true : undefined}
				onSubmit={(event) => {
					event.preventDefault();
					onSubmit();
				}}
				onKeyDown={(event) => {
					if (
						event.key !== "Enter" ||
						event.shiftKey ||
						event.defaultPrevented ||
						event.nativeEvent.isComposing ||
						event.nativeEvent.keyCode === 229 ||
						!(event.target instanceof HTMLTextAreaElement)
					) {
						return;
					}
					if (event.currentTarget.querySelector('[role="listbox"]')) return;
					event.preventDefault();
					onSubmit();
				}}
			>
				<div
					ref={editorShellRef}
					className="w-full rounded-md border border-neutral-500 bg-white px-3 py-2 hover:border-neutral-600 focus-within:border-primary-600 focus-within:shadow-[0_0_0_4px_oklch(55%_0.171_290_/_0.18)]"
				>
					<TaskTitleEditor
						ref={editorRef}
						fields={fields}
						fileCommands={[fileCommand]}
						actionCommands={actionCommands}
						draft={draft}
						dispatch={dispatch}
						placeholder="Type @ to set card properties"
						ariaLabel="Task title"
					/>
				</div>
				<AddCardDetailChips {...details} />
				<AddCardImageChips
					stagedImages={stagedImages}
					onRemove={onRemoveImage}
					onRetry={onRetryUpload}
				/>
				{stageCapMessage ? (
					<p className="mt-1 text-error-900 text-xs">{stageCapMessage}</p>
				) : null}
				<div className="mt-2 flex gap-2">
					<button
						type="submit"
						disabled={hasUnreadyStaged}
						className="bg-ink px-3 py-1.5 text-sm text-white rounded-full font-semibold shadow-sm transition-[background-color,box-shadow,translate] hover:bg-neutral-900 hover:shadow-md hover:-translate-y-px motion-reduce:transition-none motion-reduce:hover:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 disabled:bg-neutral-100 disabled:text-neutral-500 disabled:shadow-none disabled:translate-y-0 disabled:cursor-not-allowed"
					>
						Add to board
					</button>
					<button
						type="button"
						onClick={onCancel}
						className="rounded-full px-3 py-1.5 text-sm font-medium text-primary-600 hover:bg-primary-100 hover:text-primary-700"
					>
						Cancel
					</button>
				</div>
			</form>
		</div>
	);
}
