// #411: capacity against planned effort for the rest of a running sprint. The
// calculation is the Team's (#414).
import { db } from "../../db/kysely.js";
import {
	countWorkingDays,
	loadCapacityInputs,
	type MemberLoad,
	type Period,
	summarizeCapacity,
} from "../workload/index.js";

export type SprintMemberLoad = MemberLoad & { displayName: string };

export type SprintCapacity = Period & {
	/** 0 when only a weekend is left: then no effort shows as planned. */
	workingDays: number;
	members: SprintMemberLoad[];
};

/**
 * Everyone with a part on open work of the sprint, with all their work in the
 * workspace that falls between today, or a later start, and the end date. The
 * caller leaves out an overdue sprint, which has no days left.
 */
export async function sprintCapacity(
	workspaceId: number,
	sprint: { id: number; startDate: string; endDate: string },
	today: string,
): Promise<SprintCapacity> {
	const period = {
		from: today > sprint.startDate ? today : sprint.startDate,
		to: sprint.endDate,
	};
	const workingDays = countWorkingDays(period);
	const inputs = await loadCapacityInputs(db, workspaceId, period.from);
	const inSprint = new Set(
		inputs.parts
			.filter((part) => part.sprintId === sprint.id)
			.map((part) => part.userId),
	);
	if (inSprint.size === 0) return { ...period, workingDays, members: [] };
	const users = await db
		.selectFrom("users")
		.select(["id", "display_name"])
		.where("id", "in", [...inSprint])
		.execute();
	const names = new Map(users.map((u) => [u.id, u.display_name]));
	const members = summarizeCapacity(inputs, period, today)
		.filter((load) => inSprint.has(load.userId))
		.map((load) => ({ ...load, displayName: names.get(load.userId)! }))
		.sort(
			(a, b) =>
				Number(b.overloaded) - Number(a.overloaded) ||
				a.displayName.localeCompare(b.displayName) ||
				a.userId - b.userId,
		);
	return { ...period, workingDays, members };
}
