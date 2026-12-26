// #556: what a conversion from Epic to Task changes, and what its preview says.
// Nothing is written here.

import { sql } from "kysely";
import {
	type ColumnStatusSlot,
	firstColumnForSlot,
	mapColumnSlots,
} from "../../core/column-status-map.js";
import { POSITION_GAP } from "../../core/position.js";
import { checkWipLimit } from "../../core/wip.js";
import { isArchivedWork } from "../../lib/archived-projects.js";
import { getHumanColumns } from "../../lib/effective-workflow.js";
import { statusIdOfSlot } from "../../lib/epic-state.js";
import {
	NO_BACKLOG_MESSAGE,
	validateSignableAssignee,
} from "../../lib/task-create-backlog.js";
import { statusOf } from "./tracker-convert-epic.js";
import { named, type Plan, type PlanInput } from "./tracker-convert-plan.js";
import {
	currentSprint,
	group,
	lockByEpic,
	lockSubtasks,
	onAgentBoard,
} from "./tracker-convert-read.js";
import type { Change, ConversionWrite } from "./tracker-convert-write.js";

/**
 * Where an Epic becomes a Task (D3): the first column of its status, else the
 * first Backlog column with that status, both in its project's effective
 * workflow (#472). Locked, with room for one more Task.
 */
async function placeByStatus(input: PlanInput) {
	const { trx, workspaceId, card } = input;
	const status = await statusOf(input, card.status_id);
	// A canceled card has no column of its own and keeps its status.
	const wanted = (
		status.slot === "canceled" ? "backlog" : status.slot
	) as ColumnStatusSlot;
	const columns = await getHumanColumns(trx, workspaceId, card.project_id);
	const found = firstColumnForSlot(columns, wanted);
	const slot = found === undefined ? "backlog" : wanted;
	const id = found ?? firstColumnForSlot(columns, "backlog");
	if (id === undefined) return { error: NO_BACKLOG_MESSAGE };
	const column = await trx
		.selectFrom("columns")
		.select([
			"id",
			"title",
			"position",
			"is_done",
			"status_role",
			"wip_limit",
			"is_signable",
			"signable_assignee_id",
		])
		.where("id", "=", id)
		.where("retired_at", "is", null)
		.forUpdate()
		.noWait()
		.executeTakeFirst();
	if (!column || mapColumnSlots([column]).get(id) !== slot) {
		return { error: "The columns changed. Try again." };
	}
	const statusId =
		slot === wanted
			? card.status_id!
			: await statusIdOfSlot(trx, workspaceId, "backlog");
	return { column, statusId, status };
}

export async function planFromEpic(input: PlanInput): Promise<Plan> {
	const { trx, names, workspaceId, card, request } = input;
	const tasks = await lockByEpic(trx, workspaceId, card.id);
	const live = tasks.filter((task) => task.deleted_at === null);
	const toSubtasks = request.children === "subtasks";
	if (live.length > 0 && !toSubtasks && request.children !== "detach") {
		return {
			kind: "refused",
			code: "epic_has_tasks",
			error: "Choose what happens to the Tasks of this Epic.",
		};
	}
	const under: Change[] = [];
	const losses: (string | null)[] = [];
	const unlink: ConversionWrite["unlink"] = [];
	for (const task of live) {
		if (!toSubtasks) break;
		if (await onAgentBoard(trx, task)) {
			return {
				kind: "invalid",
				error: `${names.key(task)} is on an agent board.`,
			};
		}
		const subtasks = await lockSubtasks(trx, workspaceId, task.id);
		if (subtasks.some((sub) => sub.deleted_at === null)) {
			return {
				kind: "refused",
				code: "task_has_subtasks",
				error: `${names.key(task)} has Subtasks, so it cannot become a Subtask. Keep the Tasks as Tasks, or delete those Subtasks first.`,
			};
		}
		// Deleted ones can come back, so they become Tasks of their own.
		under.push(
			...subtasks.map(
				(sub): Change => ({
					card: sub,
					type: "task",
					parentId: null,
					projectId: task.project_id,
					epicId: null,
					phaseId: null,
					sprintId: null,
				}),
			),
		);
		const links = await names.links(task);
		const sprint = await currentSprint(trx, task.sprint_id);
		const phase = await names.phase(task.phase_id);
		losses.push(
			...[
				named("Phase", phase),
				named("Sprint", sprint?.name),
				...links.map(({ line }) => line),
			].map((line) => line && `${names.key(task)} ${line}`),
		);
		unlink.push({ card: task, links: links.map(({ link }) => link) });
	}
	const changes = tasks.map((task): Change => {
		const goesUnder = toSubtasks && task.deleted_at === null;
		return {
			card: task,
			type: goesUnder ? "subtask" : "task",
			parentId: goesUnder ? card.id : null,
			projectId: goesUnder ? null : task.project_id,
			epicId: null,
			phaseId: goesUnder ? null : task.phase_id,
			sprintId: goesUnder ? null : task.sprint_id,
		};
	});

	const place = await placeByStatus(input);
	if ("error" in place) {
		return {
			kind: "refused",
			code: "status_column_unmappable",
			error: place.error!,
		};
	}
	const { column, statusId, status } = place;
	const { n } = await trx
		.selectFrom("cards")
		.select(sql<number>`count(*)::int`.as("n"))
		.where("column_id", "=", column.id)
		.where("item_type", "=", "task")
		.where(sql<boolean>`NOT ${isArchivedWork("cards")}`)
		.where("deleted_at", "is", null)
		.executeTakeFirstOrThrow();
	if (
		!checkWipLimit({
			currentCount: n,
			wipLimit: column.wip_limit,
			isSameColumn: false,
		}).allowed
	) {
		return {
			kind: "refused",
			code: "wip_limit_reached",
			error: `${column.title} is at its WIP limit.`,
		};
	}
	const fieldErrors: Record<string, string> = {};
	await validateSignableAssignee(trx, workspaceId, column, fieldErrors);
	if (fieldErrors.columnId) {
		return { kind: "invalid", error: fieldErrors.columnId };
	}
	const after = await statusOf(input, statusId);
	const estimate = await names.estimate(card, card.project_id);
	const groups = [
		...group("Changes", [
			`Column: ${column.title}`,
			statusId === card.status_id
				? null
				: `Status: ${status.name} to ${after.name}`,
			named("Project", await names.project(card.project_id)),
		]),
		...group(
			toSubtasks
				? "Tasks that become its Subtasks"
				: "Tasks that lose this Epic",
			live.map(names.ref),
		),
		...group("They lose", losses),
		...group("Estimates", [estimate && `${estimate} (counts again)`]),
	];
	return {
		kind: "plan",
		groups,
		notes: [],
		write: {
			// The Task first: what goes under it needs a Task as parent.
			changes: [
				{
					card,
					type: "task",
					parentId: null,
					projectId: card.project_id,
					epicId: null,
					phaseId: null,
					sprintId: null,
					columnId: column.id,
					position: sql<number>`COALESCE((SELECT MAX(position) FROM cards
						WHERE column_id = ${column.id} AND deleted_at IS NULL), 0)
						+ ${POSITION_GAP}`,
					statusId,
					// The row's last change, never now: the Epic was done back then.
					doneAt: column.is_done
						? sql<Date>`COALESCE(done_at, completed_at, updated_at, created_at)`
						: null,
					...(after.slot !== "done" && { completedAt: null }),
					assigneeId: column.is_signable ? column.signable_assignee_id : null,
					key: names.key(card),
				},
				...changes,
				...under,
			],
			unlink,
		},
	};
}
