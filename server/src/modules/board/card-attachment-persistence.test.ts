import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockRequireBoardCard = vi.fn();
const mockLockWorkspaceMutation = vi.fn();
const mockRecordActivity = vi.fn();
const mockTransactionExecute = vi.fn();

vi.mock("../../db/kysely.js", () => ({
	db: {
		transaction: () => ({
			execute: (...args: unknown[]) => mockTransactionExecute(...args),
		}),
	},
}));
vi.mock("./require-board-card.js", () => ({
	requireBoardCard: (...args: unknown[]) => mockRequireBoardCard(...args),
}));
vi.mock("../../lib/workspace-mutation-lock.js", () => ({
	lockWorkspaceMutation: (...args: unknown[]) =>
		mockLockWorkspaceMutation(...args),
}));
vi.mock("../../lib/helpers.js", () => ({
	recordActivity: (...args: unknown[]) => mockRecordActivity(...args),
}));
vi.mock("../../lib/attachment-storage.js", () => ({
	getAttachmentStorage: vi.fn(),
}));

import {
	type PreparedAttachment,
	runExistingCardUploadTransaction,
	setExistingCardAttachmentCapacityHookForTests,
	type WrittenAttachment,
} from "./card-attachment-persistence.js";

const actor = { id: 3, name: "Ana", email: "ana@example.com" } as never;
const card = { id: 42, column_id: 5 };

type InsertRow = { id: number; mime_type: string; created_at: Date | string };

function createTrx(
	existingCount: number,
	insertResults: Array<InsertRow | Error>,
) {
	const count = vi.fn().mockResolvedValue({ count: existingCount });
	const countChain = {
		select: vi.fn(() => countChain),
		where: vi.fn(() => countChain),
		executeTakeFirstOrThrow: count,
	};
	const insert = vi.fn();
	for (const result of insertResults) {
		if (result instanceof Error) insert.mockRejectedValueOnce(result);
		else insert.mockResolvedValueOnce(result);
	}
	const values = vi.fn(() => insertChain);
	const insertChain = {
		values,
		returning: vi.fn(() => insertChain),
		executeTakeFirstOrThrow: insert,
	};
	const trx = {
		selectFrom: vi.fn(() => countChain),
		insertInto: vi.fn(() => insertChain),
	};
	return { trx, count, insert, values, countChain };
}

function createStorage() {
	let n = 0;
	return {
		writePair: vi.fn(async () => {
			n += 1;
			return { thumbnailPath: `t${n}.webp`, originalPath: `o${n}.png` };
		}),
		removePairs: vi.fn().mockResolvedValue(undefined),
	};
}

function upload(index: number): PreparedAttachment {
	return {
		thumbnail: { buffer: Buffer.from(`thumb${index}`), size: 10 + index },
		original: { buffer: Buffer.from(`orig${index}`), size: 100 + index },
		mimeType: "image/png",
	} as unknown as PreparedAttachment;
}

function run(
	trx: ReturnType<typeof createTrx>["trx"],
	storage: ReturnType<typeof createStorage>,
	count: number,
	written: WrittenAttachment[] = [],
) {
	mockTransactionExecute.mockImplementation(
		(cb: (t: unknown) => Promise<unknown>) => cb(trx),
	);
	return runExistingCardUploadTransaction({
		workspaceId: 7,
		cardId: card.id,
		actor,
		attachments: Array.from({ length: count }, (_, i) => upload(i + 1)),
		storage: storage as never,
		written,
	});
}

beforeEach(() => {
	vi.clearAllMocks();
	mockRequireBoardCard.mockResolvedValue(card);
	mockLockWorkspaceMutation.mockResolvedValue(undefined);
	mockRecordActivity.mockResolvedValue(undefined);
});

afterEach(() => {
	setExistingCardAttachmentCapacityHookForTests(null);
});

