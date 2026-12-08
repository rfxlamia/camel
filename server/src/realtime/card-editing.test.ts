import { describe, expect, it, vi } from "vitest";
import type { AuthUser } from "../auth.js";
import { createCardEditingManager } from "./card-editing.js";
import type { PresenceLike } from "./types.js";

const alice: AuthUser = {
	id: 1,
	username: "alice",
	displayName: "Alice",
	email: null,
	emailVerified: true,
	needsUsername: false,
};
const bob: AuthUser = { ...alice, id: 2, displayName: "Bob" };
function cache() {
	const data = new Map<string, string>();
	const redis: PresenceLike = {
		set: vi.fn(async (k, v) => {
			data.set(k, v);
		}),
		del: vi.fn(async (k) => {
			data.delete(k);
		}),
		mGet: async (keys) => keys.map((k) => data.get(k) ?? null),
		async *scanIterator({ MATCH }) {
			for (const key of data.keys())
				if (key.startsWith(MATCH.slice(0, -1))) yield [key];
		},
	};
	return { data, redis };
}
describe("card editing leases", () => {
	it("uses expiring Redis sessions, isolates workspaces and preserves other tabs/cards", async () => {
		const { redis } = cache();
		const manager = createCardEditingManager({
			presence: redis,
			isRedisAvailable: () => true,
			now: () => 0,
		});
		await manager.setCardEditing(1, 42, alice, "cycle-a", true);
		await manager.setCardEditing(1, 42, alice, "cycle-b", true);
		await manager.setCardEditing(1, 43, alice, "cycle-c", true);
		await manager.setCardEditing(2, 42, bob, "cycle-d", true);
		expect(redis.set).toHaveBeenCalledWith(
			"camel:workspace:1:editing:42:1:cycle-a",
			expect.any(String),
			{ EX: 30 },
		);
		expect(await manager.cardEditors(1)).toHaveLength(2);
		expect((await manager.cardEditors(2))[0].displayName).toBe("Bob");
		await manager.setCardEditing(1, 42, alice, "cycle-a", false);
		expect(await manager.cardEditors(1)).toHaveLength(2);
		await manager.setCardEditing(1, 42, alice, "cycle-b", false);
		expect((await manager.cardEditors(1)).map((x) => x.cardId)).toEqual([43]);
		expect(await manager.cardEditors(2)).toHaveLength(1);
	});
	it("expires stale leases even if Redis retains them and ignores malformed or foreign payloads", async () => {
		const { redis, data } = cache();
		let now = 0;
		const manager = createCardEditingManager({
			presence: redis,
			isRedisAvailable: () => true,
			now: () => now,
		});
		await manager.setCardEditing(1, 42, alice, "cycle-a", true);
		data.set("camel:workspace:1:editing:bad", "broken json");
		data.set(
			"camel:workspace:1:editing:foreign",
			JSON.stringify({
				workspaceId: 2,
				cardId: 42,
				userId: 2,
				displayName: "Private",
				expiresAt: new Date(90000).toISOString(),
			}),
		);
		expect(await manager.cardEditors(1)).toHaveLength(1);
		now = 31000;
		expect(await manager.cardEditors(1)).toEqual([]);
	});
	it("falls back on Redis errors, recovers without extending old leases and clears locally", async () => {
		const { redis } = cache();
		let available = false,
			now = 0;
		const manager = createCardEditingManager({
			presence: redis,
			isRedisAvailable: () => available,
			now: () => now,
		});
		await manager.setCardEditing(1, 42, alice, "cycle-a", true);
		expect(await manager.cardEditors(1)).toHaveLength(1);
		available = true;
		vi.mocked(redis.set!).mockRejectedValueOnce(new Error("offline"));
		await manager.setCardEditing(1, 43, bob, "cycle-b", true);
		const scan = redis.scanIterator;
		// biome-ignore lint/correctness/useYield: simulate Redis SCAN failure before its first batch.
		redis.scanIterator = async function* () {
			throw new Error("offline");
		};
		expect(await manager.cardEditors(1)).toHaveLength(2);
		redis.scanIterator = scan;
		expect(await manager.cardEditors(1)).toEqual([]);
		await manager.setCardEditing(1, 42, alice, "cycle-a", true);
		await manager.setCardEditing(1, 43, bob, "cycle-b", true);
		await manager.setCardEditing(1, 42, alice, "cycle-a", false);
		expect((await manager.cardEditors(1))[0].cardId).toBe(43);
		now = 31000;
		expect(await manager.cardEditors(1)).toEqual([]);
		expect(await manager.cardEditors(2)).toEqual([]);
	});
});

