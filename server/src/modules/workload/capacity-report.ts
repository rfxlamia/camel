import type { DBExecutor } from "../../db/kysely.js";
import { type ActiveFocus, loadActiveFocus } from "./active-focus.js";
import { addDays, type IsoDate, type Period, weekOf } from "./capacity.js";
import {
	listAvailability,
	listWeeklyHours,
	type MemberException,
} from "./capacity-store.js";
import {
	type CapacityInputs,
	type MemberLoad,
	summarizeCapacity,
} from "./effort.js";
import { loadEffortParts } from "./effort-query.js";
import { workspaceToday } from "./workspace-today.js";

export interface MemberCapacityReport extends MemberLoad {
	weeklyMinutes: number | null;
	/** Those that end in the current week or later. */
	exceptions: Omit<MemberException, "userId">[];
	/** The item of an unfinished Focus session, whichever week is shown. */
	focus: ActiveFocus | null;
}

export interface CapacityReport {
	week: Period;
	members: MemberCapacityReport[];
}

/**
 * What `summarizeCapacity` needs, with the exceptions that end on or after
 * `endingFrom` (the start of the period to summarize, or earlier).
 */
export async function loadCapacityInputs(
	executor: DBExecutor,
	workspaceId: number,
	endingFrom: IsoDate,
): Promise<
	Omit<CapacityInputs, "exceptions"> & { exceptions: MemberException[] }
> {
	const [members, exceptions, parts] = await Promise.all([
		listWeeklyHours(executor, workspaceId),
		listAvailability(executor, workspaceId, endingFrom),
		loadEffortParts(executor, workspaceId),
	]);
	return { members, exceptions, parts };
}

/** Every member's week: this one in the workspace's time zone, or the next. */
export async function getCapacityReport(
	executor: DBExecutor,
	workspaceId: number,
	{ next = false, now = new Date() }: { next?: boolean; now?: Date } = {},
): Promise<CapacityReport> {
	const today = await workspaceToday(executor, workspaceId, now);
	const current = weekOf(today);
	const week = next ? weekOf(addDays(current.from, 7)) : current;
	const [inputs, focus] = await Promise.all([
		loadCapacityInputs(executor, workspaceId, current.from),
		loadActiveFocus(executor, workspaceId),
	]);
	const loads = summarizeCapacity(inputs, week, today);
	return {
		week,
		members: loads.map((load, i) => ({
			...load,
			weeklyMinutes: inputs.members[i].weeklyMinutes,
			exceptions: inputs.exceptions
				.filter((e) => e.userId === load.userId)
				.map(({ userId: _, ...e }) => e),
			focus: focus.get(load.userId) ?? null,
		})),
	};
}
