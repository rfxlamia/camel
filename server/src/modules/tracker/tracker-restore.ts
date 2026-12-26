// #557: `POST /trash/:key/restore` brings a deleted item back, alone or with its
// group. It asks first when something cannot come back as it was.
import { type Response, Router } from "express";
import { z } from "zod";
import type { AuthUser } from "../../auth.js";
import { type DBTransaction, db } from "../../db/kysely.js";
import {
	type ConfirmedAncestors,
	reopenManyAncestorsField,
	runWithAncestors,
} from "../../lib/ancestor-reopening.js";
import { publishReopenedAncestors } from "../../lib/ancestor-reopening-events.js";
import { previewToken } from "../../lib/project-move-read.js";
import { requireWorkspaceMember } from "../../middleware/workspace.js";
import { parseWith, sendValidationError } from "../../validators/http.js";
import { announceChanged } from "./tracker-announce.js";
import { group, namesOf } from "./tracker-convert-read.js";
import type { Converted } from "./tracker-convert-write.js";
import { restoreProjectFirst } from "./tracker-restore-belongs.js";
import { planRestore, type RestorePlan } from "./tracker-restore-plan.js";
import { lockTrashed } from "./tracker-restore-read.js";
import { writeRestore } from "./tracker-restore-write.js";
import { parseTrackerKey } from "./tracker-schemas.js";
import {
	groupIsPurged,
	groupOf,
	projectOfGroup,
	selectTrash,
	wasPurged,
} from "./tracker-trash-read.js";

export const trackerRestoreRouter = Router({ mergeParams: true });

const CONFIRM_MESSAGE = "confirm must be the token of a preview";
const body = z.strictObject({
	group: z.boolean({ error: "group must be true or false" }).optional(),
	confirm: z
		.string({ error: CONFIRM_MESSAGE })
		.max(64, { error: CONFIRM_MESSAGE })
		.optional(),
	reopenAncestors: reopenManyAncestorsField,
});

type Input = {
	workspaceId: number;
	actor: AuthUser;
	keyNumber: number;
	group?: boolean;
	confirm?: string;
};

type Outcome =
	| { kind: "not_found" }
	| { kind: "purged_group" }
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

/** The card with this key, or everything that was deleted with it. */
async function memberIds(
	{ workspaceId, keyNumber, group: together }: Input,
	trx: DBTransaction,
): Promise<number[]> {
	const card = await selectTrash(trx, workspaceId)
		.select(["c.id", groupOf.as("group")])
		.where("c.key_number", "=", keyNumber)
		.executeTakeFirst();
	if (!card) return [];
	if (!together) return [card.id];
	const rows = await selectTrash(trx, workspaceId)
		.select("c.id")
		.where(groupOf, "=", card.group)
		.orderBy("c.id")
		.execute();
	return rows.map((row) => row.id);
}

/** What the member confirms. Nothing that a reopening can shift. */
export const tokenOf = ({ restored, changes, losses }: RestorePlan) =>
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
	members: number[],
): Promise<Outcome> {
	const { workspaceId, actor, confirm } = input;
	const cards = await lockTrashed(trx, workspaceId)
		.where("c.id", "in", members)
		.execute();
	const card = cards.find((row) => row.key_number === input.keyNumber);
	if (!card) return { kind: "not_found" };
	// The purge can have taken a part of the group since it was listed (#559).
	if (input.group && (await groupIsPurged(trx, workspaceId, members))) {
		return { kind: "purged_group" };
	}
	// Someone restored a part of the group, or all of it, in between.
	const current = await memberIds(input, trx);
	if (current.join() !== members.join() || cards.length !== members.length) {
		return {
			kind: "refused",
			code: "version_conflict",
			error: "Trash changed. Try again.",
		};
	}
	const project = await projectOfGroup(trx, workspaceId, members);
	if (project) return restoreProjectFirst(project.name);
	const names = await namesOf(trx, workspaceId);
	const plan = await planRestore(trx, workspaceId, names, cards);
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
	const members = await db
		.transaction()
		.execute((trx) => memberIds(input, trx));
	if (members.length === 0) return null;
	return runWithAncestors({
		workspaceId: input.workspaceId,
		actor: input.actor,
		subject: { cardIds: members },
		confirmed: reopenAncestors,
		workspaceLock: "exclusive",
		work: (trx) => restore(trx, input, members),
		// A preview or a refusal rolls the reopening back.
		succeeded: (result) => result.kind === "ok",
	});
}

/** A purged card says so; anything else is unknown. */
async function notFound(res: Response, workspaceId: number, keyNumber: number) {
	const purged = await wasPurged(db, workspaceId, keyNumber);
	return res.status(404).json({
		error: purged
			? "This item was deleted permanently and cannot be restored."
			: "Not found",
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
				group: parsed.data.group,
				workspaceId,
				actor: req.user!,
				keyNumber: key.data.keyNumber,
			},
			parsed.data.reopenAncestors,
		);
		if (!outcome) return notFound(res, workspaceId, key.data.keyNumber);
		if (!outcome.ok) return res.status(409).json(outcome.body);
		const { result, reopened } = outcome;
		switch (result.kind) {
			case "not_found":
				return notFound(res, workspaceId, key.data.keyNumber);
			case "purged_group":
				return res.status(404).json({
					error:
						"Part of this group was deleted permanently, so the group cannot be restored.",
				});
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
