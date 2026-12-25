// #557: `GET /trash` lists what was deleted in the last 30 days.
import { Router } from "express";
import { sql } from "kysely";
import { formatCardKey } from "../../core/tracker-key.js";
import { db } from "../../db/kysely.js";
import { requireWorkspaceMember } from "../../middleware/workspace.js";
import { groupOf, selectTrash, TRASH_DAYS } from "./tracker-trash-read.js";

export const trackerTrashRouter = Router({ mergeParams: true });

const DELETIONS = ["delete", "tracker_item_deleted", "tracker_epic_deleted"];

type Deletion = {
	cardId: number | null;
	at: string;
	name: string | null;
	/** A Board entry written before #557, which names no card. */
	old: boolean;
};

async function readDeletions(workspaceId: number): Promise<Deletion[]> {
	return (
		db
			.selectFrom("card_events as e")
			.leftJoin("users as u", "u.id", "e.actor_id")
			.select([
				sql<number | null>`COALESCE(e.card_id, (e.payload->>'cardId')::int)`.as(
					"cardId",
				),
				// As text: a JavaScript Date drops the microseconds.
				sql<string>`e.created_at::text`.as("at"),
				sql<string | null>`COALESCE(NULLIF(u.display_name, ''), u.username)`.as(
					"name",
				),
				sql<boolean>`e.event_type = 'delete' AND e.card_id IS NULL
				AND e.payload->>'cardId' IS NULL
				AND e.from_column_id IS NOT NULL`.as("old"),
			])
			.where("e.workspace_id", "=", workspaceId)
			.where("e.event_type", "in", DELETIONS)
			// A day wider than the list, so a card at the edge keeps its entry.
			.where(
				sql<boolean>`e.created_at > now() - make_interval(days => ${TRASH_DAYS + 1})`,
			)
			.orderBy("e.created_at", "desc")
			.orderBy("e.id", "desc")
			.execute()
	);
}

/** Who deleted each card, from the newest entry that says so. */
function deletersOf(entries: Deletion[]) {
	const byCard = new Map<number, string | null>();
	const oldAt = new Map<string, Set<string | null>>();
	for (const { cardId, at, name, old } of entries) {
		if (cardId !== null && !byCard.has(cardId)) byCard.set(cardId, name);
		if (old) oldAt.set(at, (oldAt.get(at) ?? new Set()).add(name));
	}
	return (cardId: number, at: string) => {
		if (byCard.has(cardId)) return byCard.get(cardId)!;
		const names = oldAt.get(at);
		return names?.size === 1 ? [...names][0]! : null;
	};
}

trackerTrashRouter.get("/trash", requireWorkspaceMember, async (req, res) => {
	const { workspaceId } = req.workspace!;
	const [rows, deletions, workspace] = await Promise.all([
		selectTrash(db, workspaceId)
			.select([
				"c.id",
				"c.key_number",
				"c.title",
				"c.item_type",
				"c.column_id",
				"c.deleted_at",
				sql<string>`c.deleted_at::text`.as("at"),
				groupOf.as("group"),
			])
			.orderBy("c.deleted_at", "desc")
			.orderBy("c.id", "desc")
			.execute(),
		readDeletions(workspaceId),
		db
			.selectFrom("workspaces")
			.select("name")
			.where("id", "=", workspaceId)
			.executeTakeFirstOrThrow(),
	]);
	const deletedBy = deletersOf(deletions);
	// A deletion before #557 names no card, and removed a Board card's files.
	const named = new Set(deletions.map((entry) => entry.cardId));
	res.json({
		entries: rows.map((row) => ({
			// Deleted projects are a second kind, later (#564).
			kind: "item",
			id: row.id,
			key: formatCardKey(workspace.name, row.key_number) ?? "",
			title: row.title,
			type: row.item_type,
			deletedAt: row.deleted_at!.toISOString(),
			deletedBy: deletedBy(row.id, row.at),
			group: row.group,
			filesMayBeGone: row.column_id !== null && !named.has(row.id),
		})),
	});
});
