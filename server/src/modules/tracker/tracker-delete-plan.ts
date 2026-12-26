// #557: what is under an item that is about to be deleted, what each choice does
// with it, and what the preview says. Nothing is written here.
import type { DBTransaction } from "../../db/kysely.js";
import { promotedOverLimit } from "./tracker-convert-plan.js";
import {
	type Card,
	currentSprint,
	type Group,
	group,
	lockByEpic,
	lockById,
	lockSubtasks,
	type Names,
	onAgentBoard,
} from "./tracker-convert-read.js";
import type { Change } from "./tracker-convert-write.js";

export type DeleteRequest = {
	children?: "keep" | "move" | "delete";
	moveToId?: number;
};

/** The live work under an item: Subtasks of a Task, Tasks of an Epic. */
export type Under = { tasks: Card[]; subtasks: Card[] };

export async function lockUnder(
	trx: DBTransaction,
	workspaceId: number,
	card: Card,
): Promise<Under> {
	const live = (rows: Card[]) => rows.filter((row) => row.deleted_at === null);
	const tasks =
		card.item_type === "epic"
			? live(await lockByEpic(trx, workspaceId, card.id))
			: [];
	const subtasks: Card[] = [];
	for (const task of card.item_type === "task" ? [card] : tasks) {
		subtasks.push(...live(await lockSubtasks(trx, workspaceId, task.id)));
	}
	return { tasks, subtasks };
}

export const hasUnder = ({ tasks, subtasks }: Under) =>
	tasks.length + subtasks.length > 0;

/** Where the work under `card` can go: its own type, in its project. */
export async function destinationsOf(
	trx: DBTransaction,
	names: Names,
	workspaceId: number,
	card: Card,
) {
	if (card.item_type === "subtask") return [];
	const rows = await trx
		.selectFrom("cards as c")
		.leftJoin("columns as col", "col.id", "c.column_id")
		.select(["c.id", "c.key_number", "c.title"])
		.where("c.workspace_id", "=", workspaceId)
		.where("c.item_type", "=", card.item_type)
		.where("c.project_id", "is not distinct from", card.project_id)
		.where("c.id", "<>", card.id)
		.where("c.deleted_at", "is", null)
		.where("col.board_id", "is", null)
		.orderBy("c.key_number")
		.execute();
	return rows.map((row) => ({
		id: row.id,
		key: names.key(row),
		title: row.title,
	}));
}

export async function destinationFor(
	trx: DBTransaction,
	workspaceId: number,
	card: Card,
	id: number,
): Promise<Card | null> {
	if (id === card.id || card.item_type === "subtask") return null;
	const found = await lockById(trx, workspaceId, id);
	return found?.item_type === card.item_type &&
		found.project_id === card.project_id &&
		!(await onAgentBoard(trx, found))
		? found
		: null;
}

/** The writes that take the live work away from `card` before it goes. */
export async function changesFor(
	trx: DBTransaction,
	card: Card,
	under: Under,
	request: DeleteRequest,
	destination: Card | null,
): Promise<Change[]> {
	const stays = (task: Card, epicId: number | null): Change => ({
		card: task,
		type: "task",
		parentId: null,
		projectId: task.project_id,
		epicId,
		phaseId: task.phase_id,
		sprintId: task.sprint_id,
	});
	if (request.children === "keep") {
		if (card.item_type === "epic") {
			return under.tasks.map((task) => stays(task, null));
		}
		// As a conversion does, a Subtask takes what it followed (#556).
		const sprint = await currentSprint(trx, card.sprint_id);
		return under.subtasks.map((sub) => ({
			card: sub,
			type: "task",
			parentId: null,
			projectId: card.project_id,
			epicId: card.epic_id,
			phaseId: null,
			sprintId: sprint?.id ?? null,
		}));
	}
	if (request.children !== "move" || !destination) return [];
	if (card.item_type === "epic") {
		return under.tasks.map((task) => stays(task, destination.id));
	}
	return under.subtasks.map((sub) => ({
		card: sub,
		type: "subtask",
		parentId: destination.id,
		projectId: null,
		epicId: null,
		phaseId: null,
		sprintId: null,
		label: "parent",
	}));
}

export async function describe(input: {
	trx: DBTransaction;
	names: Names;
	workspaceId: number;
	card: Card;
	under: Under;
	request: DeleteRequest;
	destination: Card | null;
}): Promise<{ groups: Group[]; notes: Group[] }> {
	const { trx, names, card, under, request, destination } = input;
	const children = card.item_type === "epic" ? under.tasks : under.subtasks;
	const lines = children.map(names.ref);
	const kept = request.children === "keep";
	const promoted = kept && card.item_type === "task";
	const groups = [
		...group("Moves to Trash", [names.ref(card)]),
		...group(
			"Also moves to Trash",
			request.children === "delete"
				? [...under.tasks, ...under.subtasks].map(names.ref)
				: [],
		),
		...group(
			promoted
				? "Subtasks that become Tasks"
				: "Tasks that stay without an Epic",
			kept ? lines : [],
		),
		...group(
			destination ? `Moves to ${names.ref(destination)}` : "",
			destination ? lines : [],
		),
	];
	const notes = promoted
		? group(
				"Note",
				await promotedOverLimit(
					{
						trx,
						names,
						workspaceId: input.workspaceId,
						card,
						request: { to: "subtask" },
					},
					under.subtasks,
				),
			)
		: [];
	return { groups, notes };
}
