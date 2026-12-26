// #478: an Epic moves to another project together with its Tasks, after the
// member saw what goes along and what is lost. Subtasks store no project, so
// they follow without a write.
import { sql } from "kysely";
import type { AuthUser } from "../../auth.js";
import { POSITION_GAP } from "../../core/position.js";
import type { DBTransaction } from "../../db/kysely.js";
import {
	type ColumnMapping,
	readColumnMapping,
} from "../../lib/column-mapping.js";
import { recordActivity } from "../../lib/helpers.js";
import {
	type Named,
	named,
	previewToken,
	selectPlacedCards,
	selectProjects,
	selectSubtasks,
	type TaskRef,
	taskRef,
} from "../../lib/project-move-read.js";
import { recordTrackerItemActivity } from "../../lib/tracker-item-activity.js";
import {
	removeTaskLinks,
	selectLiveLinks,
} from "../../lib/work-item-dependencies.js";
import { endOfBucketPosition } from "./tracker-item-create-queries.js";

/** What the move does; `token` changes with anything the member can see here. */
export type EpicMove = {
	token: string;
	epic: { key: string | null; title: string };
	from: Named;
	to: Named;
	tasks: (TaskRef & {
		/** Where it stays; `null` without a column. */
		column: Named | null;
		phase: Named | null;
		sprint: Named | null;
		subtasks: TaskRef[];
	})[];
	/** Links between a moving Task and one that stays. */
	dependencies: {
		task: TaskRef;
		other: TaskRef;
		direction: "blocks" | "blocked_by";
	}[];
	/** The projects of the workspace, for the dialog's choice (#472). */
	projects: Named[];
	/** Only when a column needs a destination in the new workflow. */
	columns?: ColumnMapping;
};

type Input = {
	workspaceId: number;
	actor: AuthUser;
	/** The stored Epic. Its row must be locked, after the workspace. */
	epic: {
		id: number;
		key_number: number | null;
		title: string;
		project_id: number;
	};
	/** A live project of the workspace, locked. */
	toId: number;
};

/**
 * Locks the Epic's Tasks, also the deleted ones, and returns the live ones.
 * NOWAIT: a write may hold a Task while it waits for the workspace or the Epic.
 */
async function lockTasks(trx: DBTransaction, epicId: number) {
	const rows = await trx
		.selectFrom("cards")
		.select(["id", "deleted_at"])
		.where("epic_id", "=", epicId)
		.orderBy("id")
		.forNoKeyUpdate()
		.noWait()
		.execute();
	return rows.filter((row) => row.deleted_at === null).map((row) => row.id);
}

/** The live Tasks, in the order their List positions are to keep. */
function readTasks(trx: DBTransaction, workspaceId: number, ids: number[]) {
	if (ids.length === 0) return Promise.resolve([]);
	return selectPlacedCards(trx, workspaceId)
		.where("c.id", "in", ids)
		.orderBy("ph.position", (order) => order.asc().nullsLast())
		.orderBy(sql`COALESCE(c.plan_position, 1e15)`)
		.orderBy("c.id")
		.execute();
}

