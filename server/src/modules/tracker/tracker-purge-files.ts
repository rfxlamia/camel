// #559: the second step of a purge. The attachment rows of purged cards are the
// queue of files to remove, so a run that stops in between loses neither.
import { db } from "../../db/kysely.js";
import type { AttachmentStorage } from "../../lib/attachment-storage.js";
import { logger } from "../../lib/logger.js";
import { assertSameFolder } from "./tracker-purge-store.js";

const PAGE = 50;

export type FileCounts = { removed: number; failed: number };

/** Paths of this row that a card which is not purged also uses. */
async function keptPaths(id: number, paths: string[]): Promise<Set<string>> {
	const rows = await db
		.selectFrom("attachments as a")
		.innerJoin("cards as c", "c.id", "a.card_id")
		.select(["a.thumbnail_path", "a.original_path"])
		.where("a.id", "!=", id)
		.where("c.purged_at", "is", null)
		.where((eb) =>
			eb.or([
				eb("a.thumbnail_path", "in", paths),
				eb("a.original_path", "in", paths),
			]),
		)
		.execute();
	return new Set(
		rows.flatMap((row) => [row.thumbnail_path, row.original_path]),
	);
}

/**
 * Removes the files, then the row, of every attachment of a purged card. A file
 * that cannot be removed keeps its row for a later run.
 */
export async function removePurgedFiles(
	storage: AttachmentStorage,
	folderId: string,
	counts: FileCounts,
	shouldStop: () => boolean,
): Promise<void> {
	let after = 0;
	while (!shouldStop()) {
		const rows = await db
			.selectFrom("attachments as a")
			.innerJoin("cards as c", "c.id", "a.card_id")
			.select(["a.id", "a.thumbnail_path", "a.original_path"])
			.where("c.purged_at", "is not", null)
			.where("a.id", ">", after)
			.orderBy("a.id")
			.limit(PAGE)
			.execute();
		if (rows.length === 0) return;
		for (const row of rows) {
			if (shouldStop()) return;
			after = row.id;
			const paths = [row.thumbnail_path, row.original_path];
			const kept = await keptPaths(row.id, paths);
			await assertSameFolder(storage, folderId);
			try {
				for (const file of paths) {
					if (!kept.has(file)) await storage.removeFile(file);
				}
			} catch (error) {
				counts.failed += 1;
				logger.error(
					{ code: (error as NodeJS.ErrnoException).code },
					"trash purge: a file could not be removed",
				);
				continue;
			}
			// The files are gone from the right folder, not only from sight.
			await assertSameFolder(storage, folderId);
			await db.deleteFrom("attachments").where("id", "=", row.id).execute();
			counts.removed += 1;
		}
	}
}
