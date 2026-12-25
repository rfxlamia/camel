// #556: what each conversion between Task and Subtask changes, and what its
// preview says; `tracker-convert-epic.ts` does the Epic ones. Nothing is written
// here.
import type { DBTransaction } from "../../db/kysely.js";
import { planEpic } from "./tracker-convert-epic.js";
import { planFromEpic } from "./tracker-convert-from-epic.js";
import {
	type Card,
	currentSprint,
	type Group,
	group,
	lockById,
	lockSubtasks,
	type Names,
	onAgentBoard,
	overLimit,
} from "./tracker-convert-read.js";
import type { Change, ConversionWrite } from "./tracker-convert-write.js";

export type ConversionRequest = {
	to: "task" | "subtask" | "epic";
	parentId?: number;
	children?: "promote" | "detach" | "subtasks";
};

export type Plan =
	| { kind: "invalid"; error: string }
	| { kind: "refused"; code: string; error: string }
	| {
			kind: "plan";
			groups: Group[];
			/** Shown, but outside the token: reopening work can change them. */
			notes: Group[];
			write: Pick<ConversionWrite, "changes" | "unlink">;
	  };

export const UNSUPPORTED = "This conversion is not supported.";
const PARENT_MESSAGE = "Choose a Task from this task's project.";

export type PlanInput = {
	trx: DBTransaction;
	names: Names;
	workspaceId: number;
	card: Card;
	request: ConversionRequest;
};

async function columnLine(names: Names, card: Card) {
	const column = await names.column(card.column_id);
	return column ? `Column: ${column.title} (stays)` : "No column (stays)";
}

export const named = (label: string, name: string | null | undefined) =>
	name ? `${label}: ${name}` : null;

/** WIP notes for Subtasks that become Tasks where they are (D4). */
export async function promotedOverLimit(
	{ trx, names, card }: PlanInput,
	promoted: Card[],
) {
	const warnings: (string | null)[] = [];
	for (const columnId of new Set(promoted.map((sub) => sub.column_id))) {
		const added = promoted.filter((sub) => sub.column_id === columnId).length;
		// The card itself stops counting as a Task of its column.
		const left = columnId === card.column_id ? 1 : 0;
		warnings.push(await overLimit(trx, names, columnId, added - left));
	}
	return warnings;
}

async function planSubtask(input: PlanInput): Promise<Plan> {
	const { trx, names, workspaceId, card, request } = input;
	const { parentId } = request;
	if (parentId === undefined) {
		return { kind: "invalid", error: "Choose the Task it goes under." };
	}
	const parent =
		parentId === card.id
			? undefined
			: await lockById(trx, workspaceId, parentId);
	if (
		parent?.item_type !== "task" ||
		parent.project_id !== card.project_id ||
		(await onAgentBoard(trx, parent))
	) {
		return { kind: "invalid", error: PARENT_MESSAGE };
	}
	const subtasks = await lockSubtasks(trx, workspaceId, card.id);
	const live = subtasks.filter((sub) => sub.deleted_at === null);
	if (live.length > 0 && request.children !== "promote") {
		return {
			kind: "refused",
			code: "task_has_subtasks",
			error: "This task has Subtasks. Confirm making them Tasks.",
		};
	}
	const sprint = await currentSprint(trx, card.sprint_id);
	const links = await names.links(card);
	const promoted: Change[] = subtasks.map((sub) => ({
		card: sub,
		type: "task",
		parentId: null,
		projectId: card.project_id,
		epicId: card.epic_id,
		phaseId: null,
		sprintId: sub.deleted_at === null ? (sprint?.id ?? null) : null,
	}));
	const parentSprint = await currentSprint(trx, parent.sprint_id);
	const estimate = await names.estimate(card, card.project_id);
	const groups = [
		...group("Changes", [
			`Parent: ${names.ref(parent)}`,
			await columnLine(names, card),
		]),
		...group(`It takes from ${names.key(parent)}`, [
			named("Project", await names.project(parent.project_id)),
			named("Epic", await names.card(parent.epic_id)),
			named("Sprint", parentSprint?.name),
		]),
		...group("It loses", [
			named("Epic", await names.card(card.epic_id)),
			named("Phase", await names.phase(card.phase_id)),
			named("Sprint", sprint?.name),
			...links.map(({ line }) => line),
		]),
		...group("Subtasks that become Tasks", live.map(names.ref)),
		...(live.length
			? group("They keep", [
					named("Project", await names.project(card.project_id)),
					named("Epic", await names.card(card.epic_id)),
					named("Sprint", sprint?.name),
				])
			: []),
		...group("Estimates", [
			estimate && `${estimate} (stays)`,
			estimate && card.time_source === "subtasks"
				? "It counts its assignees' estimates again, not its Subtasks'."
				: null,
			estimate && parent.time_source === "subtasks"
				? `The total of ${names.key(parent)} changes.`
				: null,
		]),
	];
	return {
		kind: "plan",
		groups,
		notes: group("Note", await promotedOverLimit(input, live)),
		write: {
			// The Subtasks first, while the card is still their Task.
			changes: [
				...promoted,
				{
					card,
					type: "subtask",
					parentId: parent.id,
					projectId: null,
					epicId: null,
					phaseId: null,
					sprintId: null,
				},
			],
			unlink: [{ card, links: links.map(({ link }) => link) }],
		},
	};
}

async function planTask(input: PlanInput): Promise<Plan> {
	const { trx, names, workspaceId, card } = input;
	const parent = await lockById(trx, workspaceId, card.parent_id!);
	if (!parent) return { kind: "invalid", error: UNSUPPORTED };
	const sprint = await currentSprint(
		trx,
		parent.project_id === null ? null : parent.sprint_id,
	);
	const estimate = await names.estimate(card, parent.project_id);
	const groups = [
		...group("Changes", [
			`Parent: none (was ${names.ref(parent)})`,
			await columnLine(names, card),
		]),
		...group(`It takes from ${names.key(parent)}`, [
			named("Project", await names.project(parent.project_id)),
			named("Epic", await names.card(parent.epic_id)),
			named("Sprint", sprint?.name),
		]),
		...group("Estimates", [
			estimate && `${estimate} (stays)`,
			estimate && parent.time_source === "subtasks"
				? `The total of ${names.key(parent)} changes.`
				: null,
		]),
	];
	return {
		kind: "plan",
		groups,
		notes: group("Note", [await overLimit(trx, names, card.column_id, 1)]),
		write: {
			changes: [
				{
					card,
					type: "task",
					parentId: null,
					projectId: parent.project_id,
					epicId: parent.epic_id,
					phaseId: null,
					sprintId: sprint?.id ?? null,
				},
			],
			unlink: [],
		},
	};
}

export async function planConversion(input: PlanInput): Promise<Plan> {
	const { card, request } = input;
	if (card.item_type === "task" && request.to === "subtask") {
		return planSubtask(input);
	}
	if (card.item_type === "subtask" && request.to === "task") {
		return planTask(input);
	}
	if (card.item_type === "task" && request.to === "epic") {
		return planEpic(input);
	}
	if (card.item_type === "epic" && request.to === "task") {
		return planFromEpic(input);
	}
	return { kind: "invalid", error: UNSUPPORTED };
}
