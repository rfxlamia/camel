// #478: a Task leaves its project only after the member saw what goes along and
// what is lost. Subtasks store no project, so they follow without a write.
import { z } from "zod";
import type { AuthUser } from "../auth.js";
import type { DBTransaction } from "../db/kysely.js";
import {
	type ColumnChoices,
	type ColumnMapping,
	type MappingCard,
	type MappingRead,
	mapCards,
	needsAnswer,
	readColumnMapping,
} from "./column-mapping.js";
import {
	type Named,
	named,
	previewToken,
	selectPlacedCards,
	selectSubtasks,
	type TaskRef,
	taskRef,
} from "./project-move-read.js";
import { removeTaskLinks, selectLiveLinks } from "./work-item-dependencies.js";
import { taskEpicError } from "./work-item-epic.js";

const TOKEN_MESSAGE = "confirmMove must be the token of a preview";
/** Body field `confirmMove`: the member's yes to the preview of that token. */
export const confirmMoveField = z
	.string({ error: TOKEN_MESSAGE })
	.max(64, { error: TOKEN_MESSAGE })
	.optional();

/** What a move does; `token` changes with anything the member can see here. */
export type ProjectMove = {
	token: string;
	task: { key: string | null; title: string };
	/** `null` when the Task had no project (#472). */
	from: Named | null;
	/** `null` when the Task only leaves. */
	to: Named | null;
	/** Where the Task stays; `null` without a column. */
	column: Named | null;
	subtasks: TaskRef[];
	epic: TaskRef | null;
	phase: Named | null;
	/** Its current sprint, also a planned one that is hidden just now. */
	sprint: Named | null;
	dependencies: (TaskRef & { direction: "blocks" | "blocked_by" })[];
	/** The live projects in list order, for the dialog's choice (#472). */
	projects: Named[];
	/** Only when a column needs a destination in the new workflow (#472). */
	columns?: ColumnMapping;
};

/** The 409 body of a move that did not happen yet, of a Task or an Epic. */
export const projectMoveAnswer = <T extends object>(move: T) => ({
	error:
		"tasks" in move
			? "Moving this Epic to another project needs a confirmation."
			: "from" in move && move.from === null
				? "Choose the columns of this task in its new project."
				: "Moving this task out of its project needs a confirmation.",
	code: "project_move",
	move,
});

type Placement = {
	workspaceId: number;
	actor: AuthUser;
	/** The stored Task. Its row must be locked, after the workspace. */
	card: { id: number; project_id: number | null; epic_id: number | null };
	/** Only what the request sets, checked under those locks. */
	projectId: number | null | undefined;
	epicId: number | null | undefined;
	confirmed: string | undefined;
	/** The member's destination of each source column (#472). */
	columns?: ColumnChoices;
};

