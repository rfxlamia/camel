import type { DBExecutor } from "../../db/kysely.js";
import { type Capacity, capacityFor, type Period, weekOf } from "./capacity.js";
import {
	listAvailability,
	listWeeklyHours,
	type MemberException,
} from "./capacity-store.js";
import { workspaceToday } from "./workspace-today.js";

export interface MemberCapacityReport extends Capacity {
	userId: number;
	weeklyMinutes: number | null;
	/** Those that end in this week or later. */
	exceptions: Omit<MemberException, "userId">[];
}

export interface CapacityReport {
	week: Period;
	members: MemberCapacityReport[];
}

/** Every member's capacity in the current week of the workspace. */
export async function getCapacityReport(
	executor: DBExecutor,
	workspaceId: number,
	now: Date = new Date(),
): Promise<CapacityReport> {
	const week = weekOf(await workspaceToday(executor, workspaceId, now));
	const [members, exceptions] = await Promise.all([
		listWeeklyHours(executor, workspaceId),
		listAvailability(executor, workspaceId, week.from),
	]);
	return {
		week,
		members: members.map((member) => {
			const own = exceptions
				.filter((e) => e.userId === member.userId)
				.map(({ userId: _, ...e }) => e);
			return {
				...member,
				exceptions: own,
				...capacityFor(member.weeklyMinutes, own, week),
			};
		}),
	};
}
