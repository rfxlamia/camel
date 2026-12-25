// #556: `/tracker/items/:key/convert` changes a card's type after the member
// saw a preview. `/work-items/:key/convert` reaches it too.
import { type Request, Router } from "express";
import { z } from "zod";
import type { AuthUser } from "../../auth.js";
import { type DBTransaction, db } from "../../db/kysely.js";
import { domainBus, EVENTS } from "../../events.js";
import {
	type ConfirmedAncestors,
	reopenAncestorsField,
	runWithAncestors,
} from "../../lib/ancestor-reopening.js";
import { publishReopenedAncestors } from "../../lib/ancestor-reopening-events.js";
import type { AncestorSubject } from "../../lib/completed-ancestors.js";
import { previewToken } from "../../lib/project-move-read.js";
import { requireWorkspaceMember } from "../../middleware/workspace.js";
import { publishEvent } from "../../realtime.js";
import { parseWith, sendValidationError } from "../../validators/http.js";
import { intField, requiredVersion } from "../../validators/schemas.js";
import {
	type ConversionRequest,
	planConversion,
} from "./tracker-convert-plan.js";
import { lockByKey, namesOf, onAgentBoard } from "./tracker-convert-read.js";
import { type Converted, writeConversion } from "./tracker-convert-write.js";
import { parseTrackerKey } from "./tracker-schemas.js";

export const trackerConvertRouter = Router({ mergeParams: true });

const PARENT_ID_MESSAGE = "parentId must be a Task id";
const CONFIRM_MESSAGE = "confirm must be the token of a preview";
const body = z.strictObject({
	version: requiredVersion,
	to: z.enum(["task", "subtask", "epic"], {
		error: "to must be task, subtask or epic",
	}),
	parentId: intField(PARENT_ID_MESSAGE)
		.positive({ error: PARENT_ID_MESSAGE })
		.max(2_147_483_647, { error: PARENT_ID_MESSAGE })
		.optional(),
	children: z
		.enum(["promote", "detach", "subtasks"], {
			error: "children must be promote, detach or subtasks",
		})
		.optional(),
	confirm: z
		.string({ error: CONFIRM_MESSAGE })
		.max(64, { error: CONFIRM_MESSAGE })
		.optional(),
	reopenAncestors: reopenAncestorsField,
});

type Input = ConversionRequest & {
	workspaceId: number;
	actor: AuthUser;
	keyNumber: number;
	version: number;
	confirm?: string;
};

async function convert(trx: DBTransaction, input: Input) {
	const { workspaceId, actor, keyNumber } = input;
	const card = await lockByKey(trx, workspaceId, keyNumber);
	if (!card) return { kind: "not_found" } as const;
	if (card.version !== input.version) return { kind: "conflict" } as const;
	if (await onAgentBoard(trx, card)) {
		return {
			kind: "invalid",
			error: "Cards of an agent board cannot be converted.",
		} as const;
	}
	const names = await namesOf(trx, workspaceId);
	const plan = await planConversion({
		trx,
		names,
		workspaceId,
		card,
		request: input,
	});
	if (plan.kind !== "plan") return plan;
	const item = {
		key: names.key(card),
		title: card.title,
		from: card.item_type,
		to: input.to,
	};
	const token = previewToken({
		item,
		version: card.version,
		parentId: input.parentId,
		groups: plan.groups,
	});
	if (input.confirm !== token) {
		const groups = [...plan.groups, ...plan.notes];
		return { kind: "preview", preview: { token, item, groups } } as const;
	}
	const changed = await writeConversion(trx, {
		workspaceId,
		actor,
		...plan.write,
	});
	return { kind: "ok", id: card.id, key: item.key, changed } as const;
}

/** The completed work a conversion could open a card under. */
async function subjectOf(input: Input): Promise<AncestorSubject> {
	if (input.to === "subtask" && input.parentId !== undefined) {
		return { parentId: input.parentId };
	}
	const parent = await db
		.selectFrom("cards as c")
		.innerJoin("cards as p", "p.id", "c.parent_id")
		.select("p.epic_id")
		.where("c.workspace_id", "=", input.workspaceId)
		.where("c.key_number", "=", input.keyNumber)
		.executeTakeFirst();
	return { epicId: parent?.epic_id ?? null };
}

/** After the commit. A card without a column is a List item only. */
async function announce(req: Request, changed: Converted[], key: string) {
	const { workspaceId } = req.workspace!;
	const actor = req.user!;
	const prefix = key.slice(0, key.lastIndexOf("-"));
	for (const { id, placed, joined, number, parentId, assigned } of changed) {
		const under = parentId === null ? {} : { parentId };
		await publishEvent(
			workspaceId,
			placed
				? {
						// The key lets a client that once dropped the card take it back.
						type: joined ? "card.created" : "card.updated",
						actor,
						cardId: id,
						payload: { key: `${prefix}-${number}`, ...under },
					}
				: {
						type: "tracker.updated",
						actor,
						trackerItemId: id,
						payload: under,
					},
		);
		if (!assigned) continue;
		domainBus.emit(EVENTS.CARD_ASSIGNED, {
			type: EVENTS.CARD_ASSIGNED,
			workspaceId,
			actorId: actor.id,
			payload: {
				cardId: id,
				...assigned,
				actorDisplayName: actor.displayName,
			},
		});
	}
	await publishEvent(workspaceId, { type: "tracker.project.updated", actor });
}

async function run(input: Input, reopenAncestors: ConfirmedAncestors) {
	return runWithAncestors({
		workspaceId: input.workspaceId,
		actor: input.actor,
		subject: await subjectOf(input),
		confirmed: reopenAncestors,
		workspaceLock: "exclusive",
		work: (trx) => convert(trx, input),
		// A preview or a refusal rolls the reopening back.
		succeeded: (result) => result.kind === "ok",
	});
}

trackerConvertRouter.post(
	"/tracker/items/:key/convert",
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
			case "refused":
				return res.status(409).json({ error: result.error, code: result.code });
			case "preview":
				return res.status(409).json({
					error: "A conversion needs a confirmation.",
					code: "conversion",
					conversion: result.preview,
				});
			case "ok":
				await publishReopenedAncestors(workspaceId, req.user!, reopened);
				await announce(req, result.changed, result.key);
				return res.json({
					converted: { id: result.id, key: result.key, type: request.to },
				});
		}
	},
);