async function readPreview(trx: DBTransaction, input: Input) {
	const { workspaceId, epic, toId } = input;
	const ids = await lockTasks(trx, epic.id);
	const rows = await readTasks(trx, workspaceId, ids);
	const subtasks = ids.length === 0 ? [] : await selectSubtasks(trx, ids);
	const links =
		ids.length === 0
			? []
			: await selectLiveLinks(trx, epic.project_id)
					.where((eb) =>
						eb.or([
							eb("d.predecessor_id", "in", ids),
							eb("d.successor_id", "in", ids),
						]),
					)
					.execute();
	const projects = await trx
		.selectFrom("tracker_projects as pr")
		.innerJoin("workspaces as w", "w.id", "pr.workspace_id")
		.select(["pr.id", "pr.name", "w.name as workspaceName"])
		.where("pr.id", "in", [epic.project_id, toId])
		.execute();
	const [from, to] = [epic.project_id, toId].map(
		(id) => projects.find((project) => project.id === id)!,
	);
	const ref = (id: number, keyNumber: number | null, title: string) =>
		taskRef(from.workspaceName, id, keyNumber, title);
	const moving = new Set(ids);
	const mapping = await readColumnMapping(trx, {
		workspaceId,
		taskIds: ids,
		toProjectId: toId,
	});
	const crossing = links.filter(
		(link) => moving.has(link.predecessorId) !== moving.has(link.successorId),
	);
	const preview = {
		epic: {
			key: ref(epic.id, epic.key_number, epic.title).key,
			title: epic.title,
		},
		from: { id: from.id, name: from.name },
		to: { id: to.id, name: to.name },
		tasks: rows
			.map((row) => ({
				...ref(row.id, row.key_number, row.title),
				column: named(row.column_id, row.column_name),
				phase: named(row.phase_id, row.phase_name),
				sprint: named(row.sprint_id, row.sprint_name),
				subtasks: subtasks
					.filter((sub) => sub.parent_id === row.id)
					.map((sub) => ref(sub.id, sub.key_number, sub.title)),
			}))
			.sort((a, b) => a.id - b.id),
		dependencies: crossing.map((link) => {
			const blocks = moving.has(link.predecessorId);
			const before = ref(
				link.predecessorId,
				link.predecessorKeyNumber,
				link.predecessorTitle,
			);
			const after = ref(
				link.successorId,
				link.successorKeyNumber,
				link.successorTitle,
			);
			return blocks
				? { task: before, other: after, direction: "blocks" as const }
				: { task: after, other: before, direction: "blocked_by" as const };
		}),
		...(mapping.preview && { columns: mapping.preview }),
	};
	// The list is only offered, so it is not part of the token.
	const move: EpicMove = {
		token: previewToken(preview),
		...preview,
		projects: await selectProjects(trx, workspaceId),
	};
	return { move, rows, ids, crossing, mapping };
}

type Preview = Awaited<ReturnType<typeof readPreview>>;

/** Moves the Tasks of a confirmed preview, after the Epic row itself moved. */
async function moveTasks(
	trx: DBTransaction,
	{ workspaceId, actor, epic, toId }: Input,
	{ rows, ids, crossing }: Preview,
): Promise<void> {
	// A deleted Task was in no preview; it stays and loses the Epic.
	await trx
		.updateTable("cards")
		.set({ epic_id: null })
		.where("epic_id", "=", epic.id)
		.where("deleted_at", "is not", null)
		.execute();
	await removeTaskLinks(
		trx,
		{ actor, workspaceId, projectId: epic.project_id, taskIds: ids },
		crossing,
	);
	if (ids.length === 0) return;
	await trx
		.updateTable("tracker_dependencies")
		.set({ project_id: toId })
		.where("predecessor_id", "in", ids)
		.where("successor_id", "in", ids)
		.execute();

	let position = await endOfBucketPosition(trx, workspaceId, toId, null);
	for (const row of rows) {
		const unplaced = row.column_id === null;
		// `cards_leave_sprint` ends the sprint and its trigger logs that.
		await trx
			.updateTable("cards")
			.set({
				project_id: toId,
				phase_id: null,
				version: sql`version + 1`,
				// A board card computes its own; a stored one would never move again.
				...(unplaced && {
					plan_position: position,
					updated_at: sql`now()`,
				}),
			})
			.where("id", "=", row.id)
			.execute();
		const changed = ["project", ...(row.phase_id === null ? [] : ["phase"])];
		if (unplaced) {
			position += POSITION_GAP;
			await recordTrackerItemActivity(
				trx,
				actor,
				workspaceId,
				"tracker_item_updated",
				{ cardId: row.id, payload: { title: row.title, changed } },
			);
		} else {
			await recordActivity(trx, actor, workspaceId, "update", {
				cardId: row.id,
				payload: { cardTitle: row.title, changed },
			});
		}
	}
}

/**
 * The preview of the move and, to apply it after a yes to that preview, the
 * writes for the Tasks. Writes nothing itself. Run in a transaction that holds
 * the workspace exclusively, inside `retryWhileBusy`.
 */
export async function planEpicMove(trx: DBTransaction, input: Input) {
	const preview = await readPreview(trx, input);
	return {
		move: preview.move,
		mapping: preview.mapping,
		apply: () => moveTasks(trx, input, preview),
	};
}
