// #475: reads and writes of Epics, the `cards` rows that group a project's Tasks.
import { sql } from "kysely";
import type { AuthUser } from "../../auth.js";
import { allocateWorkItemKey } from "../../core/allocate-work-item-key.js";
import { formatKey } from "../../core/tracker-key.js";
import { type DBExecutor, type DBTransaction, db } from "../../db/kysely.js";
import type { ConfirmedAncestors } from "../../lib/ancestor-reopening.js";
import {
	type ColumnChoices,
	type MappingCard,
	mapCards,
} from "../../lib/column-mapping.js";
import {
	type EpicState,
	epicState,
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
	type CompletionRefusal,
	completionRefusal,
} from "./tracker-epic-state.js";
import { workspacePrefix } from "./tracker-item-create-queries.js";
import { liveProject } from "./tracker-milestones.js";
import { formatTimestamp } from "./tracker-phase-serialize.js";

type EpicRow = {
	id: number;
	key_number: number | null;
	project_id: number | null;
	title: string;
	description: string;
	version: number;
	created_at: Date;
	updated_at: Date | null;
	status_slot: string | null;
};

export type Epic = ReturnType<typeof serializeEpic>;

function serializeEpic(row: EpicRow, prefix: string) {
	return {
		id: row.id,
		key: formatKey(prefix, row.key_number!),
		projectId: row.project_id!,
		title: row.title,
		description: row.description,
		state: epicState(row.status_slot),
		version: row.version,
		createdAt: formatTimestamp(row.created_at),
		updatedAt: formatTimestamp(row.updated_at ?? row.created_at),
	};
}

/** Live Epics of one workspace; every caller narrows it further. */
function selectEpics(dbExec: DBExecutor, workspaceId: number) {
	return dbExec
		.selectFrom("cards as e")
		.innerJoin("tracker_vocabularies as st", "st.id", "e.status_id")
		.select([
			"e.id",
			"e.key_number",
			"e.project_id",
			"e.title",
			"e.description",
			"e.version",
			"e.created_at",
			"e.updated_at",
			"st.slot as status_slot",
		])
		.where("e.workspace_id", "=", workspaceId)
		.where("e.item_type", "=", "epic")
		.where("e.deleted_at", "is", null);
}

async function readEpic(trx: DBExecutor, workspaceId: number, id: number) {
	const row = await selectEpics(trx, workspaceId)
		.where("e.id", "=", id)
		.executeTakeFirstOrThrow();
	return serializeEpic(row, (await workspacePrefix(trx, workspaceId))!);
}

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
	| { kind: "ok"; epic: Epic; changed: boolean; mapped?: MappedMoves };

type EpicUpdate = {
	actor: AuthUser;
	workspaceId: number;
	epicId: number;
	version: number;
	title?: string;
	description?: string;
	state?: EpicState;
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
		.select(["title", "description", "version", "project_id", "key_number"])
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
