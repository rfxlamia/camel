import { sql } from "kysely";
import type { DBExecutor } from "../../db/kysely.js";
import type { AvailabilityException, IsoDate } from "./capacity.js";

/** `weeklyMinutes` is null when not configured, which is not the same as 0. */
export interface MemberWeeklyHours {
	userId: number;
	weeklyMinutes: number | null;
}

/** Every current member of the workspace, configured or not. */
export async function listWeeklyHours(
	executor: DBExecutor,
	workspaceId: number,
): Promise<MemberWeeklyHours[]> {
	const rows = await executor
		.selectFrom("workspace_members as wm")
		.leftJoin("member_capacity as mc", (join) =>
			join
				.onRef("mc.workspace_id", "=", "wm.workspace_id")
				.onRef("mc.user_id", "=", "wm.user_id"),
		)
		.select(["wm.user_id", "mc.weekly_minutes"])
		.where("wm.workspace_id", "=", workspaceId)
		.execute();
	return rows.map((row) => ({
		userId: row.user_id,
		weeklyMinutes: row.weekly_minutes,
	}));
}

/** Null removes the configuration. */
export async function setWeeklyMinutes(
	executor: DBExecutor,
	workspaceId: number,
	userId: number,
	weeklyMinutes: number | null,
): Promise<void> {
	if (weeklyMinutes === null) {
		await executor
			.deleteFrom("member_capacity")
			.where("workspace_id", "=", workspaceId)
			.where("user_id", "=", userId)
			.execute();
		return;
	}
	await executor
		.insertInto("member_capacity")
		.values({
			workspace_id: workspaceId,
			user_id: userId,
			weekly_minutes: weeklyMinutes,
		})
		.onConflict((oc) =>
			oc
				.columns(["workspace_id", "user_id"])
				.doUpdateSet({ weekly_minutes: weeklyMinutes }),
		)
		.execute();
}

export interface MemberException extends AvailabilityException {
	id: number;
	userId: number;
}

/** Exceptions still running on or after `endingFrom`, earliest first. */
export async function listAvailability(
	executor: DBExecutor,
	workspaceId: number,
	endingFrom: IsoDate,
): Promise<MemberException[]> {
	const rows = await executor
		.selectFrom("member_availability")
		.select([
			"id",
			"user_id",
			"daily_minutes",
			sql<string>`start_date::text`.as("start_date"),
			sql<string>`end_date::text`.as("end_date"),
		])
		.where("workspace_id", "=", workspaceId)
		.where("end_date", ">=", endingFrom)
		.orderBy("start_date")
		.orderBy("id")
		.execute();
	return rows.map((row) => ({
		id: row.id,
		userId: row.user_id,
		startDate: row.start_date,
		endDate: row.end_date,
		dailyMinutes: row.daily_minutes,
	}));
}

export async function addAvailability(
	executor: DBExecutor,
	workspaceId: number,
	userId: number,
	exception: AvailabilityException,
): Promise<number> {
	const row = await executor
		.insertInto("member_availability")
		.values({
			workspace_id: workspaceId,
			user_id: userId,
			start_date: exception.startDate,
			end_date: exception.endDate,
			daily_minutes: exception.dailyMinutes,
		})
		.returning("id")
		.executeTakeFirstOrThrow();
	return row.id;
}

/** False when this member has no such exception. */
export async function deleteAvailability(
	executor: DBExecutor,
	workspaceId: number,
	userId: number,
	id: number,
): Promise<boolean> {
	const result = await executor
		.deleteFrom("member_availability")
		.where("id", "=", id)
		.where("workspace_id", "=", workspaceId)
		.where("user_id", "=", userId)
		.executeTakeFirst();
	return result.numDeletedRows > 0n;
}
