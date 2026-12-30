import { Router } from "express";
import { sql } from "kysely";
import { z } from "zod";
import { db } from "../../db/kysely.js";
import { notArchived } from "../../lib/archived-projects.js";
import { loadCardAssigneesForCards } from "../../lib/card-assignees.js";
import {
	buildCardResponse,
	type CardResponseRow,
	loadCardLabelsForCards,
} from "../../lib/card-response.js";
import {
	checklistDoneCount,
	checklistTotalCount,
} from "../../lib/checklist-counts.js";
import { getBoardColumns } from "../../lib/effective-workflow.js";
import type { HumanColumn } from "../../lib/helpers.js";
import type { VocabularyRow } from "../../lib/vocabulary-response.js";
import {
	effectiveProjectId,
	subtaskSelection,
} from "../../lib/work-item-subtasks.js";
import { requireWorkspaceMember } from "../../middleware/workspace.js";
import { parseWith, sendValidationError } from "../../validators/http.js";
import { positiveIdParam } from "../../validators/schemas.js";
import type { CardAttachmentResponse } from "./attachment-response.js";
import { loadCardAttachmentsForCards } from "./attachment-response.js";
import { guestColumn, orderGuests } from "./board-guests.js";
import {
	type CommentPreview,
	loadRecentCommentsForCards,
} from "./comment-previews.js";

type CardRow = CardResponseRow;

export function buildBoardResponse(
	columns: (HumanColumn & { project_id?: number | null })[],
	cards: CardRow[],
	assigneesByCard: Map<
		number,
		{ id: number; username: string; displayName: string }[]
	>,
	labelsByCard: Map<number, VocabularyRow[]> = new Map(),
	attachmentsByCard: Map<number, CardAttachmentResponse[]> = new Map(),
	/** Each card's newest comments; omitted from the cards when not given. */
	recentCommentsByCard?: Map<number, CommentPreview[]>,
	subtaskCounts: ReadonlyMap<number, number> = new Map(),
) {
	const cardsByColumn = new Map<number, CardRow[]>();
	for (const c of cards) {
		if (c.column_id == null) continue;
		const list = cardsByColumn.get(c.column_id);
		if (list) list.push(c);
		else cardsByColumn.set(c.column_id, [c]);
	}

	return {
		columns: columns.map((col) => ({
			id: col.id,
			title: col.title,
			position: col.position,
			wipLimit: col.wip_limit,
			policy: col.policy,
			isDone: col.is_done,
			isSignable: col.is_signable,
			signableAssigneeId: col.signable_assignee_id,
			color: col.color,
			statusRole: col.status_role,
			/** The project whose own column this is (#472). */
			projectId: col.project_id ?? null,
			/** Live Subtasks in the column, whether or not `cards` has them. */
			subtaskCount: subtaskCounts.get(col.id) ?? 0,
			cards: (cardsByColumn.get(col.id) ?? []).map((c) => ({
				...buildCardResponse(c, {
					assignees: assigneesByCard.get(c.id) ?? [],
					labels: labelsByCard.get(c.id) ?? [],
					attachments: attachmentsByCard.get(c.id) ?? [],
				}),
				...(recentCommentsByCard
					? { recentComments: recentCommentsByCard.get(c.id) ?? [] }
					: {}),
			})),
		})),
	};
}

const boardQuery = z.object({
	projectId: positiveIdParam("invalid project id").optional(),
});

export const boardRouter = Router({ mergeParams: true });

