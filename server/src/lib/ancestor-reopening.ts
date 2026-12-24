// #476: opening work under completed ancestors asks first, then reopens them
// all together with the change.
import { sql } from "kysely";
import { z } from "zod";
import type { AuthUser } from "../auth.js";
import { applyBoardCardStatusChange } from "../core/board-card-status-change.js";
import { applyTrackerItemStatusChange } from "../core/tracker-item-status-change.js";
import { type DBTransaction, db } from "../db/kysely.js";
import {
	type AncestorSubject,
	type CompletedAncestor,
	readCompletedAncestors,
} from "./completed-ancestors.js";
import {
	recordEpicActivity,
	statusIdForEpicState,
	statusIdOfSlot,
} from "./epic-state.js";
import { retryWhileBusy, TASKS_BUSY } from "./retry-while-busy.js";
import { refusedByCompletedAncestor } from "./work-item-refusal.js";
import {
	lockWorkspaceMutation,
	shareWorkspaceLock,
} from "./workspace-mutation-lock.js";

const REOPEN_MESSAGE =
	"reopenAncestors must list one or two items as { id, version }";
const positiveInt = z
	.int({ error: REOPEN_MESSAGE })
	.positive({ error: REOPEN_MESSAGE })
	.max(2_147_483_647, { error: REOPEN_MESSAGE });

/** Body field `reopenAncestors`: the member's answer to the preview. */
export const reopenAncestorsField = z
	.array(
		z.strictObject(
			{ id: positiveInt, version: positiveInt },
			{ error: REOPEN_MESSAGE },
		),
		{ error: REOPEN_MESSAGE },
	)
	.min(1, { error: REOPEN_MESSAGE })
	.max(2, { error: REOPEN_MESSAGE })
	.optional();

export type ConfirmedAncestors = z.output<typeof reopenAncestorsField>;

export type ReopenedAncestor = CompletedAncestor & {
	placed: boolean;
	moved: boolean;
	addedSignableAssignee?: number;
};

/** The 409 body of a change that did not happen. */
type RefusalBody = {
	error: string;
	code: string;
	reason?: string;
	ancestors?: CompletedAncestor[];
};

export type AncestorOutcome<T> =
	| { ok: true; result: T; reopened: ReopenedAncestor[] }
	| { ok: false; body: RefusalBody };

type Input<T> = {
	workspaceId: number;
	actor: AuthUser;
	subject: AncestorSubject;
	confirmed: ConfirmedAncestors;
	/** `exclusive` for work that locks the workspace with `lockWorkspaceMutation`. */
	workspaceLock?: "shared" | "exclusive";
	/** Must only touch the database, because it may run more than once. */
	work: (trx: DBTransaction) => Promise<T>;
	/** Other results roll the reopening back. */
	succeeded: (result: T) => boolean;
};

type Actor = Pick<Input<unknown>, "workspaceId" | "actor">;

/** Rolls the transaction back and answers with `outcome`. */
class Abort<T> extends Error {
	constructor(readonly outcome: AncestorOutcome<T>) {
		super("ancestor reopening rolled back");
	}
}

function preview(ancestors: CompletedAncestor[]): RefusalBody {
	return {
		error: "This change also reopens completed work. Confirm it first.",
		code: "completed_ancestors",
		ancestors,
	};
}

async function reopenTask(
	trx: DBTransaction,
	{ workspaceId, actor }: Actor,
	task: CompletedAncestor,
	placed: boolean,
): Promise<ReopenedAncestor> {
	const change = { workspaceId, actor, version: task.version };
	const inProgress = await statusIdOfSlot(trx, workspaceId, "in_progress");
	if (!placed) {
		const result = await applyTrackerItemStatusChange(trx, {
			...change,
			trackerItemId: task.id,
			targetStatusId: inProgress,
		});
		if (result.kind !== "ok") throw new Error(`reopen task: ${result.kind}`);
		return { ...task, placed, moved: false };
	}
	let result = await applyBoardCardStatusChange(trx, {
		...change,
		cardId: task.id,
		targetStatusId: inProgress,
	});
	if (result.kind === "unmappable") {
		result = await applyBoardCardStatusChange(trx, {
			...change,
			cardId: task.id,
			targetStatusId: await statusIdOfSlot(trx, workspaceId, "backlog"),
		});
	}
	if (result.kind === "unmappable") {
		throw new Abort({
			ok: false,
			body: {
				error: `${task.key} cannot be reopened: the board has no In Progress or Backlog column.`,
				code: "status_column_unmappable",
			},
		});
	}
	if (result.kind === "wip") {
		throw new Abort({
			ok: false,
			body: {
				error: `${task.key} cannot be reopened: its column is at the WIP limit.`,
				code: "wip_limit_reached",
				reason: result.reason,
			},
		});
	}
	if (result.kind !== "ok") throw new Error(`reopen task: ${result.kind}`);
	return {
		...task,
		placed,
		moved: result.moved,
		addedSignableAssignee: result.addedSignableAssignee,
	};
}

