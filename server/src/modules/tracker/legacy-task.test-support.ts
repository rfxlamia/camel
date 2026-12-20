import { allocateWorkItemKey } from "../../core/allocate-work-item-key.js";
import { POSITION_GAP } from "../../core/position.js";
import { db } from "../../db/kysely.js";
import { addCardAssignee } from "../../lib/card-assignees.js";
import { recordTrackerItemActivity } from "../../lib/tracker-item-activity.js";
export async function insertLegacyTask(
	workspaceId: number,
	mockCurrentUser: { id: number; username: string; displayName: string },
	title: string,
	tags?: { label: number; user: number },
) {
	return db.transaction().execute(async (trx) => {
		const { keyNumber } = await allocateWorkItemKey(trx, {
			workspaceId: workspaceId,
		});
		const status = await trx
			.selectFrom("tracker_vocabularies")
			.select("id")
			.where("workspace_id", "=", workspaceId)
			.where("kind", "=", "status")
			.where("slot", "=", "backlog")
			.executeTakeFirstOrThrow();
		const { id } = await trx
			.insertInto("cards")
			.values({
				workspace_id: workspaceId,
				title,
				column_id: null,
				key_number: keyNumber,
				status_id: status.id,
				position: 0,
				plan_position: keyNumber * POSITION_GAP,
				updated_at: new Date(),
			})
			.returning("id")
			.executeTakeFirstOrThrow();
		if (tags) {
			await trx
				.insertInto("card_labels")
				.values({ card_id: id, vocabulary_id: tags.label })
				.execute();
			await addCardAssignee(trx, id, tags.user);
		}
		await recordTrackerItemActivity(
			trx,
			{
				...mockCurrentUser,
				email: null,
				emailVerified: true,
				needsUsername: false,
			},
			workspaceId,
			"tracker_item_created",
			{ cardId: id, payload: { title, key: `CA-${keyNumber}` } },
		);
		return id;
	});
}
