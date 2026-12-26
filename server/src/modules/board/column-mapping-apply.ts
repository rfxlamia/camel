// #472 (R0): moves a group of cards to their destination columns in the caller's
// transaction. Column deletion (R5) and a change of project (R10) share it.
import { sql } from "kysely";
import type { AuthUser } from "../../auth.js";
import type { DBTransaction } from "../../db/kysely.js";
import type { MappingCard } from "../../lib/column-mapping.js";
import type { CompletedAncestor } from "../../lib/completed-ancestors.js";
import {
	type ReopenedAncestor,
	ReopenRefused,
} from "../../lib/reopen-ancestor.js";
import { moveCard } from "./card-move.js";
import {
	readOpenedAncestors,
	reopenAll,
	sameAsConfirmed,
} from "./column-deletion-ancestors.js";

/** Thrown to roll the whole change back; the answer is 409 with this body. */
export class MappingRefused extends ReopenRefused {
	constructor(
		readonly body: ReopenRefused["body"] & {
			ancestors?: CompletedAncestor[];
			/** What a column deletion shows again with the list. */
			preview?: object;
		},
	) {
		super(body);
	}
}

export type MovedCard = {
	cardId: number;
	title: string;
	rebalanced: boolean;
	addedAssignee: number | null;
};

type Input = {
	workspaceId: number;
	actor: AuthUser;
	/** The moving cards, in the order each destination is to keep. */
	cards: readonly MappingCard[];
	/** The member's answer to the list of completed ancestors. */
	confirmed: readonly { id: number; version: number }[] | undefined;
	/**
	 * `exact`: the list must be the one that is completed now. `covered`: every
	 * completed one is on it, after others were reopened in this transaction.
	 */
	confirmation: "exact" | "covered";
};

const opens = (card: MappingCard) => !card.keepStatus && !card.to.isDone;

/** Reopens what the moves open, if the member confirmed it. */
async function reopenOpened(trx: DBTransaction, input: Input) {
	const { workspaceId, actor, cards, confirmed } = input;
	const openingIds = cards.filter(opens).map((card) => card.id);
	const found = await readOpenedAncestors(trx, workspaceId, openingIds);
	const ancestors = found.map(({ ancestor }) => ancestor);
	const covered =
		ancestors.length === 0 ||
		(confirmed !== undefined &&
			ancestors.every(({ id, version }) =>
				confirmed.some((entry) => entry.id === id && entry.version === version),
			));
	const asked =
		input.confirmation === "exact" && confirmed
			? !sameAsConfirmed(ancestors, confirmed)
			: !covered;
	if (asked) {
		throw new MappingRefused({
			error: "This change also reopens completed work. Confirm it first.",
			code: "completed_ancestors",
			ancestors,
		});
	}
	// Only data the app cannot write: a moving card that stays completed above
	// one that opens cannot also be reopened here.
	const stays = ancestors.find(({ id }) =>
		cards.some((card) => card.id === id),
	);
	if (stays) {
		throw new MappingRefused({
			error: `${stays.key} would stay completed over work that opens.`,
			code: "task_done",
		});
	}
	return reopenAll(trx, { workspaceId, actor }, found);
}

/** A Task cannot complete over a Subtask that the change does not complete. */
async function refuseOpenSubtasks(trx: DBTransaction, input: Input) {
	const completing = input.cards.filter(
		(card) => card.type === "task" && !card.canceled && card.to.isDone,
	);
	if (completing.length === 0) return;
	// A card that moves into Done is completed; one that keeps its status is as
	// stored.
	const completed = input.cards
		.filter((card) => card.to.isDone && !card.keepStatus)
		.map((card) => card.id);
	const open = await trx
		.selectFrom("cards as sub")
		.leftJoin("tracker_vocabularies as st", "st.id", "sub.status_id")
		.select("sub.parent_id")
		.where(
			"sub.parent_id",
			"in",
			completing.map((card) => card.id),
		)
		.where("sub.deleted_at", "is", null)
		.where(
			sql<boolean>`COALESCE(st.category NOT IN ('completed', 'canceled'), true)`,
		)
		.$if(completed.length > 0, (qb) => qb.where("sub.id", "not in", completed))
		.executeTakeFirst();
	const task = completing.find((card) => card.id === open?.parent_id);
	if (!task) return;
	throw new MappingRefused({
		error: `${task.key ?? task.title} has open Subtasks. Complete or cancel them first.`,
		code: "open_subtasks",
	});
}

/**
 * Moves each card to the end of its destination. Subtasks go first into Done
 * and Tasks first elsewhere, so that the database never sees an open Subtask
 * under a completed Task on the way.
 */
async function moveAll(trx: DBTransaction, input: Input): Promise<MovedCard[]> {
	const { cards } = input;
	const rank = (card: MappingCard) => {
		if (card.type === "task") return 1;
		return card.to.isDone ? 0 : 2;
	};
	const ordered = [...cards].sort((a, b) => rank(a) - rank(b));
	const before = new Map<number, number>();
	for (const columnId of new Set(cards.map((card) => card.to.id))) {
		const { n } = await trx
			.selectFrom("cards")
			.select(sql<number>`count(*)::int`.as("n"))
			.where("workspace_id", "=", input.workspaceId)
			.where("column_id", "=", columnId)
			.where("deleted_at", "is", null)
			.executeTakeFirstOrThrow();
		before.set(columnId, n);
	}

	const lanes: NonNullable<Parameters<typeof moveCard>[1]["lanes"]> = new Map();
	const moved: MovedCard[] = [];
	const done = new Set<number>();
	for (const card of ordered) {
		const earlier = cards
			.slice(0, cards.indexOf(card))
			.filter((other) => other.to.id === card.to.id && done.has(other.id));
		const result = await moveCard(trx, {
			workspaceId: input.workspaceId,
			actor: input.actor,
			cardId: card.id,
			toColumnId: card.to.id,
			// Behind the cards already there and the moved ones above it.
			index: (before.get(card.to.id) ?? 0) + earlier.length,
			version: undefined,
			withSubtasks: true,
			keepStatus: card.keepStatus,
			lanes,
		});
		if (result.kind === "wip") {
			throw new MappingRefused({
				error: `"${card.to.title}" holds at most ${card.to.wipLimit} tasks. Nothing was changed.`,
				code: "wip_limit_reached",
			});
		}
		if (result.kind !== "ok") throw new Error(`move card: ${result.kind}`);
		done.add(card.id);
		moved.push({
			cardId: card.id,
			title: result.cardTitle,
			rebalanced: result.rebalanced,
			addedAssignee: result.addedSignableAssignee,
		});
	}
	return moved;
}

export type MappedMoves = {
	moved: MovedCard[];
	reopened: ReopenedAncestor[];
};
export const NO_MOVES: MappedMoves = { moved: [], reopened: [] };

/** Reopening, the completion rule, then the moves; all or nothing. */
export async function applyColumnMapping(
	trx: DBTransaction,
	input: Input,
): Promise<MappedMoves> {
	const reopened = await reopenOpened(trx, input);
	await refuseOpenSubtasks(trx, input);
	const moved = await moveAll(trx, input);
	return { moved, reopened };
}
