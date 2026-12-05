import { useEffect, useMemo, useRef, useState } from "react";
import {
	type TaskMetadataCatalogs,
	useTaskMetadataCatalogs,
} from "../../shared/TaskMetadataCatalogProvider";
import type { TaskTitleEditorHandle } from "../../shared/TaskTitleEditor";
import {
	getBoardTaskFieldDefinitions,
	getTrackerTaskFieldDefinitions,
	type TaskFieldCommandDefinition,
} from "../../shared/taskFieldDefinitions";
import type { TrackerCreatePickerName, TrackerVocabulary } from "../tracker";
import type { CatalogRetryKey, useMyWorkNewTask } from "./useMyWorkNewTask";
import { useMyWorkNewTaskPruning } from "./useMyWorkNewTaskPruning";

type Form = ReturnType<typeof useMyWorkNewTask>;

const DATE_FIELD_IDS = new Set(["dueDate", "startDate", "endDate"]);

export function itemsOf<T>(entry: { status: string; items?: T[] }): T[] {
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

/** Mirrors the server status grouping that the Active scope excludes (2, 3). */
export function isDoneStatus(status: TrackerVocabulary | undefined): boolean {
	if (!status) return false;
	if (status.category) {
		return status.category === "completed" || status.category === "canceled";
	}
	return status.slot === "done" || status.slot === "canceled";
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
	const fields = useMemo(
		() => titleFields(catalogs, form.destination),
		[catalogs, form.destination],
	);

	const submit = async (e?: { preventDefault: () => void }) => {
		e?.preventDefault();
		const candidate = editorRef.current?.getSubmitCandidate();
		if (!candidate?.valid) return;
		const text = description.trim();
		const statusIsDone =
			form.destination === "tracker" &&
			isDoneStatus(
				itemsOf(catalogs.status).find((s) => s.id === form.draft.statusId),
			);
		await form.submit({
			title: candidate.title,
			...(text ? { description: text } : {}),
			statusIsDone,
		});
	};

	return {
		catalogs,
		editorRef,
		fields,
		description,
		setDescription,
		titleFilled,
		setTitleFilled,
		openPicker,
		setOpenPicker,
		submit,
	};
}
