import { db } from "../../../db/kysely.js";
import type { AvatarConfig } from "./avatar-config.js";

export interface VisibleAvatar {
	/** Raw users.avatar_config; validate before drawing. */
	config: unknown;
	/** Provider photo URL from OAuth sign-in, if any. */
	image: string | null;
}

export interface AvatarStore {
	getOwn(userId: number): Promise<unknown>;
	save(userId: number, config: AvatarConfig): Promise<void>;
	clear(userId: number): Promise<void>;
	/** The user's avatar data, or undefined unless they are the requester or share a workspace with them. */
	getVisible(
		requesterId: number,
		userId: number,
	): Promise<VisibleAvatar | undefined>;
}

export const avatarStore: AvatarStore = {
	async getOwn(userId) {
		const row = await db
			.selectFrom("users")
			.select("avatar_config")
			.where("id", "=", userId)
			.executeTakeFirst();
		return row?.avatar_config ?? null;
	},

	async save(userId, config) {
		await db
			.updateTable("users")
			.set({ avatar_config: JSON.stringify(config) })
			.where("id", "=", userId)
			.execute();
	},

	async clear(userId) {
		await db
			.updateTable("users")
			.set({ avatar_config: null })
			.where("id", "=", userId)
			.execute();
	},

	async getVisible(requesterId, userId) {
		const row = await db
			.selectFrom("users")
			.select(["avatar_config", "image"])
			.where("users.id", "=", userId)
			.where((eb) =>
				eb.or([
					eb("users.id", "=", requesterId),
					eb.exists(
						eb
							.selectFrom("workspace_members as mine")
							.innerJoin(
								"workspace_members as theirs",
								"theirs.workspace_id",
								"mine.workspace_id",
							)
							.select(eb.lit(1).as("one"))
							.where("mine.user_id", "=", requesterId)
							.whereRef("theirs.user_id", "=", "users.id"),
					),
				]),
			)
			.executeTakeFirst();
		if (!row) return undefined;
		return { config: row.avatar_config, image: row.image };
	},
};
