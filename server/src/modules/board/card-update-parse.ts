import {
	parseAssigneeIds,
	parseLabelIds,
	parseOptionalDate,
	parsePriorityId,
} from "../../lib/tracker-item-parsers.js";
import { epicIdField } from "../../lib/work-item-epic.js";
import { parseWith } from "../../validators/http.js";
import {
	validateCardDescription,
	validateCardTitle,
	validateDueDate,
} from "../../validators/input-length.js";
import { optionalVersion } from "../../validators/schemas.js";

export type CardSetFields = {
	title?: string;
	description?: string;
	due_date?: string | null;
	start_date?: string | null;
	priority_id?: number | null;
	project_id?: number | null;
	phase_id?: number | null;
	epic_id?: number | null;
};

/** Which keys the PATCH body carried. Presence (not null) decides whether a
 * field is touched: an explicit null clears a nullable column, an absent key
 * leaves it untouched. */
export type CardUpdateFlags = {
	hasTitle: boolean;
	hasDescription: boolean;
	hasAssigneeIds: boolean;
	hasDueDate: boolean;
	hasStartDate: boolean;
	hasPriorityId: boolean;
	hasLabelIds: boolean;
	hasProjectPhase: boolean;
	hasEpicId: boolean;
	hasSets: boolean;
};

export type ParsedCardUpdate = {
	version: number | undefined;
	setFields: CardSetFields;
	flags: CardUpdateFlags;
	assigneeIds: number[] | undefined;
	labelIds: number[] | undefined;
};

/** Validate a `PATCH /cards/:id` body; `{ error }` maps to HTTP 400. */
export async function parseCardUpdateBody(
	body: Record<string, unknown>,
	workspaceId: number,
): Promise<ParsedCardUpdate | { error: string }> {
	const { title, description } = body;
	if ("statusId" in body) {
		return { error: "statusId is not accepted for card updates" };
	}
	const parsedVersion = parseWith(optionalVersion, body.version);
	if (!parsedVersion.ok) return { error: parsedVersion.body.error };
	const version = parsedVersion.data;

	const flags: CardUpdateFlags = {
		hasTitle: "title" in body,
		hasDescription: "description" in body,
		hasAssigneeIds: "assigneeIds" in body,
		hasDueDate: "dueDate" in body,
		hasStartDate: "startDate" in body,
		hasPriorityId: "priorityId" in body,
		hasLabelIds: "labelIds" in body,
		hasProjectPhase: "projectId" in body || "phaseId" in body,
		hasEpicId: "epicId" in body,
		hasSets: false,
	};

	const setFields: CardSetFields = {};

	if (flags.hasTitle) {
		const v = validateCardTitle(title as string);
		if (!v.valid) return { error: v.error as string };
		setFields.title = v.trimmed as string;
	}
	if (flags.hasDescription) {
		const v = validateCardDescription(description as string);
		if (!v.valid) return { error: v.error as string };
		setFields.description = v.trimmed as string;
	}
	if (flags.hasDueDate) {
		const dueDate = body.dueDate;
		if (dueDate === null) {
			setFields.due_date = null;
		} else {
			const v = validateDueDate(dueDate as string);
			if (!v.valid) return { error: v.error as string };
			setFields.due_date = v.trimmed as string;
		}
	}

	if (flags.hasStartDate) {
		const parsed = parseOptionalDate(body.startDate, "startDate");
		if (parsed !== null && typeof parsed === "object") {
			return { error: parsed.error };
		}
		setFields.start_date = parsed;
	}

	if (flags.hasEpicId) {
		const parsed = parseWith(epicIdField, body.epicId);
		if (!parsed.ok) return { error: parsed.body.error };
		setFields.epic_id = parsed.data;
	}

	let assigneeIds: number[] | undefined;
	if (flags.hasAssigneeIds) {
		const parsed = await parseAssigneeIds(body, workspaceId);
		if ("error" in parsed) return { error: parsed.error };
		assigneeIds = parsed;
	}

	if (flags.hasPriorityId) {
		const parsed = await parsePriorityId(body, workspaceId);
		if (parsed !== null && typeof parsed === "object" && "error" in parsed) {
			return { error: parsed.error };
		}
		setFields.priority_id = parsed;
	}

	let labelIds: number[] | undefined;
	if (flags.hasLabelIds) {
		const parsed = await parseLabelIds(body, workspaceId);
		if ("error" in parsed) return { error: parsed.error };
		labelIds = parsed;
	}

	flags.hasSets = Object.keys(setFields).length > 0 || flags.hasProjectPhase;
	if (!flags.hasSets && !flags.hasAssigneeIds && !flags.hasLabelIds) {
		return { error: "no updatable fields provided" };
	}

	return {
		version: version as number | undefined,
		setFields,
		flags,
		assigneeIds,
		labelIds,
	};
}

/** The `changed` list of the card's activity event. */
export function changedCardFields(flags: CardUpdateFlags): string[] {
	return [
		flags.hasTitle && "title",
		flags.hasDescription && "description",
		flags.hasAssigneeIds && "assignees",
		flags.hasDueDate && "dueDate",
		flags.hasStartDate && "startDate",
		flags.hasPriorityId && "priority",
		flags.hasLabelIds && "labels",
		flags.hasProjectPhase && "project",
		flags.hasProjectPhase && "phase",
		flags.hasEpicId && "epic",
	].filter((field): field is string => typeof field === "string");
}

const DATE_ORDER_ERROR = "start date must not be after due date";

/**
 * A card's start may not fall after its due date. Checked only when the PATCH
 * touches either date, against the new value or else the stored one, so an
 * unrelated edit never fails on dates that were already out of order.
 */
export function cardDateOrderError(
	setFields: Pick<CardSetFields, "start_date" | "due_date">,
	flags: Pick<CardUpdateFlags, "hasStartDate" | "hasDueDate">,
	stored: { start_date: string | null; due_date: string | null },
): { error: string; fieldErrors: Record<string, string> } | null {
	if (!flags.hasStartDate && !flags.hasDueDate) return null;
	const start = flags.hasStartDate
		? (setFields.start_date ?? null)
		: stored.start_date;
	const due = flags.hasDueDate ? (setFields.due_date ?? null) : stored.due_date;
	if (start === null || due === null || start <= due) return null;
	return {
		error: DATE_ORDER_ERROR,
		fieldErrors: { startDate: DATE_ORDER_ERROR, dueDate: DATE_ORDER_ERROR },
	};
}
