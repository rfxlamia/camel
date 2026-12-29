// #475: reads and writes of Epics, the `cards` rows that group a project's Tasks.
import { sql } from "kysely";
import type { AuthUser } from "../../auth.js";
import { allocateWorkItemKey } from "../../core/allocate-work-item-key.js";
import { type DBTransaction, db } from "../../db/kysely.js";
import type { ConfirmedAncestors } from "../../lib/ancestor-reopening.js";
import {
	type ColumnChoices,
	type MappingCard,
	mapCards,
} from "../../lib/column-mapping.js";
import {
	type EpicState,
	recordEpicActivity,
	statusIdForEpicState,
} from "../../lib/epic-state.js";
import { ReopenRefused } from "../../lib/reopen-ancestor.js";
import { retryWhileBusy } from "../../lib/retry-while-busy.js";
import { setSprintLogActor } from "../../lib/sprint-log-actor.js";
import {
	lockWorkspaceMutation,
	shareWorkspaceLock,
} from "../../lib/workspace-mutation-lock.js";
import {
	applyColumnMapping,
	type MappedMoves,
	NO_MOVES,
} from "../board/index.js";
import { type EpicMove, planEpicMove } from "./tracker-epic-move.js";
import {
	type Epic,
	readEpic,
	selectEpics,
	serializeEpic,
} from "./tracker-epic-serialize.js";
import {
	type CompletionRefusal,
	completionRefusal,
} from "./tracker-epic-state.js";
import { workspacePrefix } from "./tracker-item-create-queries.js";
import { liveProject } from "./tracker-milestones.js";
import { formatDate } from "./tracker-phase-serialize.js";

/** The project's live Epics by key; `null` when the project is not live. */
export async function listEpics(
	workspaceId: number,
	projectId: number,
): Promise<Epic[] | null> {
	if (!(await liveProject(db, workspaceId, projectId))) return null;
	const rows = await selectEpics(db, workspaceId)
		.where("e.project_id", "=", projectId)
		.orderBy("e.key_number")
		.execute();
	const prefix = (await workspacePrefix(db, workspaceId))!;
	return rows.map((row) => serializeEpic(row, prefix));
}

/** `null` when the project is not live. */
export async function createEpic(input: {
	actor: AuthUser;
	workspaceId: number;
	projectId: number;
	title: string;
	description: string;
}): Promise<Epic | null> {
	const { actor, workspaceId, projectId, title, description } = input;
	return db.transaction().execute(async (trx) => {
		await lockWorkspaceMutation(trx, workspaceId);
		if (!(await liveProject(trx, workspaceId, projectId, { lock: true }))) {
			return null;
		}
		const { keyNumber } = await allocateWorkItemKey(trx, { workspaceId });
		const { id } = await trx
			.insertInto("cards")
			.values({
				item_type: "epic",
				workspace_id: workspaceId,
				project_id: projectId,
				key_number: keyNumber,
				title,
				description,
				status_id: await statusIdForEpicState(trx, workspaceId, "planned"),
				// Required by the table; only cards in a column are ordered by it.
				position: 0,
				updated_at: sql`now()`,
			})
			.returning("id")
			.executeTakeFirstOrThrow();
		const epic = await readEpic(trx, workspaceId, id);
		await recordEpicActivity(
			trx,
			actor,
			workspaceId,
			"tracker_epic_created",
			epic,
		);
		return epic;
	});
}

export type EpicUpdateResult =
	| { kind: "not_found" | "conflict" | "bad_project" | "busy" }
	/** The move still has to be confirmed; nothing is written. */
	| { kind: "move"; move: EpicMove }
	| { kind: "refused"; refusal: CompletionRefusal | ReopenRefused["body"] }
	| { kind: "bad_columns"; error: string }
	| { kind: "bad_dates"; error: string; fieldErrors: Record<string, string> }
	| { kind: "ok"; epic: Epic; changed: boolean; mapped?: MappedMoves };

type EpicUpdate = {
	actor: AuthUser;
	workspaceId: number;
	epicId: number;
	version: number;
	title?: string;
	description?: string;
	state?: EpicState;
	/** `YYYY-MM-DD`, or `null` to clear; left out keeps the stored date. */
	startDate?: string | null;
	targetDate?: string | null;
	/** Another project takes the Epic's Tasks along (#478). */
	projectId?: number;
	confirmMove?: string;
	moveColumns?: ColumnChoices;
	reopenAncestors?: ConfirmedAncestors;
};

export async function updateEpic(input: EpicUpdate): Promise<EpicUpdateResult> {
	try {
		return await retryWhileBusy(() =>
			db.transaction().execute((trx) => updateInTransaction(trx, input)),
		);
	} catch (error) {
		// Thrown so that the Epic and its Tasks roll back with the columns.
		if (!(error instanceof ReopenRefused)) throw error;
		return { kind: "refused", refusal: error.body };
	}
}

