// #557: `/tracker/items/:key/delete` moves an item to Trash and asks what
// happens to the work under it. `/work-items/:key/delete` reaches it too.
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
import { setSprintLogActor } from "../../lib/sprint-log-actor.js";
import { requireWorkspaceMember } from "../../middleware/workspace.js";
import { publishEvent } from "../../realtime.js";
import { parseWith, sendValidationError } from "../../validators/http.js";
import { intField, requiredVersion } from "../../validators/schemas.js";
import {
	announceCardDeleted,
	publishCardWorkspaceEvent,
} from "../board/index.js";
import { announceChanged } from "./tracker-announce.js";
import { lockByKey, namesOf, onAgentBoard } from "./tracker-convert-read.js";
import { type Converted, writeConversion } from "./tracker-convert-write.js";
import {
	changesFor,
	type DeleteRequest,
	describe,
	destinationFor,
	destinationsOf,
	hasUnder,
	lockUnder,
} from "./tracker-delete-plan.js";
import { type Removed, removeCards } from "./tracker-delete-write.js";
import { parseTrackerKey } from "./tracker-schemas.js";

export const trackerDeleteRouter = Router({ mergeParams: true });

const MOVE_MESSAGE = "moveToId must be the id of a Task or an Epic";
const CONFIRM_MESSAGE = "confirm must be the token of a preview";
const body = z
	.strictObject({
		version: requiredVersion,
		children: z
			.enum(["keep", "move", "delete"], {
				error: "children must be keep, move or delete",
			})
			.optional(),
		moveToId: intField(MOVE_MESSAGE)
			.positive({ error: MOVE_MESSAGE })
			.max(2_147_483_647, { error: MOVE_MESSAGE })
			.optional(),
		confirm: z
			.string({ error: CONFIRM_MESSAGE })
			.max(64, { error: CONFIRM_MESSAGE })
			.optional(),
		reopenAncestors: reopenAncestorsField,
	})
	.refine((v) => (v.children === "move") === (v.moveToId !== undefined), {
		error: "moveToId goes with children: move",
		path: ["moveToId"],
	});

type Input = DeleteRequest & {
	workspaceId: number;
	actor: AuthUser;
	keyNumber: number;
	version: number;
	confirm?: string;
};

type Outcome =
	| { kind: "not_found" | "conflict" }
	| { kind: "invalid"; error: string }
	| { kind: "answer"; body: object }
	| {
			kind: "ok";
			id: number;
			key: string;
			changed: Converted[];
			removed: Removed[];
	  };

async function remove(trx: DBTransaction, input: Input): Promise<Outcome> {
	const { workspaceId, actor, confirm, children } = input;
	const card = await lockByKey(trx, workspaceId, input.keyNumber);
	if (!card) return { kind: "not_found" };
	if (card.version !== input.version) return { kind: "conflict" };
	const names = await namesOf(trx, workspaceId);
	const under = await lockUnder(trx, workspaceId, card);
	const item = {
		key: names.key(card),
		title: card.title,
		type: card.item_type,
	};

	let destination = null;
	if (input.moveToId !== undefined) {
		destination = await destinationFor(trx, workspaceId, card, input.moveToId);
		if (!destination) {
			return {
				kind: "invalid",
				error: "Choose a destination from this item's project.",
			};
		}
	}
	const answer = (code: string, error: string, extra: object): Outcome => ({
		kind: "answer",
		body: { error, code, ...extra },
	});
	if (!children && hasUnder(under)) {
		return answer(
			"deletion_choices",
			"Say what happens to the work under it.",
			{
				item,
				counts: {
					tasks: under.tasks.length,
					subtasks: under.subtasks.length,
				},
				destinations: await destinationsOf(trx, names, workspaceId, card),
			},
		);
	}
	const goes =
		children === "delete" ? [...under.subtasks, ...under.tasks, card] : [card];
	for (const found of children === "delete" ? goes : []) {
		if (await onAgentBoard(trx, found)) {
			return answer(
				"agent_board",
				"Work on an agent board cannot be deleted from here.",
				{},
			);
		}
	}
	// A preview is owed for every choice, and for a token that no longer fits.
	if (children || confirm) {
		const { groups, notes } = await describe({
			trx,
			names,
			workspaceId,
			card,
			under,
			request: input,
			destination,
		});
		const token = previewToken({
			item,
			version: card.version,
			children,
			moveToId: input.moveToId,
			under: [...under.tasks, ...under.subtasks].map(({ id, version }) => [
				id,
				version,
			]),
		});
		if (confirm !== token) {
			return answer("deletion", "A deletion needs a confirmation.", {
				deletion: { token, item, groups: [...groups, ...notes] },
			});
		}
	}

	await setSprintLogActor(trx, actor);
	const changes = await changesFor(trx, card, under, input, destination);
	const changed = changes.length
		? await writeConversion(trx, {
				workspaceId,
				actor,
				changes,
				unlink: [],
			})
		: [];
	const removed = await removeCards(trx, {
		workspaceId,
		actor,
		names,
		cards: goes,
	});
	return { kind: "ok", id: card.id, key: item.key, changed, removed };
}

