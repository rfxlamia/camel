// #556: what a conversion between Task and Epic changes, and what its preview
// says. Nothing is written here.
import { type EpicState, statusIdForEpicState } from "../../lib/epic-state.js";
import {
	named,
	type Plan,
	type PlanInput,
	promotedOverLimit,
} from "./tracker-convert-plan.js";
import {
	type Card,
	currentSprint,
	group,
	lockSubtasks,
} from "./tracker-convert-read.js";
import type { Change } from "./tracker-convert-write.js";

const STATE_LABELS: Record<EpicState, string> = {
	planned: "Planned",
	in_progress: "In Progress",
	done: "Done",
	canceled: "Canceled",
};
const CLOSED = ["completed", "canceled"];

export async function statusOf(
	{ trx }: Pick<PlanInput, "trx">,
	id: number | null,
) {
	const row = await trx
		.selectFrom("tracker_vocabularies")
		.select(["name", "slot", "category"])
		.where("id", "=", id)
		.executeTakeFirst();
	const slot =
		row?.slot ??
		{ completed: "done", canceled: "canceled", started: "in_progress" }[
			row?.category as string
		] ??
		"backlog";
	return { name: row?.name ?? "", slot };
}

/** An Epic is Done only as its completion rule allows (D9). */
async function epicStateFor(
	input: PlanInput,
	subtasks: Card[],
): Promise<EpicState> {
	const { slot } = await statusOf(input, input.card.status_id);
	if (slot === "canceled" || slot === "in_progress") return slot;
	if (slot !== "done") return "planned";
	const ids = subtasks.map((sub) => sub.status_id);
	const statuses = ids.length
		? await input.trx
				.selectFrom("tracker_vocabularies")
				.select(["id", "category"])
				.where("id", "in", ids)
				.execute()
		: [];
	const categories = ids.map(
		(id) => statuses.find((row) => row.id === id)?.category ?? "",
	);
	return categories.includes("completed") &&
		categories.every((category) => CLOSED.includes(category))
		? "done"
		: "in_progress";
}

export async function planEpic(input: PlanInput): Promise<Plan> {
	const { trx, names, workspaceId, card } = input;
	if (card.project_id === null) {
		return {
			kind: "invalid",
			error: "Add this task to a project before turning it into an Epic.",
		};
	}
	const subtasks = await lockSubtasks(trx, workspaceId, card.id);
	const live = subtasks.filter((sub) => sub.deleted_at === null);
	const state = await epicStateFor(input, live);
	const sprint = await currentSprint(trx, card.sprint_id);
	const links = await names.links(card);
	const column = await names.column(card.column_id);
	const estimate = await names.estimate(card, card.project_id);
	const groups = [
		...group("Changes", [
			column ? `Column: none (was ${column.title})` : "No column (stays)",
			`Epic state: ${STATE_LABELS[state]}`,
		]),
		...group("It loses", [
			named("Epic", await names.card(card.epic_id)),
			named("Phase", await names.phase(card.phase_id)),
			named("Sprint", sprint?.name),
			...links.map(({ line }) => line),
		]),
		...group("Subtasks that become its Tasks", live.map(names.ref)),
		...(live.length ? group("They keep", [named("Sprint", sprint?.name)]) : []),
		...group("Estimates", [
			estimate && `${estimate} (stored, but an Epic has none)`,
		]),
	];
	const converted: Change = {
		card,
		type: "epic",
		parentId: null,
		projectId: card.project_id,
		epicId: null,
		phaseId: null,
		sprintId: null,
		columnId: null,
		statusId: await statusIdForEpicState(trx, workspaceId, state),
		// Only finished work has a completion time.
		...(state !== "done" && { doneAt: null, completedAt: null }),
		key: names.key(card),
	};
	return {
		kind: "plan",
		groups,
		notes: group("Note", await promotedOverLimit(input, live)),
		write: {
			// The Epic first, then the Tasks that join it.
			changes: [
				converted,
				...subtasks.map(
					(sub): Change => ({
						card: sub,
						type: "task",
						parentId: null,
						projectId: card.project_id,
						epicId: card.id,
						phaseId: null,
						sprintId: sub.deleted_at === null ? (sprint?.id ?? null) : null,
					}),
				),
			],
			unlink: [{ card, links: links.map(({ link }) => link) }],
		},
	};
}
