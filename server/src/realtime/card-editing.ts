import type { AuthUser } from "../auth.js";
import type { PresenceLike } from "./types.js";
export const CARD_EDITING_TTL_SECONDS = 30;
export interface CardEditor {
	cardId: number;
	userId: number;
	displayName: string;
	expiresAt: string;
}
interface StoredEditor extends CardEditor {
	workspaceId: number;
}
interface Options {
	presence: PresenceLike | null;
	isRedisAvailable: () => boolean;
	now?: () => number;
}
const idIsValid = (value: unknown): value is number =>
	typeof value === "number" &&
	Number.isSafeInteger(value) &&
	value > 0 &&
	value <= 2147483647;
function decode(
	raw: string,
	workspaceId: number,
	now: number,
): StoredEditor | null {
	try {
		const value: unknown = JSON.parse(raw);
		if (!value || typeof value !== "object") return null;
		const row = value as Record<string, unknown>;
		if (
			row.workspaceId !== workspaceId ||
			!idIsValid(row.cardId) ||
			!idIsValid(row.userId) ||
			typeof row.displayName !== "string" ||
			!row.displayName.trim() ||
			typeof row.expiresAt !== "string" ||
			!(Date.parse(row.expiresAt) > now)
		)
			return null;
		return {
			workspaceId,
			cardId: row.cardId,
			userId: row.userId,
			displayName: row.displayName,
			expiresAt: row.expiresAt,
		};
	} catch {
		return null;
	}
}
export function createCardEditingManager({
	presence,
	isRedisAvailable,
	now = Date.now,
}: Options) {
	const local = new Map<string, StoredEditor>();
	const reads = new Map<number, Promise<void>>();
	const pendingWrites = new Map<number, number>();
	const prune = () => {
		for (const [key, row] of local)
			if (Date.parse(row.expiresAt) <= now()) local.delete(key);
	};
	async function persist(
		workspaceId: number,
		operation: () => Promise<unknown> | undefined,
	) {
		pendingWrites.set(workspaceId, (pendingWrites.get(workspaceId) ?? 0) + 1);
		try {
			await operation();
		} catch {
			/* editing remains best effort; the original lease expires */
		} finally {
			const remaining = (pendingWrites.get(workspaceId) ?? 1) - 1;
			if (remaining) pendingWrites.set(workspaceId, remaining);
			else pendingWrites.delete(workspaceId);
		}
	}
	async function setCardEditing(
		workspaceId: number,
		cardId: number,
		user: AuthUser,
		sessionId: string,
		editing: boolean,
	): Promise<void> {
		prune();
		reads.delete(workspaceId);
		const key = `camel:workspace:${workspaceId}:editing:${cardId}:${user.id}:${sessionId}`;
		if (!editing) {
			local.delete(key);
			if (isRedisAvailable())
				await persist(workspaceId, () => presence?.del?.(key));
			return;
		}
		const row: StoredEditor = {
			workspaceId,
			cardId,
			userId: user.id,
			displayName: user.displayName || user.username || "Someone",
			expiresAt: new Date(
				now() + CARD_EDITING_TTL_SECONDS * 1000,
			).toISOString(),
		};
		local.set(key, row);
		if (isRedisAvailable())
			await persist(workspaceId, () =>
				presence?.set?.(key, JSON.stringify(row), {
					EX: CARD_EDITING_TTL_SECONDS,
				}),
			);
	}
	async function readRedisEditors(workspaceId: number) {
		if (!presence?.scanIterator || !presence.mGet) return null;
		try {
			const keys: string[] = [];
			for await (const batch of presence.scanIterator({
				MATCH: `camel:workspace:${workspaceId}:editing:*`,
			}))
				keys.push(...(Array.isArray(batch) ? batch : [batch]));
			const values = keys.length ? await presence.mGet(keys) : [];
			const remote = new Map<string, StoredEditor>();
			values.forEach((value, index) => {
				if (value === null) return;
				const row = decode(value, workspaceId, now());
				if (row) remote.set(keys[index], row);
			});
			return remote;
		} catch {
			return null;
		}
	}
	async function cardEditors(workspaceId: number): Promise<CardEditor[]> {
		if (isRedisAvailable() && !pendingWrites.has(workspaceId)) {
			let flight = reads.get(workspaceId);
			if (!flight) {
				flight = readRedisEditors(workspaceId).then((remote) => {
					// A local start or stop invalidates the in-flight snapshot.
					if (reads.get(workspaceId) !== flight) return;
					reads.delete(workspaceId);
					if (!remote) return;
					for (const [key, row] of local)
						if (row.workspaceId === workspaceId) local.delete(key);
					for (const [key, row] of remote) local.set(key, row);
				});
				reads.set(workspaceId, flight);
			}
			await flight;
		}
		prune();
		const unique = new Map<string, CardEditor>();
		for (const row of local.values()) {
			if (row.workspaceId !== workspaceId) continue;
			const { workspaceId: _workspaceId, ...editor } = row,
				key = `${editor.cardId}:${editor.userId}`,
				previous = unique.get(key);
			if (
				!previous ||
				Date.parse(editor.expiresAt) > Date.parse(previous.expiresAt)
			)
				unique.set(key, editor);
		}
		return [...unique.values()].sort(
			(a, b) => a.cardId - b.cardId || a.userId - b.userId,
		);
	}
	return { setCardEditing, cardEditors };
}
export type CardEditingManager = ReturnType<typeof createCardEditingManager>;
