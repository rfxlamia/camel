// #237 B1: who hears about a new card comment, and how.
import { sql } from "kysely";
import { db } from "../../db/kysely.js";
import type { DomainEvent } from "../../events.js";
import { logger } from "../../lib/logger.js";

type NotificationRow = Record<string, unknown>;

export type CommentNotificationDeps = {
	insert: (params: {
		userId: number;
		workspaceId: number;
		type: string;
		title: string;
		body?: string;
		cardId?: number | null;
		boardId?: number | null;
		actorId?: number | null;
	}) => Promise<NotificationRow | null>;
	push: (userId: number, workspaceId: number, row: NotificationRow) => void;
};

type CommentCreatedPayload = {
	cardId: number;
	cardTitle: string;
	commentId: number;
	body: string;
	actorDisplayName: string;
};

const MENTION = /(^|[^\w@])@([A-Za-z0-9_]+)/g;

/** Lowercased, de-duplicated `@username` names in a comment body. */
export function parseMentions(body: string): string[] {
	const names = new Set<string>();
	for (const match of body.matchAll(MENTION)) names.add(match[2].toLowerCase());
	return [...names];
}

const members = (workspaceId: number) =>
	db
		.selectFrom("workspace_members as wm")
		.where("wm.workspace_id", "=", workspaceId);

async function safeIds(label: string, query: () => Promise<{ id: number }[]>) {
	try {
		return (await query()).map((r) => r.id);
	} catch (err) {
		logger.error({ err, step: label }, "Failed to resolve comment recipients");
		return [];
	}
}

export async function notifyCommentRecipients(
	event: DomainEvent,
	deps: CommentNotificationDeps,
): Promise<void> {
	const p = event.payload as CommentCreatedPayload;
	const ws = event.workspaceId;
	const mentionNames = parseMentions(p.body);

	const mentioned =
		mentionNames.length === 0
			? []
			: await safeIds("mentioned", () =>
					members(ws)
						.innerJoin("users as u", "u.id", "wm.user_id")
						.select("u.id as id")
						.where(sql<string>`lower(u.username)`, "in", mentionNames)
						.execute(),
				);
	const replied = await safeIds("replied", () =>
		members(ws)
			.innerJoin("card_comments as cc", "cc.author_id", "wm.user_id")
			.select("wm.user_id as id")
			.distinct()
			.where("cc.card_id", "=", p.cardId)
			.where("cc.workspace_id", "=", ws)
			.where("cc.id", "<", p.commentId)
			.execute(),
	);
	const commented = await safeIds("commented", () =>
		members(ws)
			.innerJoin("card_assignees as ca", "ca.user_id", "wm.user_id")
			.select("wm.user_id as id")
			.where("ca.card_id", "=", p.cardId)
			.execute(),
	);

	const title = {
		mentioned: `${p.actorDisplayName} mentioned you on '${p.cardTitle}'`,
		replied: `${p.actorDisplayName} replied on '${p.cardTitle}'`,
		commented: `${p.actorDisplayName} commented on '${p.cardTitle}'`,
	};
	const body = Array.from(p.body).slice(0, 200).join("");
	const seen = new Set<number>([event.actorId]);
	const plan: [keyof typeof title, number[]][] = [
		["mentioned", mentioned],
		["replied", replied],
		["commented", commented],
	];
	for (const [type, userIds] of plan) {
		for (const userId of userIds) {
			if (seen.has(userId)) continue;
			seen.add(userId);
			const row = await deps.insert({
				userId,
				workspaceId: ws,
				type,
				title: title[type],
				body,
				cardId: p.cardId,
				boardId: ws,
				actorId: event.actorId,
			});
			if (row) deps.push(userId, ws, row);
		}
	}
}