describe("runExistingCardUploadTransaction", () => {
	it("stores each accepted upload and records its activity in order", async () => {
		const { trx, count, insert, values } = createTrx(1, [
			{
				id: 11,
				mime_type: "image/png",
				created_at: new Date("2026-01-01T00:00:00Z"),
			},
			{ id: 12, mime_type: "image/png", created_at: "2026-01-02 03:04:05+00" },
		]);
		const storage = createStorage();
		const written: WrittenAttachment[] = [];

		const result = await run(trx, storage, 2, written);

		expect(result).toEqual({
			existingCount: 1,
			accepted: [
				{
					id: 11,
					mimeType: "image/png",
					createdAt: "2026-01-01T00:00:00.000Z",
				},
				{
					id: 12,
					mimeType: "image/png",
					createdAt: "2026-01-02T03:04:05.000Z",
				},
			],
		});
		expect(mockLockWorkspaceMutation).toHaveBeenCalledWith(trx, 7);
		expect(mockRequireBoardCard).toHaveBeenCalledWith(trx, 7, 42, {
			lock: true,
		});
		expect(trx.selectFrom).toHaveBeenCalledWith("attachments");
		expect(values).toHaveBeenNthCalledWith(1, {
			card_id: 42,
			mime_type: "image/png",
			thumbnail_path: "t1.webp",
			original_path: "o1.png",
			thumbnail_size_bytes: 11,
			original_size_bytes: 101,
		});
		expect(mockRecordActivity).toHaveBeenNthCalledWith(
			2,
			trx,
			actor,
			7,
			"attachment_added",
			{
				cardId: 42,
				toColumnId: 5,
				payload: {
					attachmentId: 12,
					mimeType: "image/png",
					createdAt: "2026-01-02T03:04:05.000Z",
				},
			},
		);
		expect(written.map(({ pair }) => pair.originalPath)).toEqual([
			"o1.png",
			"o2.png",
		]);
		expect(storage.removePairs).not.toHaveBeenCalled();

		const order = (fn: { mock: { invocationCallOrder: number[] } }, i = 0) =>
			fn.mock.invocationCallOrder[i];
		const sequence = [
			order(mockLockWorkspaceMutation),
			order(mockRequireBoardCard),
			order(count),
			order(storage.writePair, 0),
			order(insert, 0),
			order(mockRecordActivity, 0),
			order(storage.writePair, 1),
			order(insert, 1),
			order(mockRecordActivity, 1),
		];
		expect(sequence).toEqual([...sequence].sort((a, b) => a - b));
	});

	it("accepts only the uploads that fit the remaining slots", async () => {
		const { trx } = createTrx(2, [
			{ id: 21, mime_type: "image/png", created_at: "2026-01-01T00:00:00Z" },
		]);
		const storage = createStorage();

		const result = await run(trx, storage, 3);

		expect(result.existingCount).toBe(2);
		expect(result.accepted.map((a) => a.id)).toEqual([21]);
		expect(storage.writePair).toHaveBeenCalledTimes(1);
	});

	it("rejects a full card with a 409 capacity error and writes nothing", async () => {
		const { trx } = createTrx(3, []);
		const storage = createStorage();
		const hook = vi.fn();
		setExistingCardAttachmentCapacityHookForTests(hook);

		await expect(run(trx, storage, 1)).rejects.toMatchObject({
			message: "Max 3 images per card",
			statusCode: 409,
			capacity: true,
		});
		expect(hook).toHaveBeenCalledWith(
			expect.objectContaining({ availableSlots: 0 }),
		);
		expect(storage.writePair).not.toHaveBeenCalled();
		expect(storage.removePairs).toHaveBeenCalledWith([]);
	});

	it("rejects a missing card with a 404 before counting", async () => {
		mockRequireBoardCard.mockResolvedValue(null);
		const { trx } = createTrx(0, []);
		const storage = createStorage();

		await expect(run(trx, storage, 1)).rejects.toMatchObject({
			statusCode: 404,
		});
		expect(trx.selectFrom).not.toHaveBeenCalled();
		expect(storage.removePairs).toHaveBeenCalledWith([]);
	});

	it("removes every written file when a later insert fails", async () => {
		const failure = new Error("insert failed");
		const { trx } = createTrx(0, [
			{ id: 31, mime_type: "image/png", created_at: "2026-01-01T00:00:00Z" },
			failure,
		]);
		const storage = createStorage();
		const written: WrittenAttachment[] = [];

		await expect(run(trx, storage, 2, written)).rejects.toBe(failure);
		expect(written).toHaveLength(2);
		expect(storage.removePairs).toHaveBeenCalledWith(
			written.map(({ pair }) => pair),
		);
		expect(mockRecordActivity).toHaveBeenCalledTimes(1);
	});

	it("reports capacity to the test hook before writing", async () => {
		const { trx } = createTrx(1, [
			{ id: 41, mime_type: "image/png", created_at: "2026-01-01T00:00:00Z" },
			{ id: 42, mime_type: "image/png", created_at: "2026-01-01T00:00:00Z" },
		]);
		const storage = createStorage();
		const hook = vi.fn();
		setExistingCardAttachmentCapacityHookForTests(hook);

		await run(trx, storage, 2);

		expect(hook).toHaveBeenCalledWith({
			cardId: 42,
			existingCount: 1,
			availableSlots: 2,
			requestedCount: 2,
		});
		expect(hook.mock.invocationCallOrder[0]).toBeLessThan(
			storage.writePair.mock.invocationCallOrder[0],
		);
	});
});
