import { useEffect, useMemo, useRef, useState } from "react";
import {
	type TaskMetadataCatalogs,
	useTaskMetadataCatalogs,
} from "../../shared/TaskMetadataCatalogProvider";
import type { TaskTitleEditorHandle } from "../../shared/TaskTitleEditor";
import {
	getBoardTaskFieldDefinitions,
	type TaskFieldCommandDefinition,
} from "../../shared/taskFieldDefinitions";
import type { TrackerCreatePickerName } from "../tracker";
import { useAssignmentMarks, withFieldMarks } from "../workload";
import type { CatalogRetryKey, useMyWorkNewTask } from "./useMyWorkNewTask";
import { useMyWorkNewTaskPruning } from "./useMyWorkNewTaskPruning";

type Form = ReturnType<typeof useMyWorkNewTask>;

const DATE_FIELD_IDS = new Set(["dueDate", "startDate", "endDate"]);

export function itemsOf<T>(entry: { status: string; items?: T[] }): T[] {
	return entry.status === "ready" && entry.items ? entry.items : [];
}

function titleFields(
	catalogs: TaskMetadataCatalogs,
): TaskFieldCommandDefinition[] {
	return getBoardTaskFieldDefinitions(catalogs).filter(
		(f) => !DATE_FIELD_IDS.has(f.id) && f.id !== "statusId",
	);
}
type EditorRef = { current: TaskTitleEditorHandle | null };

function useBodyBridges(
	retryRef: { current: ((key: CatalogRetryKey) => void) | undefined },
	escapeRef: { current: (() => boolean) | undefined },
	retry: (key: CatalogRetryKey) => void,
	editorRef: EditorRef,
	openPicker: TrackerCreatePickerName | null,
	setOpenPicker: (picker: TrackerCreatePickerName | null) => void,
) {
	useEffect(() => {
		retryRef.current = retry;
		return () => {
			retryRef.current = undefined;
		};
	}, [retryRef, retry]);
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
	}, [escapeRef, editorRef, openPicker, setOpenPicker]);
}

/**
 * Wiring for the dialog body: catalog retry bridge, stale-selection pruning,
 * layered Escape (picker, then title command menu), title fields and submit.
 */
export function useMyWorkNewTaskBody(
	form: Form,
	retryRef: { current: ((key: CatalogRetryKey) => void) | undefined },
	escapeRef: { current: (() => boolean) | undefined },
) {
	const catalogs = useTaskMetadataCatalogs();
	const { retry } = catalogs;
	const editorRef = useRef<TaskTitleEditorHandle>(null);
	const [description, setDescription] = useState("");
	const [titleFilled, setTitleFilled] = useState(false);
	const [openPicker, setOpenPicker] = useState<TrackerCreatePickerName | null>(
		null,
	);
	useMyWorkNewTaskPruning(catalogs, form.draft, form.dispatchMetadata);
	useBodyBridges(
		retryRef,
		escapeRef,
		retry,
		editorRef,
		openPicker,
		setOpenPicker,
	);
	const assigneeMarks = useAssignmentMarks(
		{
			workspaceId: form.target?.workspaceId,
			startDate: form.draft.startDate,
			dueDate: form.draft.endDate ?? form.draft.dueDate,
		},
		form.target != null,
	);
	const fields = useMemo(
		() => withFieldMarks(titleFields(catalogs), assigneeMarks),
		[catalogs, assigneeMarks],
	);

	const submit = async (e?: { preventDefault: () => void }) => {
		e?.preventDefault();
		const candidate = editorRef.current?.getSubmitCandidate();
		if (!candidate?.valid) return;
		const text = description.trim();
		await form.submit({
			title: candidate.title,
			...(text ? { description: text } : {}),
		});
	};

	return {
		catalogs,
		editorRef,
		fields,
		assigneeMarks,
		description,
		setDescription,
		titleFilled,
		setTitleFilled,
		openPicker,
		setOpenPicker,
		submit,
	};
}
