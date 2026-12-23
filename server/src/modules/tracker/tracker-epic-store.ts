// #475: reads and writes of Epics, the `cards` rows that group a project's Tasks.
import { sql } from "kysely";
import type { AuthUser } from "../../auth.js";
import { allocateWorkItemKey } from "../../core/allocate-work-item-key.js";
import { formatKey } from "../../core/tracker-key.js";
import { type DBExecutor, type DBTransaction, db } from "../../db/kysely.js";
import { recordActivity } from "../../lib/helpers.js";
import {
	lockWorkspaceMutation,
	shareWorkspaceLock,
} from "../../lib/workspace-mutation-lock.js";
import {
	type CompletionRefusal,
	completionRefusal,
	type EpicState,
	epicState,
	statusIdForEpicState,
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

async function recordEpicActivity(
	trx: DBTransaction,
	actor: AuthUser,
	workspaceId: number,
	eventType: "tracker_epic_created" | "tracker_epic_updated",
	epic: Epic,
	details: Record<string, unknown> = {},
): Promise<void> {
	await recordActivity(trx, actor, workspaceId, eventType, {
		cardId: epic.id,
		payload: {
			title: epic.title,
			key: epic.key,
			projectId: epic.projectId,
			...details,
		},
	});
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
	| { kind: "not_found" | "conflict" }
	| { kind: "refused"; refusal: CompletionRefusal }
	| { kind: "ok"; epic: Epic; changed: boolean };

export async function updateEpic(input: {
	actor: AuthUser;
	workspaceId: number;
	epicId: number;
	version: number;
	title?: string;
	description?: string;
	state?: EpicState;
}): Promise<EpicUpdateResult> {
	const { actor, workspaceId, epicId } = input;
	return db.transaction().execute(async (trx) => {
		await shareWorkspaceLock(trx, workspaceId);
		const current = await trx
			.selectFrom("cards")
			.select(["title", "description", "version"])
			.where("id", "=", epicId)
			.where("workspace_id", "=", workspaceId)
			.where("item_type", "=", "epic")
			.where("deleted_at", "is", null)
			.forNoKeyUpdate()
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
		if (changed.length === 0) {
			return { kind: "ok", epic: before, changed: false };
		}
		const moved = state !== before.state;
		if (moved && state === "done") {
			const refusal = await completionRefusal(trx, epicId);
			if (refusal) return { kind: "refused", refusal };
		}

		await trx
			.updateTable("cards")
			.set({
				title,
				description,
				...(moved && {
					status_id: await statusIdForEpicState(trx, workspaceId, state),
				}),
				version: sql`version + 1`,
				updated_at: sql`now()`,
			})
			.where("id", "=", epicId)
			.execute();
		const epic = await readEpic(trx, workspaceId, epicId);
		await recordEpicActivity(
			trx,
			actor,
			workspaceId,
			"tracker_epic_updated",
			epic,
			{ changed, ...(moved && { from: before.state, to: state }) },
		);
		return { kind: "ok", epic, changed: true };
	});
}
