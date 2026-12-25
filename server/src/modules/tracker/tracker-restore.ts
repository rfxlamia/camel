// #557: `POST /trash/:key/restore` brings a deleted item back. It asks first
// when something cannot come back as it was.
import { Router } from "express";
import { z } from "zod";
import type { AuthUser } from "../../auth.js";
import { type DBTransaction, db } from "../../db/kysely.js";
import {
	type ConfirmedAncestors,
	reopenAncestorsField,
	runWithAncestors,
} from "../../lib/ancestor-reopening.js";
import { publishReopenedAncestors } from "../../lib/ancestor-reopening-events.js";
import type { AncestorSubject } from "../../lib/completed-ancestors.js";
import { previewToken } from "../../lib/project-move-read.js";
import { requireWorkspaceMember } from "../../middleware/workspace.js";
import { parseWith, sendValidationError } from "../../validators/http.js";
import { announceChanged } from "./tracker-announce.js";
import { group, namesOf } from "./tracker-convert-read.js";
import type { Converted } from "./tracker-convert-write.js";
import {
	liveEpicId,
	planRestore,
	type RestorePlan,
	trashedTask,
} from "./tracker-restore-plan.js";
import {
	lockTrashed,
	projectIsLive,
	readCard,
} from "./tracker-restore-read.js";
import { writeRestore } from "./tracker-restore-write.js";
import { parseTrackerKey } from "./tracker-schemas.js";
import { selectTrash } from "./tracker-trash-read.js";

export const trackerRestoreRouter = Router({ mergeParams: true });

const CONFIRM_MESSAGE = "confirm must be the token of a preview";
const body = z.strictObject({
	confirm: z
		.string({ error: CONFIRM_MESSAGE })
		.max(64, { error: CONFIRM_MESSAGE })
		.optional(),
	reopenAncestors: reopenAncestorsField,
});

type Input = {
	workspaceId: number;
	actor: AuthUser;
	keyNumber: number;
	confirm?: string;
};

type Outcome =
	| { kind: "not_found" }
	| { kind: "invalid"; error: string }
	| { kind: "refused"; code: string; error: string }
	| { kind: "preview"; restore: object }
	| {
			kind: "ok";
			key: string;
			restored: { id: number; key: string }[];
			notes: string[];
			changed: Converted[];
	  };

/**
 * The completed work the restored card could open under. A Subtask whose Task
 * is gone joins that Task's Epic.
 */
async function subjectOf(
	{ workspaceId, keyNumber }: Input,
	trx: DBTransaction,
): Promise<AncestorSubject | null> {
	const card = await selectTrash(trx, workspaceId)
		.select(["c.id", "c.item_type", "c.parent_id"])
		.where("c.key_number", "=", keyNumber)
		.executeTakeFirst();
	if (!card) return null;
	if (card.item_type !== "subtask") return { cardId: card.id };
	const parent = await readCard(trx, workspaceId, card.parent_id);
	const stays =
		parent?.deleted_at === null ||
		(await trashedTask(trx, workspaceId, card.parent_id));
	if (stays || !parent) return { cardId: card.id };
	const projectId =
		parent.project_id !== null && (await projectIsLive(trx, parent.project_id))
			? parent.project_id
			: null;
	return {
		epicId: await liveEpicId(trx, workspaceId, parent.epic_id, projectId),
	};
}

/** What the member confirms. Nothing that a reopening can shift. */
const tokenOf = ({ restored, changes, losses }: RestorePlan) =>
	previewToken({
		restored: restored.map((entry) => [
			entry.card.id,
			entry.card.version,
			entry.type,
			entry.parentId,
			entry.projectId,
			entry.epicId,
			entry.phaseId,
			entry.statusId,
			entry.columnId,
		]),
		changes,
		losses,
	});

async function restore(
	trx: DBTransaction,
	input: Input,
	subject: AncestorSubject,
): Promise<Outcome> {
	const { workspaceId, actor, confirm } = input;
	const card = await lockTrashed(trx, workspaceId)
		.where("c.key_number", "=", input.keyNumber)
		.executeTakeFirst();
	if (!card) return { kind: "not_found" };
	// The reopening was asked for another place than the card goes to now.
	const current = await subjectOf(input, trx);
	if (JSON.stringify(current) !== JSON.stringify(subject)) {
		return {
			kind: "refused",
			code: "version_conflict",
			error: "Trash changed. Try again.",
		};
	}
	const names = await namesOf(trx, workspaceId);
	const plan = await planRestore(trx, workspaceId, names, [card]);
	if (plan.kind !== "plan") return plan;
	const asks = plan.changes.length + plan.losses.length > 0;
	const token = tokenOf(plan);
	if (confirm === undefined ? asks : confirm !== token) {
		return {
			kind: "preview",
			restore: {
				token,
				item: {
					key: names.key(card),
					title: card.title,
					type: card.item_type,
				},
				groups: [
					...group("Changes", plan.changes),
					...group("Not brought back", plan.losses),
					...group("Notes", plan.notes),
				],
			},
		};
	}
	const changed = await writeRestore(trx, {
		workspaceId,
		actor,
		names,
		plan,
	});
	return {
		kind: "ok",
		key: names.key(card),
		restored: plan.restored.map((entry) => ({
			id: entry.card.id,
			key: names.key(entry.card),
		})),
		notes: plan.notes,
		changed,
	};
}

async function run(input: Input, reopenAncestors: ConfirmedAncestors) {
	const subject = await db
		.transaction()
		.execute((trx) => subjectOf(input, trx));
	if (!subject) return null;
	return runWithAncestors({
		workspaceId: input.workspaceId,
		actor: input.actor,
		subject,
		confirmed: reopenAncestors,
		workspaceLock: "exclusive",
		work: (trx) => restore(trx, input, subject),
		// A preview or a refusal rolls the reopening back.
		succeeded: (result) => result.kind === "ok",
	});
}

trackerRestoreRouter.post(
	"/trash/:key/restore",
	requireWorkspaceMember,
	async (req, res) => {
		const key = parseTrackerKey(req.params.key);
		if (!key.ok) return sendValidationError(res, key.body);
		const parsed = parseWith(body, req.body ?? {});
		if (!parsed.ok) return sendValidationError(res, parsed.body);
		const { workspaceId } = req.workspace!;

		const outcome = await run(
			{
				confirm: parsed.data.confirm,
				workspaceId,
				actor: req.user!,
				keyNumber: key.data.keyNumber,
			},
			parsed.data.reopenAncestors,
		);
		if (!outcome) return res.status(404).json({ error: "Not found" });
		if (!outcome.ok) return res.status(409).json(outcome.body);
		const { result, reopened } = outcome;
		switch (result.kind) {
			case "not_found":
				return res.status(404).json({ error: "Not found" });
			case "invalid":
				return sendValidationError(res, { error: result.error });
			case "refused":
				return res.status(409).json({ error: result.error, code: result.code });
			case "preview":
				return res.status(409).json({
					error: "A restore needs a confirmation.",
					code: "restore",
					restore: result.restore,
				});
			case "ok":
				await publishReopenedAncestors(workspaceId, req.user!, reopened);
				await announceChanged(
					workspaceId,
					req.user!,
					result.changed,
					result.key,
				);
				return res.json({
					restored: result.restored,
					count: result.restored.length,
					notes: result.notes,
				});
		}
	},
);
