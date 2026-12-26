// The transaction behind `PATCH /cards/:id`. `runWithAncestors` has already
// locked the workspace.
import { sql } from "kysely";
import type { AuthUser } from "../../auth.js";
import type { DBTransaction } from "../../db/kysely.js";
import type { ConfirmedAncestors } from "../../lib/ancestor-reopening.js";
import {
	getCardAssigneeIds,
	syncCardAssignees,
} from "../../lib/card-assignees.js";
import type {
	buildCardResponse,
	CardResponseRow,
} from "../../lib/card-response.js";
import type { ColumnChoices, MappingCard } from "../../lib/column-mapping.js";
import { recordActivity } from "../../lib/helpers.js";
import type { ProjectMove } from "../../lib/project-move.js";
import { setSprintLogActor } from "../../lib/sprint-log-actor.js";
import { syncCardLabels } from "./card-labels.js";
import { loadCardResponse, selectFullCard } from "./card-read.js";
import {
	cardDateOrderError,
	changedCardFields,
	type parseCardUpdateBody,
} from "./card-update-parse.js";
import { resolveCardPlacement } from "./card-update-project.js";
import {
	applyColumnMapping,
	type MappedMoves,
	NO_MOVES,
} from "./column-mapping-apply.js";
import { lockBoardCard } from "./require-board-card.js";

export type CardUpdateResult =
	| { kind: "not_found" }
	| {
			kind: "bad_request";
			error: string;
			fieldErrors?: Record<string, string>;
	  }
	| { kind: "move"; move: ProjectMove }
	| { kind: "conflict"; card: ReturnType<typeof buildCardResponse> | null }
	| {
			kind: "ok";
			updated: CardResponseRow;
			prevDueDate: string | null | undefined;
			prevAssigneeIds: number[];
			assigneeSync?: { added: number[] };
			/** The Task moved out of a project (#478). */
			leftProject: boolean;
			/** The columns it changed with its project (#472). */
			mapped: MappedMoves;
	  };

export async function writeCardUpdate(
	trx: DBTransaction,
	input: {
		workspaceId: number;
		actor: AuthUser;
		id: number;
		body: Record<string, unknown>;
		parsed: Exclude<
			Awaited<ReturnType<typeof parseCardUpdateBody>>,
			{ error: string }
		>;
		confirmMove: string | undefined;
		moveColumns: ColumnChoices;
		reopenAncestors: ConfirmedAncestors;
	},
): Promise<CardUpdateResult> {
	const { workspaceId, id, body } = input;
	const { version, setFields, assigneeIds, labelIds, flags } = input.parsed;
	const { hasAssigneeIds, hasLabelIds, hasProjectPhase, hasEpicId, hasSets } =
		flags;
	const changesPlacement = hasProjectPhase || hasEpicId;
	await setSprintLogActor(trx, input.actor);
	const lockedRow = await lockBoardCard(trx, workspaceId, id);
	if (!lockedRow) {
		return { kind: "not_found" };
	}
	const prevDueDate = lockedRow.due_date;
	if (version === undefined || version === lockedRow.version) {
		const orderErr = cardDateOrderError(setFields, flags, lockedRow);
		if (orderErr) return { kind: "bad_request", ...orderErr };
	}
	const prevAssigneeIds = await getCardAssigneeIds(trx, id);

	const trxSetFields = { ...setFields };
	const changed = { ...flags };
	let leftProject = false;
	let moves: MappingCard[] = [];
	if (changesPlacement) {
		const placement = await resolveCardPlacement(
			trx,
			body,
			workspaceId,
			lockedRow,
			{
				actor: input.actor,
				version,
				epicId: setFields.epic_id,
				confirmMove: input.confirmMove,
				moveColumns: input.moveColumns,
			},
		);
		if ("error" in placement) {
			return { kind: "bad_request", error: placement.error };
		}
		if ("move" in placement) return { kind: "move", move: placement.move };
		Object.assign(trxSetFields, placement.fields);
		leftProject = placement.leftProject;
		moves = placement.moves;
		changed.hasEpicId ||= "epic_id" in placement.fields;
	}

	let updated: CardResponseRow;
	if (hasSets) {
		const updatedRow = await trx
			.updateTable("cards")
			.set({ ...trxSetFields, version: sql`version + 1` })
			.where("id", "=", id)
			.where("workspace_id", "=", workspaceId)
			.where("deleted_at", "is", null)
			.$if(version !== undefined, (qb) =>
				qb.where("version", "=", version as number),
			)
			.returning([
				"id",
				"column_id",
				"title",
				"description",
				"position",
				"version",
				"created_at",
				"started_at",
				"done_at",
				sql<string | null>`due_date::text`.as("due_date"),
				sql<string | null>`start_date::text`.as("start_date"),
			])
			.executeTakeFirst();

		if (!updatedRow) {
			const current = await selectFullCard(trx)
				.where("c.id", "=", id)
				.where("c.workspace_id", "=", workspaceId)
				.where("c.deleted_at", "is", null)
				.executeTakeFirst();
			if (!current) return { kind: "not_found" };
			return {
				kind: "conflict",
				card: await loadCardResponse(trx, workspaceId, current),
			};
		}
		updated = {
			id: updatedRow.id,
			column_id: updatedRow.column_id,
			title: updatedRow.title,
			description: updatedRow.description,
			position: updatedRow.position,
			version: updatedRow.version,
			created_at: updatedRow.created_at.toISOString(),
			started_at: updatedRow.started_at?.toISOString() ?? null,
			done_at: updatedRow.done_at?.toISOString() ?? null,
			due_date: updatedRow.due_date,
			start_date: updatedRow.start_date,
		};
	} else {
		const current = await selectFullCard(trx)
			.where("c.id", "=", id)
			.where("c.workspace_id", "=", workspaceId)
			.where("c.deleted_at", "is", null)
			.executeTakeFirst();
		if (!current) return { kind: "not_found" };
		updated = { ...current };

		const bump = await trx
			.updateTable("cards")
			.set({ version: sql`version + 1` })
			.where("id", "=", id)
			.where("workspace_id", "=", workspaceId)
			.where("deleted_at", "is", null)
			.$if(version !== undefined, (qb) =>
				qb.where("version", "=", version as number),
			)
			.returning("version")
			.executeTakeFirst();
		if (!bump) return { kind: "conflict", card: null };
		updated.version = bump.version;
	}

	let assigneeSync: { added: number[] } | undefined;
	if (hasAssigneeIds && assigneeIds !== undefined) {
		assigneeSync = await syncCardAssignees(trx, id, assigneeIds);
	}

	if (hasLabelIds && labelIds !== undefined) {
		await syncCardLabels(trx, id, labelIds);
	}

	await recordActivity(trx, input.actor, workspaceId, "update", {
		cardId: id,
		payload: {
			cardTitle: updated.title,
			changed: changedCardFields(changed),
		},
	});

	// After the project is written, as the workflow rule is checked at commit.
	const mapped =
		moves.length === 0
			? NO_MOVES
			: await applyColumnMapping(trx, {
					workspaceId,
					actor: input.actor,
					cards: moves,
					confirmed: input.reopenAncestors,
					confirmation: "covered",
				});

	return {
		kind: "ok",
		mapped,
		updated,
		prevDueDate,
		prevAssigneeIds,
		assigneeSync,
		leftProject,
	};
}
