import type { Request } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockValidateAttachmentPairs = vi.fn();
vi.mock("../../lib/attachment-validation.js", () => ({
	validateAttachmentPairs: (...args: unknown[]) =>
		mockValidateAttachmentPairs(...args),
}));
vi.mock("../../lib/workspace-mutation-lock.js", () => ({
	lockTaskCreateReferences: vi.fn(),
}));

import { prepareCreateRequest } from "./card-create-validation.js";

function jsonReq(body: Record<string, unknown>): Request {
	return {
		is: () => false,
		body,
		user: { id: 1 },
	} as unknown as Request;
}

function multipartReq(metadata: Record<string, unknown>): Request {
	const file = { mimetype: "image/png", buffer: Buffer.from("x") };
	return {
		is: (type: string) => type === "multipart/form-data",
		body: { metadata: JSON.stringify(metadata) },
		files: { thumbnail: [file], original: [file] },
		user: { id: 1 },
	} as unknown as Request;
}

describe("prepareCreateRequest validation order", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockValidateAttachmentPairs.mockResolvedValue(null);
	});

	it("rejects an invalid title without inspecting attachments", async () => {
		const result = await prepareCreateRequest(
			multipartReq({ columnId: 1, title: "   " }),
			1,
		);
		expect(result.kind).toBe("bad_request");
		expect(mockValidateAttachmentPairs).not.toHaveBeenCalled();
	});

	it("rejects a non-integer columnId without inspecting attachments", async () => {
		const result = await prepareCreateRequest(
			multipartReq({ columnId: "x", title: "ok" }),
			1,
		);
		expect(result).toEqual({
			kind: "bad_request",
			error: "columnId must be an integer",
		});
		expect(mockValidateAttachmentPairs).not.toHaveBeenCalled();
	});

	it("still reports an attachment error once the body is valid", async () => {
		mockValidateAttachmentPairs.mockResolvedValue("unsupported image type");
		const result = await prepareCreateRequest(
			multipartReq({ columnId: 1, title: "ok" }),
			1,
		);
		expect(result).toEqual({
			kind: "bad_request",
			error: "unsupported image type",
		});
		expect(mockValidateAttachmentPairs).toHaveBeenCalledTimes(1);
	});

	it("is ready for a valid JSON create", async () => {
		const result = await prepareCreateRequest(
			jsonReq({ columnId: 1, title: "Fix login" }),
			1,
		);
		expect(result.kind).toBe("ready");
	});
});

describe("prepareCreateRequest checklist", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockValidateAttachmentPairs.mockResolvedValue(null);
	});

	it("defaults to an empty checklist when absent", async () => {
		const result = await prepareCreateRequest(
			jsonReq({ columnId: 1, title: "Fix login" }),
			1,
		);
		expect(result.kind === "ready" && result.input.checklist).toEqual([]);
	});

	it.each([
		["JSON", jsonReq],
		["multipart", multipartReq],
	])("accepts trimmed checklist items from a %s body", async (_kind, req) => {
		const result = await prepareCreateRequest(
			req({ columnId: 1, title: "Fix login", checklist: [" A ", "B", "B"] }),
			1,
		);
		expect(result.kind === "ready" && result.input.checklist).toEqual([
			"A",
			"B",
			"B",
		]);
	});

	it.each([
		["a string", "A,B", "checklist must be an array"],
		["null", null, "checklist must be an array"],
		["a blank item", ["A", "  "], "checklist items cannot be blank"],
		[
			"an over-long item",
			["x".repeat(501)],
			"checklist items must be at most 500 characters",
		],
		[
			"too many items",
			Array.from({ length: 51 }, (_, i) => `Item ${i}`),
			"checklist can have at most 50 items",
		],
		["a non-string item", [1], "checklist items must be strings"],
	])("rejects %s with a checklist field error", async (_case, checklist, message) => {
		const result = await prepareCreateRequest(
			jsonReq({ columnId: 1, title: "Fix login", checklist }),
			1,
		);
		expect(result).toEqual({
			kind: "bad_request",
			error: "Some card fields are invalid",
			fieldErrors: { checklist: message },
		});
		expect(mockValidateAttachmentPairs).not.toHaveBeenCalled();
	});
});

vi.mock(import("../../lib/task-create-backlog.js"), async (original) => ({
	...(await original()),
	lockTaskBacklog: vi.fn(),
}));
vi.mock("../../lib/work-item-create-metadata.js", () => ({
	validateTaskCreateMetadata: vi.fn(async () => ({
		valid: true,
		metadata: {},
		fieldErrors: {},
	})),
}));

import { lockTaskBacklog } from "../../lib/task-create-backlog.js";
import { validateTaskCreateMetadata } from "../../lib/work-item-create-metadata.js";
import { prepareCreate } from "./card-create-validation.js";

describe("automatic Backlog", () => {
	it.each([
		{},
		{ columnId: 99 },
	])("selects the locked destination for %o", async (hint) => {
		const req = await prepareCreateRequest(
			jsonReq({ ...hint, title: "Inbox" }),
			7,
		);
		if (req.kind !== "ready") throw Error(req.error);
		const column = {
			id: 2,
			is_signable: false,
			signable_assignee_id: null,
			wip_limit: null,
		};
		vi.mocked(lockTaskBacklog).mockResolvedValue({ kind: "ready", column });
		expect(await prepareCreate({} as never, req.input)).toMatchObject({
			kind: "ready",
			column,
		});
	});
	it.each([
		["missing", "missing_backlog"],
		["changed", "backlog_changed"],
		["full", "wip"],
	] as const)("reports %s", async (kind, expected) => {
		const req = await prepareCreateRequest(
			jsonReq({ title: "Inbox", columnId: 99 }),
			7,
		);
		if (req.kind !== "ready") throw Error(req.error);
		vi.mocked(lockTaskBacklog).mockResolvedValue({ kind });
		expect(await prepareCreate({} as never, req.input)).toEqual({
			kind: expected,
		});
	});
	// #421: invalid fields are reported even when the Backlog is full, so
	// validation runs before the Backlog lock and its capacity check.
	it("reports invalid metadata before checking Backlog capacity", async () => {
		const req = await prepareCreateRequest(
			jsonReq({ title: "Inbox", priorityId: "high" }),
			7,
		);
		if (req.kind !== "ready") throw Error(req.error);
		vi.mocked(lockTaskBacklog).mockClear();
		vi.mocked(lockTaskBacklog).mockResolvedValue({ kind: "full" });
		const priorityId = "priorityId must be an integer or null";
		vi.mocked(validateTaskCreateMetadata).mockResolvedValueOnce({
			valid: false,
			metadata: {},
			fieldErrors: { priorityId },
		} as never);
		expect(await prepareCreate({} as never, req.input)).toEqual({
			kind: "bad_request",
			fieldErrors: { priorityId },
		});
		expect(lockTaskBacklog).not.toHaveBeenCalled();
	});
	it("reports an invalid due date before checking Backlog capacity", async () => {
		const req = await prepareCreateRequest(
			jsonReq({ title: "Inbox", dueDate: "not a date" }),
			7,
		);
		if (req.kind !== "ready") throw Error(req.error);
		vi.mocked(lockTaskBacklog).mockClear();
		vi.mocked(lockTaskBacklog).mockResolvedValue({ kind: "full" });
		const result = await prepareCreate({} as never, req.input);
		expect(result).toMatchObject({
			kind: "bad_request",
			fieldErrors: { dueDate: expect.any(String) },
		});
		expect(lockTaskBacklog).not.toHaveBeenCalled();
	});
});
