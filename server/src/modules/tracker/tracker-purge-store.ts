// #559: proof that the attachment folder is the one of this database. A file
// that is missing there is gone; in a wrong or unmounted folder it only seems
// so, and removing its row would leave the real file behind for good.
import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { access, readFile, rename, stat, writeFile } from "node:fs/promises";
import * as path from "node:path";
import { db } from "../../db/kysely.js";
import type { AttachmentStorage } from "../../lib/attachment-storage.js";
import { logger } from "../../lib/logger.js";

export const STORE_ID_FILE = ".camel-attachment-store";
const SAMPLE_ROWS = 50;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

export type PurgeStopReason =
	| "folder_unavailable"
	| "wrong_folder"
	| "files_missing_first_run"
	| "files_missing_batch";

/** Ends a run before it changes anything more. */
export class PurgeStopped extends Error {
	constructor(
		readonly reason: PurgeStopReason,
		options?: ErrorOptions,
	) {
		super(`purge stopped: ${reason}`, options);
	}
}

/** `id` is null when the database holds no attachment, so no file is at stake. */
export type Folder = {
	state: "no_attachments" | "matched" | "adopted" | "would_adopt";
	id: string | null;
};

async function assertUsable(root: string): Promise<void> {
	try {
		if (!(await stat(root)).isDirectory()) throw new Error("not a folder");
		await access(root, constants.R_OK | constants.W_OK | constants.X_OK);
	} catch (error) {
		throw new PurgeStopped("folder_unavailable", { cause: error });
	}
}

async function idInFolder(root: string): Promise<string | null> {
	try {
		const text = await readFile(path.join(root, STORE_ID_FILE), "utf8");
		return text.trim();
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
		throw new PurgeStopped("folder_unavailable", { cause: error });
	}
}

const storedId = async () =>
	(await db.selectFrom("attachment_store").select("id").executeTakeFirst())?.id;

/**
 * The folder has no id yet. It is the right one only if it holds files the
 * database names: at least one of the newest rows' files, always, and more than
 * half of them unless missing files are accepted.
 */
async function assertHoldsFiles(
	storage: AttachmentStorage,
	acceptMissing: boolean,
): Promise<void> {
	const rows = await db
		.selectFrom("attachments")
		.select(["thumbnail_path", "original_path"])
		.orderBy("created_at", "desc")
		.orderBy("id", "desc")
		.limit(SAMPLE_ROWS)
		.execute();
	const paths = rows.flatMap((row) => [row.thumbnail_path, row.original_path]);
	let present = 0;
	for (const file of paths) {
		if (await storage.has(file)) present += 1;
	}
	if (present === 0 || (!acceptMissing && present * 2 <= paths.length)) {
		throw new PurgeStopped("files_missing_first_run");
	}
}

/** Writes the id into the folder, then records it. */
async function adopt(root: string): Promise<string> {
	const found = await idInFolder(root);
	const id = found && UUID.test(found) ? found : randomUUID();
	if (id !== found) {
		const draft = path.join(root, `${STORE_ID_FILE}.${id}`);
		await writeFile(draft, `${id}\n`);
		await rename(draft, path.join(root, STORE_ID_FILE));
	}
	await db
		.insertInto("attachment_store")
		.values({ id })
		.onConflict((conflict) => conflict.column("only_one").doNothing())
		.execute();
	if ((await storedId()) !== id) throw new PurgeStopped("wrong_folder");
	return id;
}

/** `write: false` is a dry run: the same checks, and nothing is written. */
export async function checkFolder(
	storage: AttachmentStorage,
	{ write, acceptMissing }: { write: boolean; acceptMissing: boolean },
): Promise<Folder> {
	const any = await db
		.selectFrom("attachments")
		.select("id")
		.limit(1)
		.executeTakeFirst();
	if (!any) {
		logger.info(
			"trash purge: no attachment rows to compare the folder with; no folder id written",
		);
		return { state: "no_attachments", id: null };
	}
	await assertUsable(storage.root);
	const stored = await storedId();
	if (stored) {
		await assertSameFolder(storage, stored);
		return { state: "matched", id: stored };
	}
	await assertHoldsFiles(storage, acceptMissing);
	if (!write) return { state: "would_adopt", id: null };
	const id = await adopt(storage.root);
	logger.info(
		"trash purge: the folder holds the attachments; its id is written",
	);
	return { state: "adopted", id };
}

/** Checked again around every removal: a folder can be unmounted meanwhile. */
export async function assertSameFolder(
	storage: AttachmentStorage,
	id: string,
): Promise<void> {
	if ((await idInFolder(storage.root)) !== id) {
		throw new PurgeStopped("wrong_folder");
	}
}