async function reopenEpic(
	trx: DBTransaction,
	{ workspaceId, actor }: Actor,
	epic: CompletedAncestor,
	projectId: number,
): Promise<ReopenedAncestor> {
	await trx
		.updateTable("cards")
		.set({
			status_id: await statusIdForEpicState(trx, workspaceId, "in_progress"),
			version: sql`version + 1`,
			updated_at: sql`now()`,
		})
		.where("id", "=", epic.id)
		.execute();
	await recordEpicActivity(
		trx,
		actor,
		workspaceId,
		"tracker_epic_updated",
		{ ...epic, projectId },
		{ changed: ["state"], from: "done", to: "in_progress" },
	);
	return { ...epic, placed: false, moved: false };
}

function sameAncestors(
	current: CompletedAncestor[],
	confirmed: NonNullable<ConfirmedAncestors>,
): boolean {
	return (
		current.length === confirmed.length &&
		current.every(({ id, version }) =>
			confirmed.some((entry) => entry.id === id && entry.version === version),
		)
	);
}

/** `null` when no ancestor is completed any more. */
async function reopenAndRun<T>(
	trx: DBTransaction,
	input: Input<T>,
	confirmed: NonNullable<ConfirmedAncestors>,
): Promise<AncestorOutcome<T> | null> {
	const { workspaceId, subject, work } = input;
	const current = await readCompletedAncestors(trx, workspaceId, subject, {
		lock: true,
	});
	if (current.length === 0) return null;
	const ancestors = current.map(({ ancestor }) => ancestor);
	if (!sameAncestors(ancestors, confirmed)) {
		return { ok: false, body: preview(ancestors) };
	}
	const reopened: ReopenedAncestor[] = [];
	// The Epic first: a Done Epic refuses an open Task.
	for (const { ancestor, row } of [...current].reverse()) {
		reopened.push(
			ancestor.type === "epic"
				? await reopenEpic(trx, input, ancestor, row.project_id!)
				: await reopenTask(trx, input, ancestor, row.column_id !== null),
		);
	}
	const result = await work(trx);
	if (!input.succeeded(result)) {
		throw new Abort({ ok: true, result, reopened: [] });
	}
	return { ok: true, result, reopened };
}

/**
 * Runs a change that may open work under a Done Task or Epic. The database
 * refuses that, so the change is tried as it is first. Then the member's
 * confirmation reopens exactly the listed ancestors in the same transaction,
 * and without a current one the answer is the list to confirm.
 *
 * Every attempt locks the workspace before any card, as project deletion does,
 * so the two cannot deadlock (#508).
 */
export async function runWithAncestors<T>(
	input: Input<T>,
): Promise<AncestorOutcome<T>> {
	const { workspaceId, subject, confirmed, work } = input;

	/** The refusal, when a completed ancestor caused one. */
	async function attempt(
		run: (trx: DBTransaction) => Promise<AncestorOutcome<T> | null>,
	): Promise<{ outcome: AncestorOutcome<T> | null } | { refusal: unknown }> {
		try {
			const outcome = await retryWhileBusy(() =>
				db.transaction().execute(async (trx) => {
					if (input.workspaceLock === "exclusive") {
						await lockWorkspaceMutation(trx, workspaceId);
					} else {
						await shareWorkspaceLock(trx, workspaceId);
					}
					return run(trx);
				}),
			);
			return outcome && "kind" in outcome
				? { outcome: { ok: false, body: TASKS_BUSY } }
				: { outcome };
		} catch (error) {
			if (error instanceof Abort) return { outcome: error.outcome };
			if (refusedByCompletedAncestor(error)) return { refusal: error };
			throw error;
		}
	}
	const asItIs = () =>
		attempt(async (trx) => ({
			ok: true,
			result: await work(trx),
			reopened: [],
		}));
	const currentPreview = async (): Promise<AncestorOutcome<T> | null> => {
		const current = await readCompletedAncestors(db, workspaceId, subject);
		return current.length === 0
			? null
			: { ok: false, body: preview(current.map((c) => c.ancestor)) };
	};

	const first = await asItIs();
	if ("outcome" in first) return first.outcome!;
	if (confirmed) {
		const reopening = await attempt((trx) =>
			reopenAndRun(trx, input, confirmed),
		);
		if ("outcome" in reopening && reopening.outcome) return reopening.outcome;
	}
	const list = await currentPreview();
	if (list) return list;
	// Someone reopened them since: no question is left.
	const second = await asItIs();
	if ("outcome" in second) return second.outcome!;
	const late = await currentPreview();
	if (late) return late;
	throw second.refusal;
}
