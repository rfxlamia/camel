// #557: `GET /trash` lists what was deleted in the last 30 days.
import { Router } from "express";
import { sql } from "kysely";
import { z } from "zod";
import { derivePrefix, formatCardKey } from "../../core/tracker-key.js";
import { db } from "../../db/kysely.js";
import { requireWorkspaceMember } from "../../middleware/workspace.js";
import { parseWith, sendValidationError } from "../../validators/http.js";
import { trackerProjectRestoreRouter } from "./tracker-project-restore.js";
import {
	DELETIONS,
	groupOf,
	selectTrash,
	selectTrashedProjects,
	TRASH_DAYS,
	wentWithProject,
} from "./tracker-trash-read.js";

export const trackerTrashRouter = Router({ mergeParams: true });
trackerTrashRouter.use(trackerProjectRestoreRouter);

type Deletion = {
	cardId: number | null;
	at: string;
	name: string | null;
	/** A Board entry written before #557, which names no card. */
	old: boolean;
};

async function readDeletions(
	workspaceId: number,
	page: { id: number; at: string }[],
): Promise<Deletion[]> {
	if (!page.length) return [];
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
			.where(
				sql<boolean>`(COALESCE(e.card_id, (e.payload->>'cardId')::int) = ANY(${page.map((r) => r.id)}::int[]) OR e.created_at::text = ANY(${page.map((r) => r.at)}::text[]))`,
			)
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

const deleted = (type: "epic" | "task" | "subtask") =>
	sql<number>`(SELECT count(*)::int FROM cards AS c
		WHERE c.workspace_id = p.workspace_id AND c.delete_group = p.delete_group
			AND c.deleted_at IS NOT NULL AND c.item_type = ${type})`;

/** Deleted projects, each with the work that was deleted with it (#564). */
const PAGE = 50;
function matchingProjects(workspaceId: number, q: string) {
	return selectTrashedProjects(db, workspaceId).$if(!!q, (b) =>
		b.where(sql<boolean>`strpos(lower(p.name), lower(${q}::text)) > 0`),
	);
}
async function readProjects(workspaceId: number, offset: number, q: string) {
	const rows = await matchingProjects(workspaceId, q)
		.select([
			"p.id",
			"p.name",
			"p.icon",
			"p.archived_at",
			"p.deleted_at",
			deleted("epic").as("epics"),
			deleted("task").as("tasks"),
			deleted("subtask").as("subtasks"),
			sql<string | null>`(
				SELECT COALESCE(NULLIF(u.display_name, ''), u.username)
				FROM card_events AS e LEFT JOIN users AS u ON u.id = e.actor_id
				WHERE e.workspace_id = p.workspace_id
					AND e.event_type = 'tracker_project_deleted'
					AND (e.payload->>'projectId')::int = p.id
				ORDER BY e.id DESC LIMIT 1)`.as("deletedBy"),
		])
		.orderBy("p.deleted_at", "desc")
		.orderBy("p.id", "desc")
		.offset(offset)
		.limit(PAGE + 1)
		.execute();
	return rows.map((row) => ({
		id: row.id,
		name: row.name,
		icon: row.icon,
		archived: row.archived_at !== null,
		counts: { epics: row.epics, tasks: row.tasks, subtasks: row.subtasks },
		deletedAt: row.deleted_at!.toISOString(),
		deletedBy: row.deletedBy,
	}));
}

trackerTrashRouter.get("/trash", requireWorkspaceMember, async (req, res) => {
	const { workspaceId } = req.workspace!;
	const parsed = parseWith(
		z
			.string()
			.regex(/^\d+$/)
			.transform(Number)
			.pipe(z.number().int().nonnegative()),
		req.query.offset ?? "0",
	);
	if (!parsed.ok) return sendValidationError(res, parsed.body);
	const offset = parsed.data;
	const search = parseWith(z.string().trim().max(256), req.query.q ?? "");
	if (!search.ok) return sendValidationError(res, search.body);
	const q = search.data;
	const projects = await readProjects(workspaceId, offset, q);
	if (projects.length > PAGE)
		return res.json({
			projects: projects.slice(0, PAGE),
			entries: [],
			hasMore: true,
		});
	let skip = 0;
	if (offset && !projects.length) {
		const count = await matchingProjects(workspaceId, q)
			.select((eb) => eb.fn.countAll<number>().as("n"))
			.executeTakeFirstOrThrow();
		skip = Math.max(0, offset - Number(count.n));
	}
	const room = PAGE - projects.length;
	const workspace = await db
		.selectFrom("workspaces")
		.select("name")
		.where("id", "=", workspaceId)
		.executeTakeFirstOrThrow();
	const eligible = selectTrash(db, workspaceId)
		.select([
			"c.id",
			"c.key_number",
			"c.title",
			"c.item_type",
			"c.column_id",
			"c.deleted_at",
			sql<string>`c.deleted_at::text`.as("at"),
			groupOf.as("group"),
			sql<number>`(count(*) over(partition by ${groupOf}))::int`.as(
				"groupSize",
			),
		])
		.where((eb) => eb.not(wentWithProject))
		.as("eligible");
	const rows = await db
		.selectFrom(eligible)
		.selectAll()
		.$if(!!q, (b) =>
			b.where(
				sql<boolean>`(strpos(lower(title),lower(${q}::text))>0 OR strpos(lower(${derivePrefix(workspace.name)}::text || '-' || key_number),lower(${q}::text))>0)`,
			),
		)
		.orderBy("deleted_at", "desc")
		.orderBy("id", "desc")
		.offset(skip)
		.limit(room + 1)
		.execute();
	const hasMore = rows.length > room;
	if (hasMore) rows.pop();
	const deletions = await readDeletions(workspaceId, rows);
	const deletedBy = deletersOf(deletions);
	// A deletion before #557 names no card, and removed a Board card's files.
	const named = new Set(deletions.map((entry) => entry.cardId));
	res.json({
		projects,
		hasMore,
		entries: rows.map((row) => ({
			kind: "item",
			id: row.id,
			key: formatCardKey(workspace.name, row.key_number) ?? "",
			title: row.title,
			type: row.item_type,
			deletedAt: row.deleted_at!.toISOString(),
			deletedBy: deletedBy(row.id, row.at),
			group: row.group,
			groupSize: row.groupSize,
			filesMayBeGone: row.column_id !== null && !named.has(row.id),
		})),
	});
});