async function updateInTransaction(
	trx: DBTransaction,
	input: EpicUpdate,
): Promise<EpicUpdateResult> {
	const { actor, workspaceId, epicId, projectId } = input;
	// A move writes many cards, so no other card write may run beside it. The
	// lock level is chosen here, because raising it later can deadlock.
	const moving = projectId !== undefined;
	if (moving) await lockWorkspaceMutation(trx, workspaceId);
	else await shareWorkspaceLock(trx, workspaceId);
	const current = await trx
		.selectFrom("cards")
		.select([
			"title",
			"description",
			"version",
			"project_id",
			"key_number",
			"start_date",
			"end_date",
		])
		.where("id", "=", epicId)
		.where("workspace_id", "=", workspaceId)
		.where("item_type", "=", "epic")
		.where("deleted_at", "is", null)
		.forNoKeyUpdate()
		// A write of a Task may hold the Epic while it waits for the workspace.
		.$if(moving, (qb) => qb.noWait())
		.executeTakeFirst();
	if (!current) return { kind: "not_found" };
	if (current.version !== input.version) return { kind: "conflict" };

	const title = input.title ?? current.title;
	const description = input.description ?? current.description;
	const changed: string[] = [];
	if (title !== current.title) changed.push("title");
	if (description !== current.description) changed.push("description");
	// Dates are compared as YYYY-MM-DD text: a DATE reads back as local midnight.
	const currentStart = formatDate(current.start_date);
	const currentTarget = formatDate(current.end_date);
	const startDate =
		input.startDate === undefined ? currentStart : input.startDate;
	const targetDate =
		input.targetDate === undefined ? currentTarget : input.targetDate;
	if (startDate && targetDate && startDate > targetDate) {
		const error = "Start date must be on or before the target date.";
		return {
			kind: "bad_dates",
			error,
			fieldErrors: { startDate: error, targetDate: error },
		};
	}
	if (startDate !== currentStart) changed.push("startDate");
	if (targetDate !== currentTarget) changed.push("targetDate");
	const before = await readEpic(trx, workspaceId, epicId);
	const state = input.state ?? before.state;
	if (state !== before.state) changed.push("state");
	const target = moving && projectId !== current.project_id ? projectId : null;
	if (target !== null) changed.push("project");
	if (changed.length === 0) {
		return { kind: "ok", epic: before, changed: false };
	}
	const moved = state !== before.state;
	if (moved && state === "done") {
		const refusal = await completionRefusal(trx, epicId);
		if (refusal) return { kind: "refused", refusal };
	}
	let move: Awaited<ReturnType<typeof planEpicMove>> | undefined;
	let cards: MappingCard[] = [];
	if (target !== null) {
		if (!(await liveProject(trx, workspaceId, target, { lock: true }))) {
			return { kind: "bad_project" };
		}
		move = await planEpicMove(trx, {
			workspaceId,
			actor,
			epic: { ...current, id: epicId, project_id: current.project_id! },
			toId: target,
		});
		if (input.confirmMove !== move.move.token) {
			return { kind: "move", move: move.move };
		}
		const mapped = mapCards(move.mapping, input.moveColumns);
		if ("error" in mapped) return { kind: "bad_columns", error: mapped.error };
		cards = mapped.cards;
		// Reopening would undo the state asked for.
		const opens = cards.some((card) => !card.keepStatus && !card.to.isDone);
		if (moved && state === "done" && opens) {
			return {
				kind: "bad_columns",
				error: "A Done Epic cannot take work that the move opens",
			};
		}
		await setSprintLogActor(trx, actor);
	}

	await trx
		.updateTable("cards")
		.set({
			title,
			description,
			...(startDate !== currentStart && {
				start_date: startDate === null ? null : sql<Date>`${startDate}::date`,
			}),
			...(targetDate !== currentTarget && {
				end_date: targetDate === null ? null : sql<Date>`${targetDate}::date`,
			}),
			...(moved && {
				status_id: await statusIdForEpicState(trx, workspaceId, state),
			}),
			...(target !== null && { project_id: target }),
			version: sql`version + 1`,
			updated_at: sql`now()`,
		})
		.where("id", "=", epicId)
		.execute();
	await move?.apply();
	// Before the Epic is read: opening work below it can reopen it.
	const mapped =
		cards.length === 0
			? NO_MOVES
			: await applyColumnMapping(trx, {
					workspaceId,
					actor,
					cards,
					confirmed: input.reopenAncestors,
					confirmation: "covered",
				});
	const epic = await readEpic(trx, workspaceId, epicId);
	await recordEpicActivity(
		trx,
		actor,
		workspaceId,
		"tracker_epic_updated",
		epic,
		{
			changed,
			...(moved && { from: before.state, to: state }),
			...(target !== null && { fromProjectId: current.project_id }),
		},
	);
	return { kind: "ok", epic, changed: true, mapped };
}
