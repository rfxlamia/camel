// Fixtures of the purge suites (#559). The suite mocks `db/pool.js` with a
// scratch schema first: the purge takes every workspace of its database.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import * as path from "node:path";
import {
	LocalAttachmentStorage,
	setAttachmentStorageForTests,
} from "../../lib/attachment-storage.js";
import { q } from "./subtask-harness.test-support.js";

export const png = Buffer.from("image");

/** A new, empty attachment folder for the storage in use. */
export async function useFolder() {
	const root = await mkdtemp(path.join(tmpdir(), "camel-purge-"));
	const storage = new LocalAttachmentStorage(root);
	setAttachmentStorageForTests(storage);
	return {
		root,
		storage,
		remove: () => rm(root, { recursive: true, force: true }),
	};
}

export async function attach(storage: LocalAttachmentStorage, card: number) {
	const pair = await storage.writePair(png, png);
	await addRow(card, pair.thumbnailPath, pair.originalPath);
	return pair;
}

export async function addRow(
	card: number,
	thumbnail: string,
	original: string,
) {
	await q(
		`INSERT INTO attachments (card_id, mime_type, thumbnail_path,
			original_path, thumbnail_size_bytes, original_size_bytes)
		VALUES ($1, 'image/png', $2, $3, 5, 5)`,
		[card, thumbnail, original],
	);
}

/** Deletes a card as of `ago`, without a route's rules. */
export async function trash(card: number, ago = "31 days") {
	await q("UPDATE cards SET deleted_at = now() - $2::interval WHERE id = $1", [
		card,
		ago,
	]);
}

export const stored = async (card: number) =>
	(
		await q("SELECT title, description, purged_at FROM cards WHERE id = $1", [
			card,
		])
	)[0];

export const rowsOf = async (table: string, card: number) =>
	(await q(`SELECT * FROM ${table} WHERE card_id = $1`, [card])).length;