boardRouter.get("/board", requireWorkspaceMember, async (req, res) => {
	const { workspaceId } = req.workspace!;
	const withSubtasks = req.query.subtasks === "1";
	const query = parseWith(boardQuery, req.query);
	if (!query.ok) return sendValidationError(res, query.body);

	// A project's Board has that project's effective columns (#472).
	const { columns, ownWorkflowProjectIds, ownColumns } = await getBoardColumns(
		db,
		workspaceId,
		query.data.projectId,
	);
	const cardRows = await db
		.selectFrom("cards as c")
		.innerJoin("workspaces as w", "w.id", "c.workspace_id")
		.leftJoin("columns as col", "col.id", "c.column_id")
		.leftJoin("tracker_vocabularies as st", (join) =>
			join.onRef("st.id", "=", "c.status_id").on("st.kind", "=", "status"),
		)
		.leftJoin("tracker_vocabularies as pr", (join) =>
			join.onRef("pr.id", "=", "c.priority_id").on("pr.kind", "=", "priority"),
		)
		.leftJoin("cards as par", "par.id", "c.parent_id")
		.leftJoin("tracker_projects as tpr", (join) =>
			join
				.on("tpr.id", "=", effectiveProjectId)
				.on("tpr.deleted_at", "is", null),
		)
		.leftJoin("tracker_phases as tph", (join) =>
			join.onRef("tph.id", "=", "c.phase_id").on("tph.deleted_at", "is", null),
		)
		.select([
			"c.id",
			"c.workspace_id",
			"c.column_id",
			"col.title as column_name",
			"c.updated_at",
			"c.item_type",
			"c.title",
			"c.description",
			"c.position",
			"c.version",
			"c.created_at",
			"c.started_at",
			"c.done_at",
			sql<string | null>`c.end_date::text`.as("due_date"),
			sql<string | null>`c.start_date::text`.as("start_date"),
			"c.key_number",
			"w.name as workspace_name",
			"c.status_id",
			"st.kind as status_kind",
			"st.name as status_name",
			"st.position as status_position",
			"st.colour as status_colour",
			"st.category as status_category",
			"st.slot as status_slot",
			"c.priority_id",
			"pr.kind as priority_kind",
			"pr.name as priority_name",
			"pr.position as priority_position",
			"pr.colour as priority_colour",
			"tpr.name as project_name",
			"tpr.position as project_position",
			"c.phase_id",
			...subtaskSelection,
			"tph.name as phase_name",
			sql<number>`(SELECT count(*)::int FROM card_comments cc WHERE cc.card_id = c.id)`.as(
				"comment_count",
			),
			checklistDoneCount,
			checklistTotalCount,
		])
		.where("c.workspace_id", "=", workspaceId)
		.where("c.deleted_at", "is", null)
		.where("c.column_id", "is not", null)
		.where("c.item_type", "<>", "epic")
		.where(notArchived)
		.orderBy("c.position")
		.execute();
	const subtaskCounts = new Map<number, number>();
	for (const { item_type, column_id } of cardRows) {
		if (item_type !== "subtask" || column_id === null) continue;
		subtaskCounts.set(column_id, (subtaskCounts.get(column_id) ?? 0) + 1);
	}
	const shown = withSubtasks
		? cardRows
		: cardRows.filter((c) => c.item_type === "task");
	const cards = shown.map((c) => ({
		...c,
		created_at: c.created_at.toISOString(),
		started_at: c.started_at?.toISOString() ?? null,
		done_at: c.done_at?.toISOString() ?? null,
	}));
	const cardIds = cards.map((c) => c.id);
	const [assigneesByCard, labelsByCard, attachmentsByCard, recentComments] =
		await Promise.all([
			loadCardAssigneesForCards(db, cardIds),
			loadCardLabelsForCards(db, cardIds),
			loadCardAttachmentsForCards(db, workspaceId, cardIds),
			loadRecentCommentsForCards(db, workspaceId, cardIds),
		]);
	// The workspace Board; a project's Board shows only its own columns.
	const guests =
		query.data.projectId === undefined
			? orderGuests(ownColumns, cards)
			: undefined;
	const guestCards = guests?.map((card) => ({
		...buildCardResponse(card, {
			assignees: assigneesByCard.get(card.id) ?? [],
			labels: labelsByCard.get(card.id) ?? [],
			attachments: attachmentsByCard.get(card.id) ?? [],
		}),
		recentComments: recentComments.get(card.id) ?? [],
	}));
	res.json({
		...(guestCards && {
			guests: guestCards,
			guestColumns: ownColumns.map(guestColumn),
		}),
		...buildBoardResponse(
			columns,
			cards,
			assigneesByCard,
			labelsByCard,
			attachmentsByCard,
			recentComments,
			subtaskCounts,
		),
		ownWorkflowProjectIds,
	});
});