it("renews only the touched lease across an outage without reviving expired sessions", async () => {
	const { redis } = cache();
	let available = true,
		now = 0;
	const manager = createCardEditingManager({
		presence: redis,
		isRedisAvailable: () => available,
		now: () => now,
	});
	await manager.setCardEditing(1, 42, alice, "a", true);
	await manager.setCardEditing(1, 43, bob, "b", true);
	now = 20000;
	available = false;
	await manager.setCardEditing(1, 42, alice, "a", true);
	now = 31000;
	available = true;
	expect(await manager.cardEditors(1)).toEqual([]);
	await manager.setCardEditing(1, 42, alice, "a", true);
	expect((await manager.cardEditors(1)).map((row) => row.cardId)).toEqual([42]);
	now = 62000;
	expect(await manager.cardEditors(1)).toEqual([]);
});

it("treats a healthy Redis read as authoritative after another instance stops a session", async () => {
	const { redis } = cache();
	let available = true;
	const first = createCardEditingManager({
		presence: redis,
		isRedisAvailable: () => available,
		now: () => 0,
	});
	const second = createCardEditingManager({
		presence: redis,
		isRedisAvailable: () => true,
		now: () => 0,
	});
	await first.setCardEditing(1, 42, alice, "a", true);
	await first.setCardEditing(2, 43, bob, "b", true);
	expect(await second.cardEditors(1)).toHaveLength(1);
	await second.setCardEditing(1, 42, alice, "a", false);
	expect(await first.cardEditors(1)).toEqual([]);
	expect(await first.cardEditors(2)).toHaveLength(1);
	available = false;
	expect(await first.cardEditors(1)).toEqual([]);
	expect(await first.cardEditors(2)).toHaveLength(1);
});
it("does not let an older deferred Redis read overwrite newer local writes", async () => {
	const { redis, data } = cache();
	const manager = createCardEditingManager({
		presence: redis,
		isRedisAvailable: () => true,
		now: () => 0,
	});
	await manager.setCardEditing(1, 42, alice, "a", true);
	const original = redis.mGet!;
	let finish!: () => void;
	redis.mGet = (keys) => {
		const snapshot = keys.map((key) => data.get(key) ?? null);
		return new Promise((resolve) => {
			finish = () => resolve(snapshot);
		});
	};
	const pending = manager.cardEditors(1);
	await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
	await manager.setCardEditing(1, 42, alice, "a", false);
	await manager.setCardEditing(1, 43, bob, "b", true);
	redis.mGet = original;
	finish();
	expect((await pending).map((row) => row.cardId)).toEqual([43]);
	expect((await manager.cardEditors(1)).map((row) => row.cardId)).toEqual([43]);
});
it("keeps an unacknowledged write while a healthy read is still empty", async () => {
	const { redis, data } = cache();
	let finish!: () => void;
	vi.mocked(redis.set!).mockImplementationOnce(
		(key, value) =>
			new Promise((resolve) => {
				finish = () => {
					data.set(key, value);
					resolve("OK");
				};
			}),
	);
	const manager = createCardEditingManager({
		presence: redis,
		isRedisAvailable: () => true,
		now: () => 0,
	});
	const pending = manager.setCardEditing(1, 42, alice, "a", true);
	expect(await manager.cardEditors(1)).toHaveLength(1);
	finish();
	await pending;
	expect(await manager.cardEditors(1)).toHaveLength(1);
});

it("shares a successful Redis snapshot with a concurrent reader", async () => {
	const { redis, data } = cache();
	const writer = createCardEditingManager({
		presence: redis,
		isRedisAvailable: () => true,
		now: () => 0,
	});
	const reader = createCardEditingManager({
		presence: redis,
		isRedisAvailable: () => true,
		now: () => 0,
	});
	await writer.setCardEditing(1, 42, alice, "a", true);
	let finish!: () => void;
	redis.mGet = vi
		.fn<NonNullable<PresenceLike["mGet"]>>()
		.mockImplementationOnce(
			(keys) =>
				new Promise((resolve) => {
					finish = () => resolve(keys.map((key) => data.get(key) ?? null));
				}),
		)
		.mockRejectedValue(new Error("offline"));
	const first = reader.cardEditors(1);
	await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
	const second = reader.cardEditors(1);
	finish();
	const snapshots = await Promise.all([first, second]);
	expect(snapshots.map((rows) => rows.map((row) => row.cardId))).toEqual([
		[42],
		[42],
	]);
});
