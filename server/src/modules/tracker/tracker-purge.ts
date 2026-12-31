// #559: what was deleted 30 days ago loses its content for good. This writes no
// activity entry on purpose: the activity of the past must not change, so the
// "every mutation records activity" rule does not apply to it.
import { sql } from "kysely";
import { type DBTransaction, db } from "../../db/kysely.js";
import {
	type AttachmentStorage,
	getAttachmentStorage,
} from "../../lib/attachment-storage.js";
import { removeCopies, removeFromBaselines } from "./tracker-purge-copies.js";
import { removePurgedFiles } from "./tracker-purge-files.js";
import { purgeProjects } from "./tracker-purge-projects.js";
import {
	assertSameFolder,
	checkFolder,
	type Folder,
	PurgeStopped,
	type PurgeStopReason,
} from "./tracker-purge-store.js";
import { PURGED_TITLE } from "./tracker-purge-title.js";
import { TRASH_DAYS } from "./tracker-trash-read.js";

export const BATCH = 50;
/** A batch with fewer missing files than this never stops the run. */
const MISSING_FLOOR = 4;

export type PurgeResult = {
	/** Cards that lost their content in this run. */
	purged: number;
	attachmentsRemoved: number;
	filesFailed: number;
	/** Projects that lost their text in this run (#564). */
	projectsPurged: number;
	projectsFailed: boolean;
	stopped: PurgeStopReason | null;
};

/**
 * The exact complement of what Trash lists, by the database clock. Cards of an
 * agent board are never in Trash, so they are not purged either.
 */
export function selectDue(dbExec: DBTransaction | typeof db) {
	return dbExec
		.selectFrom("cards as c")
		.leftJoin("columns as col", "col.id", "c.column_id")
		.where(
			sql<boolean>`c.deleted_at <= now() - make_interval(days => ${TRASH_DAYS})`,
		)
		.where("c.purged_at", "is", null)
		.where("col.board_id", "is", null);
}

/** A large share of missing files means something else is wrong than the purge. */
export async function tooManyMissing(
	trx: DBTransaction,
	storage: AttachmentStorage,
	ids: number[],
): Promise<boolean> {
	const rows = await trx
		.selectFrom("attachments")
		.select(["thumbnail_path", "original_path"])
		.where("card_id", "in", ids)
		.execute();
	const paths = rows.flatMap((row) => [row.thumbnail_path, row.original_path]);
	let missing = 0;
	for (const file of paths) {
		if (!(await storage.has(file))) missing += 1;
	}
	return missing >= MISSING_FLOOR && missing * 2 > paths.length;
}

/** The text of these cards, which the caller has locked, and its copies. */
async function removeContent(trx: DBTransaction, ids: number[]): Promise<void> {
	// Before the titles go: old deletion entries are matched by title.
	await removeCopies(trx, ids);
	await trx.deleteFrom("card_comments").where("card_id", "in", ids).execute();
	await trx
		.deleteFrom("card_checklist_items")
		.where("card_id", "in", ids)
		.execute();
	await trx
		.deleteFrom("tracker_dependencies")
		.where((eb) =>
			eb.or([eb("predecessor_id", "in", ids), eb("successor_id", "in", ids)]),
		)
		.execute();
	await trx
		.updateTable("cards")
		.set({
			title: PURGED_TITLE,
			description: "",
			completion_reason: null,
			purged_at: sql`now()`,
		})
		.where("id", "in", ids)
		.execute();
	// After `purged_at` is set, which the database checks the change against.
	await removeFromBaselines(trx, ids);
}

/**
 * One batch in one transaction. Only deleted cards are locked, and one that a
 * restore holds is left for a later run.
 */
function purgeBatch(
	storage: AttachmentStorage,
	folder: Folder,
	acceptMissing: boolean,
): Promise<number> {
	return db.transaction().execute(async (trx) => {
		await sql`SET LOCAL lock_timeout = '2s'`.execute(trx);
		const due = await selectDue(trx)
			.select("c.id")
			.orderBy("c.deleted_at")
			.orderBy("c.id")
			.limit(BATCH)
			.forNoKeyUpdate("c")
			.skipLocked()
			.execute();
		const ids = due.map((row) => row.id);
		if (ids.length === 0) return 0;
		if (folder.id) {
			await assertSameFolder(storage, folder.id);
			if (!acceptMissing && (await tooManyMissing(trx, storage, ids))) {
				throw new PurgeStopped("files_missing_batch");
			}
		}
		await removeContent(trx, ids);
		return ids.length;
	});
}

/**
 * One run: first the files an earlier one left, then batch after batch of cards,
 * then projects. It can stop anywhere and run again.
 */
export async function purgeTrash({
	acceptMissing = false,
	shouldStop = () => false,
}: {
	acceptMissing?: boolean;
	/** Ends the run before its next batch or file, as at shutdown. */
	shouldStop?: () => boolean;
} = {}): Promise<PurgeResult> {
	const storage = getAttachmentStorage();
	const files = { removed: 0, failed: 0 };
	let projects = { projectsPurged: 0, projectsFailed: false };
	let purged = 0;
	let stopped: PurgeStopReason | null = null;
	try {
		const folder = await checkFolder(storage, { write: true, acceptMissing });
		const removeFiles = async () => {
			if (folder.id) {
				await removePurgedFiles(storage, folder.id, files, shouldStop);
			}
		};
		await removeFiles();
		while (!shouldStop()) {
			const batch = await purgeBatch(storage, folder, acceptMissing);
			if (batch === 0) break;
			purged += batch;
		}
		await removeFiles();
		projects = await purgeProjects(shouldStop);
	} catch (error) {
		if (!(error instanceof PurgeStopped)) throw error;
		stopped = error.reason;
	}
	return {
		purged,
		attachmentsRemoved: files.removed,
		filesFailed: files.failed,
		...projects,
		stopped,
	};
}
