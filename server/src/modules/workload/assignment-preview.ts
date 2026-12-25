import type { DBExecutor } from "../../db/kysely.js";
import { selectWorkItemRows } from "../../lib/work-item-response.js";
import { type Period, weekOf } from "./capacity.js";
import { loadCapacityInputs } from "./capacity-report.js";
import { spreadWindow, summarizeCapacity } from "./effort.js";
import { ownPartsCount, withPlanning } from "./effort-query.js";
import { workspaceToday } from "./workspace-today.js";

export interface AssignmentMark {
	userId: number;
	mark: "unavailable" | "over_capacity";
}

export type AssignmentTarget =
	| { cardId: number }
	| { cardId?: undefined; startDate?: string; dueDate?: string };

function loadCard(executor: DBExecutor, workspaceId: number, cardId: number) {
	const rows = selectWorkItemRows(executor)
		.clearSelect()
		.where("c.id", "=", cardId)
		.where("c.workspace_id", "=", workspaceId)
		.where("c.deleted_at", "is", null)
		.where("c.key_number", "is not", null);
	return withPlanning(rows).executeTakeFirst();
}

/** Each member's own estimate of the card, also while not assigned to it. */
async function retainedParts(
	executor: DBExecutor,
	cardId: number,
): Promise<Map<number, number>> {
	const rows = await executor
		.selectFrom("card_time_estimates")
		.select(["user_id", "minutes"])
		.where("card_id", "=", cardId)
		.execute();
	return new Map(rows.map((row) => [row.user_id, row.minutes]));
}

/**
 * The members to mark before one is given this item (#414): unavailable in its
 * period, or over capacity once their known part of it is added. An unknown
 * part adds nothing. Null when the card is not there.
 */
export async function getAssignmentMarks(
	executor: DBExecutor,
	workspaceId: number,
	target: AssignmentTarget,
	now: Date = new Date(),
): Promise<AssignmentMark[] | null> {
	const card = target.cardId
		? await loadCard(executor, workspaceId, target.cardId)
		: undefined;
	if (target.cardId && !card) return null;

	const today = await workspaceToday(executor, workspaceId, now);
	const window = spreadWindow(
		card
			? {
					startDate: card.start_date,
					dueDate: card.due_date,
					sprintStartDate: card.sprint_start,
					sprintEndDate: card.sprint_end,
				}
			: {
					startDate: ("startDate" in target && target.startDate) || null,
					dueDate: ("dueDate" in target && target.dueDate) || null,
					sprintStartDate: null,
					sprintEndDate: null,
				},
	);
	const period: Period = window && window.to >= today ? window : weekOf(today);

	const counts =
		card?.estimates_on &&
		(await ownPartsCount(executor, workspaceId, target.cardId!));
	const known = counts
		? await retainedParts(executor, target.cardId!)
		: new Map<number, number>();

	const inputs = await loadCapacityInputs(executor, workspaceId, period.from);
	// The item's own parts are added from `known`, assigned or not.
	const parts = inputs.parts.filter((part) => part.itemId !== target.cardId);
	const loads = summarizeCapacity({ ...inputs, parts }, period, today);

	return loads.flatMap(({ userId, ...load }): AssignmentMark[] => {
		if (load.unavailable) return [{ userId, mark: "unavailable" }];
		const projected = load.plannedMinutes + (known.get(userId) ?? 0);
		return load.capacityMinutes !== null && projected > load.capacityMinutes
			? [{ userId, mark: "over_capacity" }]
			: [];
	});
}
