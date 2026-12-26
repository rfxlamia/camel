// #559: what the next run would remove. The counts are read in a read-only
// transaction, and the folder is checked without writing its id.
import { sql } from "kysely";
import { db } from "../../db/kysely.js";
import { getAttachmentStorage } from "../../lib/attachment-storage.js";
import { selectDue } from "./tracker-purge.js";
import { countCopies } from "./tracker-purge-copies.js";
import {
	checkFolder,
	type Folder,
	PurgeStopped,
	type PurgeStopReason,
} from "./tracker-purge-store.js";

async function folderState(
	acceptMissing: boolean,
): Promise<Folder["state"] | PurgeStopReason> {
	try {
		const storage = getAttachmentStorage();
		return (await checkFolder(storage, { write: false, acceptMissing })).state;
	} catch (error) {
		if (error instanceof PurgeStopped) return error.reason;
		throw error;
	}
}

export async function dryRunPurge(acceptMissing: boolean) {
	const folder = await folderState(acceptMissing);
	const storage = getAttachmentStorage();
	return db.transaction().execute(async (trx) => {
		await sql`SET TRANSACTION READ ONLY`.execute(trx);
		const ids = (await selectDue(trx).select("c.id").execute()).map(
			(row) => row.id,
		);
		const count = async (statement: ReturnType<typeof sql>) => {
			const { rows } = await statement.execute(trx);
			return (rows[0] as { n: number }).n;
		};
		const due = sql`ANY(${ids}::int[])`;
		const comments = await count(
			sql`SELECT count(*)::int AS n FROM card_comments WHERE card_id = ${due}`,
		);
		const checklistItems = await count(
			sql`SELECT count(*)::int AS n FROM card_checklist_items WHERE card_id = ${due}`,
		);
		const dependencies = await count(
			sql`SELECT count(*)::int AS n FROM tracker_dependencies
				WHERE predecessor_id = ${due} OR successor_id = ${due}`,
		);
		// Also the files an earlier run left behind.
		const { rows: attachments } = await sql<{
			thumbnail_path: string;
			original_path: string;
		}>`
			SELECT a.thumbnail_path, a.original_path FROM attachments AS a
			JOIN cards AS p ON p.id = a.card_id
			WHERE p.purged_at IS NOT NULL OR p.id = ${due}`.execute(trx);
		const paths = attachments.flatMap((row) => [
			row.thumbnail_path,
			row.original_path,
		]);
		let missingFiles = 0;
		for (const file of paths) {
			if (!(await storage.has(file))) missingFiles += 1;
		}
		return {
			folder,
			cards: ids.length,
			comments,
			checklistItems,
			dependencies,
			attachments: attachments.length,
			files: paths.length,
			missingFiles,
			...(await countCopies(trx, ids)),
		};
	});
}
