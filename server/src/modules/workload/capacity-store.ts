import type { DBExecutor } from "../../db/kysely.js";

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
