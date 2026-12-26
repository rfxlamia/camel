import { access } from "node:fs/promises";
import * as path from "node:path";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { db } from "../../db/kysely.js";
import { deleteColumnAndCards } from "../../lib/delete-column.test-support.js";
import { insertSpareColumns } from "../../lib/spare-columns.test-support.js";
import {
	app,
	attachmentRows,
	countFiles,
	type UploadFixture,
	waitBriefly,
	withUploadFixture,
} from "./card-attachments-upload.support.js";

const integration = describe.skipIf(!process.env.RUN_INTEGRATION);

/** #557: the files stay while the card is in Trash, but nobody can read them. */
async function expectKept(fixture: UploadFixture): Promise<void> {
	await waitBriefly();
	const rows = await attachmentRows(fixture.cardId);
	expect(rows).toHaveLength(2);
	for (const row of rows) {
		for (const file of [row.thumbnail_path, row.original_path]) {
			await expect(
				access(path.join(fixture.storage.root, file)),
			).resolves.toBeUndefined();
		}
	}
	expect(await countFiles(fixture.storage.root)).toBe(4);
	const read = await request(app).get(
		`/api/workspaces/${fixture.workspaceId}/cards/${fixture.cardId}/attachments/${rows[0]!.id}/original`,
	);
	expect(read.status).toBe(404);
}

integration("attachments of a deleted card", () => {
	it("stay after the card is deleted", async () => {
		await withUploadFixture(2, async (fixture) => {
			const response = await request(app).delete(
				`/api/workspaces/${fixture.workspaceId}/cards/${fixture.cardId}`,
			);
			expect(response.status).toBe(204);
			await expectKept(fixture);
		});
	});

	it("stay after its column is deleted", async () => {
		await withUploadFixture(2, async (fixture) => {
			const { column_id } = await db
				.selectFrom("cards")
				.select("column_id")
				.where("id", "=", fixture.cardId)
				.executeTakeFirstOrThrow();
			await insertSpareColumns(fixture.workspaceId);
			const response = await deleteColumnAndCards(
				app,
				`/api/workspaces/${fixture.workspaceId}/columns/${column_id}`,
			);
			expect(response.status).toBe(204);
			await expectKept(fixture);
		});
	});
});
