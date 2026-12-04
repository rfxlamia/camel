import { useWorkspace } from "../../shared/WorkspaceContext";
import { TrackerCreateMetadataFields } from "../tracker";
import { FieldMessages, Footer, TitleBlock } from "./MyWorkNewTaskBodyParts";
import { MyWorkNewTaskTargetFields } from "./MyWorkNewTaskTargetFields";
import type { CatalogRetryKey, useMyWorkNewTask } from "./useMyWorkNewTask";
import { itemsOf, useMyWorkNewTaskBody } from "./useMyWorkNewTaskBody";

type Form = ReturnType<typeof useMyWorkNewTask>;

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
	const body = useMyWorkNewTaskBody(form, retryRef, escapeRef);
	const { catalogs } = body;

	return (
		<form onSubmit={(e) => void body.submit(e)}>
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
				<TitleBlock
					editorRef={body.editorRef}
					fields={body.fields}
					draft={form.draft}
					dispatch={form.dispatchMetadata}
					fieldErrors={form.fieldErrors}
					description={body.description}
					onDescriptionChange={body.setDescription}
					onTitleFilled={body.setTitleFilled}
				/>
				<TrackerCreateMetadataFields
					draft={form.draft}
					dispatch={form.dispatchMetadata}
					openPicker={body.openPicker}
					onOpenPickerChange={body.setOpenPicker}
					statuses={
						form.destination === "tracker" ? itemsOf(catalogs.status) : []
					}
					priorities={itemsOf(catalogs.priority)}
					labels={itemsOf(catalogs.label)}
					members={itemsOf(catalogs.assignee)}
					projects={itemsOf(catalogs.project)}
					fieldErrors={form.fieldErrors}
				/>
				<FieldMessages fieldErrors={form.fieldErrors} />
				<p className="text-neutral-600 text-xs">You (always assigned)</p>
			</div>
			<Footer
				error={form.error}
				pending={form.pending}
				canSubmit={form.canSubmit && body.titleFilled}
				onClose={onClose}
			/>
		</form>
	);
}
