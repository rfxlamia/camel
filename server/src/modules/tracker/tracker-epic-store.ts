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
import { planEpicMove } from "./tracker-epic-move.js";
import {
	lastEpicPosition,
	lockEpicsOfProjectOf,
	planEpicOrder,
	respaceSiblings,
} from "./tracker-epic-order.js";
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
import type {
	EpicUpdate,
	EpicUpdateResult,
} from "./tracker-epic-update-types.js";
import { workspacePrefix } from "./tracker-item-create-queries.js";
import { liveProject } from "./tracker-milestones.js";
import { formatDate } from "./tracker-phase-serialize.js";

/** The project's live Epics in their saved order; `null` when the project is not live. */
export async function listEpics(
	workspaceId: number,
	projectId: number,
): Promise<Epic[] | null> {
	if (!(await liveProject(db, workspaceId, projectId))) return null;
	const rows = await selectEpics(db, workspaceId)
		.where("e.project_id", "=", projectId)
		.orderBy(sql`e.epic_position NULLS LAST`)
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
				epic_position: await lastEpicPosition(trx, workspaceId, projectId),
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
	// Reorders of one project take the same locks in the same order.
	if (input.afterEpicId !== undefined && !moving) {
		await lockEpicsOfProjectOf(trx, workspaceId, epicId);
	}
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
			kind: "invalid",
			error,
			fieldErrors: { startDate: error, targetDate: error },
		};
	}
	if (startDate !== currentStart) changed.push("startDate");
	if (targetDate !== currentTarget) changed.push("targetDate");
	const before = await readEpic(trx, workspaceId, epicId);
	const order =
		input.afterEpicId === undefined
			? undefined
			: await planEpicOrder(trx, {
					workspaceId,
					projectId: current.project_id!,
					epicId,
					afterEpicId: input.afterEpicId,
				});
	if (order?.kind === "bad_anchor") {
		return {
			kind: "invalid",
			error: order.error,
			fieldErrors: { afterEpicId: order.error },
		};
	}
	if (order?.kind === "place") changed.push("order");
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
			...(target !== null && {
				project_id: target,
				epic_position: await lastEpicPosition(trx, workspaceId, target),
			}),
			...(order?.kind === "place" && { epic_position: order.position }),
			version: sql`version + 1`,
			updated_at: sql`now()`,
		})
		.where("id", "=", epicId)
		.execute();
	if (order?.kind === "place") await respaceSiblings(trx, order.siblings);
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