async function readMove(
	trx: DBTransaction,
	{ workspaceId, card }: Placement,
	fromId: number | null,
	to: Named | null,
	columns: MappingRead,
) {
	const row = await selectPlacedCards(trx, workspaceId)
		.leftJoin("cards as e", "e.id", "c.epic_id")
		.select([
			"e.id as epic_id",
			"e.key_number as epic_key_number",
			"e.title as epic_title",
		])
		.where("c.id", "=", card.id)
		.executeTakeFirstOrThrow();
	const ref = (id: number, keyNumber: number | null, title: string) =>
		taskRef(row.workspace_name, id, keyNumber, title);
	const subtasks = await selectSubtasks(trx, [card.id]);
	// Without a project there are no dependency links to lose.
	const links =
		fromId === null
			? []
			: await selectLiveLinks(trx, fromId)
					.where((eb) =>
						eb.or([
							eb("d.predecessor_id", "=", card.id),
							eb("d.successor_id", "=", card.id),
						]),
					)
					.execute();
	const preview = {
		task: { key: ref(card.id, row.key_number, "").key, title: row.title },
		from: named(fromId, row.project_name),
		to,
		column: named(row.column_id, row.column_name),
		subtasks: subtasks.map((sub) => ref(sub.id, sub.key_number, sub.title)),
		epic:
			row.epic_id === null
				? null
				: ref(row.epic_id, row.epic_key_number, row.epic_title ?? ""),
		phase: named(row.phase_id, row.phase_name),
		sprint: named(row.sprint_id, row.sprint_name),
		dependencies: links
			.map((link) =>
				link.predecessorId === card.id
					? {
							...ref(
								link.successorId,
								link.successorKeyNumber,
								link.successorTitle,
							),
							direction: "blocks" as const,
						}
					: {
							...ref(
								link.predecessorId,
								link.predecessorKeyNumber,
								link.predecessorTitle,
							),
							direction: "blocked_by" as const,
						},
			)
			.sort((a, b) => a.id - b.id),
		...(columns.preview && { columns: columns.preview }),
	};
	const projects = await trx
		.selectFrom("tracker_projects")
		.select(["id", "name"])
		.where("workspace_id", "=", workspaceId)
		.orderBy("position")
		.orderBy("id")
		.execute();
	// The list is only offered, so it is not part of the token.
	const move: ProjectMove = {
		token: previewToken(preview),
		...preview,
		projects,
	};
	return { move, links };
}

/**
 * Whether the Task may take this project and Epic. A Task that leaves its
 * project answers `move` until `confirmed` is the token of what is stored now;
 * then its links are gone, and the caller writes the rest: `clearsEpic` says
 * that the Epic goes too, and the `cards_leave_sprint` trigger ends the sprint.
 * A Task that had no project answers `move` only when a column needs a choice.
 * `moves` are the cards whose column is not in the new project's workflow; the
 * caller moves them after it wrote the project (#472).
 * After the commit of a move (`leftProject`), publish `tracker.project.updated`:
 * the Epics and links of both projects changed, not only this Task.
 * Nothing is written before any other answer. Run the transaction in
 * `retryWhileBusy`.
 */
export async function settleTaskPlacement(
	trx: DBTransaction,
	input: Placement,
): Promise<
	| { error: string }
	| { move: ProjectMove }
	| { leftProject: boolean; clearsEpic: boolean; moves: MappingCard[] }
> {
	const { workspaceId, actor, card, projectId, confirmed } = input;
	const from = card.project_id;
	const changes = projectId !== undefined && projectId !== from;
	const leftProject = changes && from !== null;
	const clearsEpic =
		leftProject && input.epicId === undefined && card.epic_id !== null;
	const error = await taskEpicError(trx, workspaceId, card, {
		epicId: clearsEpic ? null : input.epicId,
		projectId,
	});
	if (error) return { error };
	if (!changes) return { leftProject, clearsEpic, moves: [] };

	const mapping = await readColumnMapping(trx, {
		workspaceId,
		taskId: card.id,
		toProjectId: projectId,
	});
	// Joining a project asks only when the columns leave a question.
	const asks = leftProject || needsAnswer(mapping, input.columns);
	let links: Awaited<ReturnType<typeof readMove>>["links"] = [];
	if (asks || confirmed !== undefined) {
		const to =
			projectId === null
				? null
				: await trx
						.selectFrom("tracker_projects")
						.select(["id", "name"])
						.where("id", "=", projectId)
						.executeTakeFirstOrThrow();
		const read = await readMove(trx, input, from, to, mapping);
		const stale =
			confirmed === undefined ? asks : confirmed !== read.move.token;
		if (stale) return { move: read.move };
		links = read.links;
	}
	const mapped = mapCards(mapping, input.columns);
	if ("error" in mapped) return mapped;
	if (from !== null) {
		await removeTaskLinks(
			trx,
			{ actor, workspaceId, projectId: from, taskIds: [card.id] },
			links,
		);
	}
	return { leftProject, clearsEpic, moves: mapped.cards };
}
