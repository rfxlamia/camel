import type { Transaction } from "kysely";
import type { AuthUser } from "../../auth.js";
import { applyAction, type FocusAction } from "../../core/focus-session.js";
import { db } from "../../db/kysely.js";
import type { DB } from "../../db/types.js";
import { recordActivity } from "../../lib/helpers.js";
import { shareWorkspaceLock } from "../../lib/workspace-mutation-lock.js";
import type { publishEvent } from "../../realtime.js";
import type { buildReadySessionInput } from "./focus-session-inputs.js";
import {
	createFocusSessionRepo,
	type FocusSessionRepo,
	type FocusSessionRow,
	type FocusSessionUpdatePatch,
} from "./focus-session-repo.js";
import type { RecordFocusActivity } from "./focus-session-serialize.js";

/**
 * Runs a session change and its activity row in one transaction. Inside `run`,
 * use only what it is given, and publish after it resolves.
 */
export type FocusTransaction = <T>(
	workspaceId: number,
	run: (tx: {
		repo: FocusSessionRepo;
		recordFocusActivity: RecordFocusActivity;
	}) => Promise<T>,
) => Promise<T>;

export type FocusHandlerDeps = {
	repo: FocusSessionRepo;
	transact: FocusTransaction;
	now: () => Date;
	publish: typeof publishEvent;
};

export function buildLifecyclePatch(
	action: FocusAction,
	result: ReturnType<typeof applyAction>,
	now: Date,
): FocusSessionUpdatePatch {
	const patch: FocusSessionUpdatePatch = {
		state: result.state,
		accumulated_seconds: result.accumulatedSeconds,
		running_since: result.runningSince,
	};
	if (action === "finish") {
		patch.finished_at = now;
	}
	return patch;
}

export async function insertFocusSession(
	{ repo, transact }: Pick<FocusHandlerDeps, "repo" | "transact">,
	actor: AuthUser,
	workspaceId: number,
	input: ReturnType<typeof buildReadySessionInput>,
): Promise<
	| { status: "inserted"; session: FocusSessionRow }
	| { status: "conflict"; active: FocusSessionRow | null }
> {
	try {
		const session = await transact(workspaceId, async (tx) => {
			const inserted = await tx.repo.insert(input);
			await tx.recordFocusActivity({
				actor,
				workspaceId,
				sessionId: inserted.id,
				action: "focus",
			});
			return inserted;
		});
		return { status: "inserted", session };
	} catch (err) {
		// The transaction is aborted by now, so look the rival session up outside it.
		if ((err as { code?: string }).code === "23505") {
			const active = await repo.findActive(actor.id, workspaceId);
			return { status: "conflict", active };
		}
		throw err;
	}
}

export async function autoFinishMissingTask(
	transact: FocusTransaction,
	session: FocusSessionRow,
	actor: AuthUser,
	workspaceId: number,
	now: Date,
	publish: typeof publishEvent,
): Promise<{
	autoFinished: { reason: "task_missing"; taskKey: string | null };
} | null> {
	const finished = applyAction(
		{
			state: session.state,
			accumulatedSeconds: session.accumulated_seconds,
			runningSince: session.running_since,
		},
		"finish",
		now,
	);

	const updated = await transact(workspaceId, async (tx) => {
		const changed = await tx.repo.update(
			session.id,
			{
				state: "finished",
				accumulated_seconds: finished.accumulatedSeconds,
				running_since: null,
				finished_at: now,
			},
			session.version,
		);
		if (!changed) return null;
		await tx.recordFocusActivity({
			actor,
			workspaceId,
			sessionId: session.id,
			action: "auto_finish",
		});
		return changed;
	});

	if (!updated) {
		return null;
	}

	await publish(workspaceId, {
		type: "focus_session.updated",
		userId: actor.id,
		workspaceId,
		payload: { session: null },
	});

	return {
		autoFinished: {
			reason: "task_missing",
			taskKey: session.task_key,
		},
	};
}

function focusActivityRecorder(trx: Transaction<DB>): RecordFocusActivity {
	return ({ actor, workspaceId, sessionId, action }) =>
		recordActivity(trx, actor, workspaceId, "focus_session", {
			cardId: null,
			payload: {
				kind: "focus_session",
				action,
				sessionId,
				workspaceId,
				userId: actor.id,
			},
		});
}

export const focusTransaction: FocusTransaction = (workspaceId, run) =>
	db.transaction().execute(async (trx) => {
		// Member removal locks the workspace before the session row.
		await shareWorkspaceLock(trx, workspaceId);
		return run({
			repo: createFocusSessionRepo(trx),
			recordFocusActivity: focusActivityRecorder(trx),
		});
	});
