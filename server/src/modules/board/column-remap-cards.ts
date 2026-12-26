import { sql } from "kysely";
import type { AuthUser } from "../../auth.js";
import { columnStartsWork } from "../../core/column-status-map.js";
import { buildRemapPlan } from "../../core/remap-card-statuses.js";
import type { DBExecutor, DBTransaction } from "../../db/kysely.js";
import { getHumanColumns, recordActivity } from "../../lib/helpers.js";

export type RemapCardEvent = {
	type: "card.updated";
	cardId: number;
	payload: Record<string, unknown>;
};

export async function loadRemapPlan(
	trx: DBExecutor,
	workspaceId: number,
	owner: number | null,
	beforeColumns: Awaited<ReturnType<typeof getHumanColumns>>,
) {
	const afterColumns = await getHumanColumns(trx, workspaceId, owner);
	const cards = await trx
		.selectFrom("cards")
		.select(["id", "column_id", "status_id", "deleted_at", "item_type"])
		.where("workspace_id", "=", workspaceId)
		.where("item_type", "<>", "epic")
		.where("deleted_at", "is", null)
		.forUpdate()
		.execute();
	const statuses = await trx
		.selectFrom("tracker_vocabularies")
		.select(["id", "kind", "slot"])
		.where("workspace_id", "=", workspaceId)
		.where("kind", "=", "status")
		.execute();
	const columnCards = cards.flatMap((card) =>
		card.column_id == null ? [] : [{ ...card, column_id: card.column_id }],
	);
	const plan = buildRemapPlan({
		beforeColumns,
		afterColumns,
		cards: columnCards,
		statuses,
	});
	return { plan: inFamilyOrder(plan, cards, afterColumns), afterColumns };
}

/**
 * Tasks that open first and Tasks that complete last, so the database judges
 * a Task and its Subtasks by the result of the whole change (#476).
 */
function inFamilyOrder(
	plan: ReturnType<typeof buildRemapPlan>,
	cards: readonly { id: number; item_type: string }[],
	afterColumns: readonly { id: number; is_done: boolean }[],
) {
	const subtasks = new Set(
		cards.filter((c) => c.item_type === "subtask").map((c) => c.id),
	);
	const done = new Set(afterColumns.filter((c) => c.is_done).map((c) => c.id));
	const rank = (remap: (typeof plan)[number]) => {
		if (subtasks.has(remap.cardId)) return 1;
		return done.has(remap.columnId) ? 2 : 0;
	};
	return [...plan].sort((a, b) => rank(a) - rank(b));
}

export type RemapData = Awaited<ReturnType<typeof loadRemapPlan>>;
type Remap = RemapData["plan"][number];

type UpdatedCard = Awaited<ReturnType<typeof updateRemappedCard>>;

export async function applyCardRemaps(
	trx: DBTransaction,
	input: { workspaceId: number; actor: AuthUser },
	remapData: RemapData,
) {
	const cardEvents: RemapCardEvent[] = [];
	for (const remap of remapData.plan) {
		const target = remapData.afterColumns.find(
			(column) => column.id === remap.columnId,
		);
		const updatedCard = await updateRemappedCard(
			trx,
			input.workspaceId,
			remap,
			target?.is_done ?? false,
			target ? columnStartsWork(target) : false,
		);
		await recordCardRemapActivity(
			trx,
			input.actor,
			input.workspaceId,
			updatedCard,
		);
		cardEvents.push(toCardEvent(updatedCard));
	}
	return cardEvents;
}

async function updateRemappedCard(
	trx: DBExecutor,
	workspaceId: number,
	remap: Remap,
	targetIsDone: boolean,
	startsWork: boolean,
) {
	return trx
		.updateTable("cards")
		.set({
			status_id: remap.statusId,
			version: sql`version + 1`,
			started_at: sql`CASE WHEN started_at IS NULL AND ${startsWork} THEN now() ELSE started_at END`,
			done_at: sql`CASE WHEN ${targetIsDone} THEN COALESCE(done_at, now()) ELSE NULL END`,
		})
		.where("id", "=", remap.cardId)
		.where("workspace_id", "=", workspaceId)
		.where("deleted_at", "is", null)
		.returning([
			"id",
			"column_id",
			"version",
			"status_id",
			"started_at",
			"done_at",
		])
		.executeTakeFirstOrThrow();
}

async function recordCardRemapActivity(
	trx: DBTransaction,
	actor: AuthUser,
	workspaceId: number,
	card: UpdatedCard,
) {
	await recordActivity(trx, actor, workspaceId, "update", {
		cardId: card.id,
		fromColumnId: card.column_id,
		toColumnId: card.column_id,
		payload: { changed: ["status"], statusId: card.status_id },
	});
}

function toCardEvent(card: UpdatedCard): RemapCardEvent {
	return {
		type: "card.updated",
		cardId: card.id,
		payload: {
			columnId: card.column_id,
			statusId: card.status_id,
			version: card.version,
			startedAt: card.started_at?.toISOString() ?? null,
			doneAt: card.done_at?.toISOString() ?? null,
		},
	};
}