/** The completed work a choice could open a card under. */
async function subjectOf(input: Input): Promise<AncestorSubject> {
	const card = await db
		.selectFrom("cards")
		.select(["item_type", "epic_id"])
		.where("workspace_id", "=", input.workspaceId)
		.where("key_number", "=", input.keyNumber)
		.where("deleted_at", "is", null)
		.executeTakeFirst();
	if (input.children === "move" && input.moveToId !== undefined) {
		return card?.item_type === "epic"
			? { epicId: input.moveToId }
			: { parentId: input.moveToId };
	}
	const keeps = input.children === "keep" && card?.item_type === "task";
	return { epicId: keeps ? card.epic_id : null };
}

/** After the commit: what changed, then what left. */
async function announce(
	workspaceId: number,
	actor: AuthUser,
	{ changed, removed, key }: Extract<Outcome, { kind: "ok" }>,
) {
	await announceChanged(workspaceId, actor, changed, key);
	for (const { id, placed, type, parentId, key: gone } of removed) {
		if (type === "epic") continue;
		if (placed) {
			await publishCardWorkspaceEvent(workspaceId, {
				type: "card.deleted",
				actor,
				cardId: id,
			});
			announceCardDeleted({ workspaceId, actor, cardId: id });
		} else {
			await publishEvent(workspaceId, {
				type: "tracker.deleted",
				actor,
				trackerItemId: id,
				payload: { key: gone, parentId },
			});
		}
	}
}

async function run(input: Input, reopenAncestors: ConfirmedAncestors) {
	return runWithAncestors({
		workspaceId: input.workspaceId,
		actor: input.actor,
		subject: await subjectOf(input),
		confirmed: reopenAncestors,
		workspaceLock: "exclusive",
		work: (trx) => remove(trx, input),
		// A preview or a refusal rolls the reopening back.
		succeeded: (result) => result.kind === "ok",
	});
}

trackerDeleteRouter.post(
	"/tracker/items/:key/delete",
	requireWorkspaceMember,
	async (req, res) => {
		const key = parseTrackerKey(req.params.key);
		if (!key.ok) return sendValidationError(res, key.body);
		const parsed = parseWith(body, req.body);
		if (!parsed.ok) return sendValidationError(res, parsed.body);
		const { reopenAncestors, ...request } = parsed.data;
		const { workspaceId } = req.workspace!;

		const outcome = await run(
			{
				...request,
				workspaceId,
				actor: req.user!,
				keyNumber: key.data.keyNumber,
			},
			reopenAncestors,
		);
		if (!outcome.ok) return res.status(409).json(outcome.body);
		const { result, reopened } = outcome;
		switch (result.kind) {
			case "not_found":
				return res.status(404).json({ error: "Not found" });
			case "conflict":
				return res.status(409).json({
					error: "Someone else updated this item first.",
					code: "version_conflict",
				});
			case "invalid":
				return sendValidationError(res, { error: result.error });
			case "answer":
				return res.status(409).json(result.body);
			case "ok":
				await publishReopenedAncestors(workspaceId, req.user!, reopened);
				await announce(workspaceId, req.user!, result);
				return res.json({
					deleted: { id: result.id, key: result.key },
					count: result.removed.length,
				});
		}
	},
);
