import { formatKey } from "../core/tracker-key.js";
import type { CardAssignee } from "./card-assignees.js";

import {
	type ChecklistCountsRow,
	checklistCounts,
} from "./checklist-counts.js";

import {
	serializeVocabulary,
	type VocabularyRow,
} from "./vocabulary-response.js";
import {
	type SubtaskFieldsRow,
	serializeSubtaskFields,
} from "./work-item-subtasks.js";

export type WorkItemSource = "board" | "tracker";

export type TrackerItemRow = {
	id: number;
	item_type?: "task" | "epic" | "subtask";
	key_number: number;
	title: string;
	description: string;
	version: number;
	created_at: Date;
	updated_at: Date | null;
	started_at?: Date | null;
	done_at?: Date | null;
	status_id: number;
	status_name: string;
	status_kind: string;
	status_position: number;
	status_colour: string;
	status_category: string | null;
	status_slot: string | null;
	priority_id: number | null;
	priority_name: string | null;
	priority_kind: string | null;
	priority_position: number | null;
	priority_colour: string | null;
	project_id: number | null;
	phase_id: number | null;
	epic_id: number | null;
	start_date: Date | string | null;
	end_date: Date | string | null;
	completed_at: Date | null;
	position: number | null;
} & ChecklistCountsRow &
	SubtaskFieldsRow;

export type BoardWorkItemRow = {
	id: number;
	item_type?: "task" | "epic" | "subtask";
	key_number: number;
	title: string;
	description: string;
	version: number;
	created_at: Date;
	updated_at?: Date | null;
	started_at: Date | null;
	done_at: Date | null;
	due_date: string | null;
	start_date?: Date | string | null;
	column_id: number;
	column_name: string | null;
	position: number;
	status_id: number;
	status_name: string;
	status_kind: string;
	status_position: number;
	status_colour: string;
	status_category: string | null;
	status_slot: string | null;
	priority_id: number | null;
	priority_name: string | null;
	priority_kind: string | null;
	priority_position: number | null;
	priority_colour: string | null;
	project_id: number | null;
	phase_id: number | null;
	epic_id: number | null;
} & ChecklistCountsRow &
	SubtaskFieldsRow;

export type PayloadRow = {
	id: number;
	column_id?: number | null;
	column_name?: string | null;
	item_type?: "task" | "epic" | "subtask";
	updated_at?: Date | string | null;
	end_date?: Date | string | null;
	completed_at?: Date | null;
	title: string;
	description: string;
	position: number | null;
	version: number;
	created_at: Date | string;
	started_at?: Date | string | null;
	done_at?: Date | string | null;
	due_date?: string | null;
	start_date?: Date | string | null;
	key_number?: number | null;
	status_id?: number | null;
	status_kind?: string | null;
	status_name?: string | null;
	status_position?: number | null;
	status_colour?: string | null;
	status_category?: string | null;
	status_slot?: string | null;
	priority_id?: number | null;
	priority_kind?: string | null;
	priority_name?: string | null;
	priority_position?: number | null;
	priority_colour?: string | null;
	project_id?: number | null;
	phase_id?: number | null;
	epic_id?: number | null;
} & ChecklistCountsRow &
	SubtaskFieldsRow;

function toIso(value: Date | string | null): string | null {
	if (value == null) return null;
	return typeof value === "string" ? value : value.toISOString();
}

export function computeCardUpdatedAt(row: {
	done_at: Date | string | null;
	started_at: Date | string | null;
	created_at: Date | string;
}): string {
	const updatedAt = row.done_at ?? row.started_at ?? row.created_at;
	return toIso(updatedAt) as string;
}

function vocabularyFromCard(
	row: PayloadRow,
	kind: "status" | "priority",
): VocabularyRow | null {
	const id = row[`${kind}_id`];
	if (id == null) return null;
	return {
		id,
		kind: row[`${kind}_kind`] ?? kind,
		name: row[`${kind}_name`] ?? "",
		position: row[`${kind}_position`] ?? 0,
		colour: row[`${kind}_colour`] ?? "",
		...(kind === "status"
			? {
					category: row.status_category,
					slot: row.status_slot,
				}
			: {}),
	};
}

function formatDateOnly(value: Date | string | null): string | null {
	if (value == null) return null;
	if (typeof value === "string") return value.slice(0, 10);
	return value.toISOString().slice(0, 10);
}

export function serializeWorkItem(
	row: PayloadRow,
	prefix: string,
	assignees: CardAssignee[],
	labels: VocabularyRow[] = [],
	key: string | null = row.key_number == null
		? null
		: formatKey(prefix, row.key_number),
) {
	const columnId = row.column_id ?? null;
	const endDate = formatDateOnly(row.end_date ?? row.due_date ?? null);
	const doneAt = toIso(row.done_at ?? row.completed_at ?? null);
	const status = vocabularyFromCard(row, "status");
	const priority = vocabularyFromCard(row, "priority");
	return {
		id: row.id,
		key,
		// Deprecated until #664 increment 5 removes the client routing dependency.
		source: columnId == null ? "tracker" : "board",
		itemType: row.item_type ?? "task",
		title: row.title,
		description: row.description,
		projectId: row.project_id ?? null,
		phaseId: row.phase_id ?? null,
		epicId: row.epic_id ?? null,
		startDate: formatDateOnly(row.start_date ?? null),
		endDate,
		completedAt: doneAt,
		position: row.position,
		status: status ? serializeVocabulary(status) : null,
		priority: priority ? serializeVocabulary(priority) : null,
		labels: labels.map(serializeVocabulary),
		assignees,
		version: row.version,
		createdAt: toIso(row.created_at),
		updatedAt: toIso(
			row.updated_at ?? row.done_at ?? row.started_at ?? row.created_at,
		),
		checklist: checklistCounts(row),
		...serializeSubtaskFields(row, prefix),
		columnId,
		columnName: columnId == null ? null : (row.column_name ?? null),
		dueDate: endDate,
		startedAt: toIso(row.started_at ?? null),
		doneAt,
	};
}

export const serializeBoardWorkItem = serializeWorkItem;
export const serializeTrackerWorkItem = serializeWorkItem;

export function legacyTrackerItemResponse(
	item: Record<string, unknown>,
	canonical: boolean,
): Record<string, unknown> {
	if (canonical) return item;
	if (item.source === "board")
		return {
			...item,
			endDate:
				typeof item.dueDate === "string" ? formatDateOnly(item.dueDate) : null,
		};
	const { source: _source, ...legacy } = item;
	return legacy;
}

/** Row shape of the merged `cards` read: board cards and column-less items. */
export type MergedWorkItemRow = Omit<
	BoardWorkItemRow,
	"column_id" | "column_name" | "start_date"
> & {
	column_id: number | null;
	column_name: string | null;
	updated_at: Date | null;
	plan_position: number | null;
	start_date: Date | string | null;
	end_date: Date | string | null;
	completed_at: Date | null;
};

/** `source` is "tracker" when column_id is NULL, otherwise "board". */
export function serializeMergedWorkItem(
	row: MergedWorkItemRow,
	prefix: string,
	assignees: CardAssignee[],
	labels: VocabularyRow[] = [],
) {
	return serializeWorkItem(
		row.column_id == null
			? { ...row, position: row.plan_position }
			: { ...row, column_id: row.column_id },
		prefix,
		assignees,
		labels,
	);
}
