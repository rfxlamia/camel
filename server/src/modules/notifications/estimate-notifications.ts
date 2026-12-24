// #410: tells people that they were asked for estimates.
import { formatCardKey } from "../../core/tracker-key.js";
import { db } from "../../db/kysely.js";
import type { DomainEvent } from "../../events.js";

export const ESTIMATE_REQUEST = "estimate_request";

type Row = Record<string, unknown>;
type Deps = {
	insert: (params: {
		userId: number;
		workspaceId: number;
		type: string;
		title: string;
		body: string;
		cardId?: number;
		sprintId?: number;
		projectId?: number;
		actorId: number;
	}) => Promise<Row | null>;
	push: (userId: number, workspaceId: number, row: Row) => void;
};

const day = new Intl.DateTimeFormat("en-GB", {
	dateStyle: "medium",
	timeZone: "UTC",
});

/** One for each request, unless people asked themselves. */
export async function notifyEstimatesAsked(
	{ workspaceId, actorId, payload }: DomainEvent,
	{ insert, push }: Deps,
): Promise<void> {
	const { userId, actorDisplayName, tasks, about, dueDate } = payload as {
		userId: number;
		actorDisplayName: string;
		tasks: number;
		about:
			| { cardId: number; title: string }
			| { sprintId: number; projectId: number; title: string };
		dueDate: string | null;
	};
	if (userId === actorId) return;
	const { title, ...opens } = about;
	const row = await insert({
		userId,
		workspaceId,
		type: ESTIMATE_REQUEST,
		title:
			"cardId" in about
				? `${actorDisplayName} asked for your estimate`
				: `${actorDisplayName} asked you to estimate ${tasks} ${tasks === 1 ? "task" : "tasks"}`,
		body: dueDate ? `${title}, by ${day.format(new Date(dueDate))}` : title,
		...opens,
		actorId,
	});
	if (row) push(userId, workspaceId, (await withTaskKeys([row]))[0]);
}

/**
 * Adds `task_key` to the ones that open a Task or Subtask, which may be on no
 * Board. Read each time, because a renamed workspace changes its keys.
 */
export async function withTaskKeys<T extends Row>(
	rows: T[],
): Promise<(T & { task_key: string | null })[]> {
	const opens = (row: T) =>
		row.type === ESTIMATE_REQUEST ? (row.card_id as number | null) : null;
	const ids = rows.flatMap((row) => opens(row) ?? []);
	const cards =
		ids.length === 0
			? []
			: await db
					.selectFrom("cards as c")
					.innerJoin("workspaces as w", "w.id", "c.workspace_id")
					.select(["c.id", "c.key_number", "w.name"])
					.where("c.id", "in", ids)
					.where("c.deleted_at", "is", null)
					.execute();
	const keys = new Map(
		cards.map((card) => [card.id, formatCardKey(card.name, card.key_number)]),
	);
	return rows.map((row) => ({
		...row,
		task_key: keys.get(opens(row) ?? 0) ?? null,
	}));
}
