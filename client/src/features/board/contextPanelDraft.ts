import type { Card } from "./boardTypes";
import {
	assigneeIdsEqual,
	labelIdsEqual,
	type TaxonomyBaseline,
	taxonomyFromCard,
} from "./contextPanelPrimitives";

/** The card detail's editable fields, as a draft or as its saved baseline. */
export interface CardDraft extends TaxonomyBaseline {
	title: string;
	description: string;
	assigneeIds: number[];
	dueDate: string | null;
	startDate: string | null;
}

export function draftFromCard(card: Card): CardDraft {
	return {
		title: card.title,
		description: card.description,
		assigneeIds: card.assignees.map((a) => a.id),
		dueDate: card.dueDate,
		startDate: card.startDate ?? null,
		...taxonomyFromCard(card),
	};
}

export function isDraftDirty(draft: CardDraft, base: CardDraft): boolean {
	return (
		draft.title !== base.title ||
		draft.description !== base.description ||
		!assigneeIdsEqual(draft.assigneeIds, base.assigneeIds) ||
		draft.dueDate !== base.dueDate ||
		draft.startDate !== base.startDate ||
		draft.priorityId !== base.priorityId ||
		!labelIdsEqual(draft.labelIds, base.labelIds) ||
		draft.projectId !== base.projectId ||
		draft.phaseId !== base.phaseId
	);
}

/** The optional fields that changed; title, description and version are the caller's. */
export function draftPatch(draft: CardDraft, base: CardDraft) {
	const patch: {
		assigneeIds?: number[];
		dueDate?: string | null;
		startDate?: string | null;
		priorityId?: number | null;
		labelIds?: number[];
		projectId?: number | null;
		phaseId?: number | null;
	} = {};
	if (!assigneeIdsEqual(draft.assigneeIds, base.assigneeIds)) {
		patch.assigneeIds = draft.assigneeIds;
	}
	if (draft.dueDate !== base.dueDate) patch.dueDate = draft.dueDate;
	if (draft.startDate !== base.startDate) patch.startDate = draft.startDate;
	if (draft.priorityId !== base.priorityId) patch.priorityId = draft.priorityId;
	if (!labelIdsEqual(draft.labelIds, base.labelIds))
		patch.labelIds = draft.labelIds;
	if (draft.projectId !== base.projectId) patch.projectId = draft.projectId;
	if (draft.phaseId !== base.phaseId) patch.phaseId = draft.phaseId;
	return patch;
}
