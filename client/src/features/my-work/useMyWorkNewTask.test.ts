import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../shared/apiRequest";

const { mockGetBoard, mockCreateCard, mockCreateWorkItem, mockUseWorkspace } =
	vi.hoisted(() => ({
		mockGetBoard: vi.fn(),
		mockCreateCard: vi.fn(),
		mockCreateWorkItem: vi.fn(),
		mockUseWorkspace: vi.fn(),
	}));

vi.mock("../../api", () => ({
	api: {
		getBoard: (...args: unknown[]) => mockGetBoard(...args),
		createCard: (...args: unknown[]) => mockCreateCard(...args),
		createWorkItem: (...args: unknown[]) => mockCreateWorkItem(...args),
	},
}));

vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => mockUseWorkspace(),
}));

import {
	readRememberedNewTaskTarget,
	writeRememberedNewTaskTarget,
} from "./myWorkNewTaskDefaults";
import { useMyWorkNewTask } from "./useMyWorkNewTask";

function ws(id: number) {
	return {
		id,
		name: `WS ${id}`,
		role: "member",
		isPersonal: false,
		memberCount: 2,
	};
}

function column(id: number, overrides: Record<string, unknown> = {}) {
	return {
		id,
		title: `Col ${id}`,
		position: id,
		wipLimit: null,
		policy: "",
		isDone: false,
		isSignable: false,
		signableAssigneeId: null,
		color: null,
		cards: [],
		...overrides,
	};
}

function deferred<T>() {
	let resolve!: (v: T) => void;
	let reject!: (e: unknown) => void;
	const promise = new Promise<T>((res, rej) => {
		resolve = res;
		reject = rej;
	});
	return { promise, resolve, reject };
}

const reloadWorkspaces = vi.fn();
const onCreated = vi.fn();
const catalogRetry = vi.fn();

function setup(opts: { activeWorkspaceId?: number } = {}) {
	const workspaces = [ws(2), ws(3)];
	reloadWorkspaces.mockResolvedValue(workspaces);
	mockUseWorkspace.mockReturnValue({
		user: { id: 7 },
		workspaces,
		activeWorkspaceId: opts.activeWorkspaceId ?? 2,
		reloadWorkspaces,
	});
	return renderHook(() => useMyWorkNewTask({ onCreated, catalogRetry }));
}

beforeEach(() => {
	vi.clearAllMocks();
	localStorage.clear();
	mockGetBoard.mockImplementation(async (id: number) => ({
		columns: [column(id === 2 ? 11 : 21)],
	}));
});

describe("useMyWorkNewTask submit payloads", () => {
	it("creates a board card with the creator as assignee and remembers the target", async () => {
		mockCreateCard.mockResolvedValue({ id: 101, key: "CAM-5" });
		const { result } = setup();
		await waitFor(() => expect(result.current.columns.status).toBe("ready"));

		let created: unknown;
		await act(async () => {
			created = await result.current.submit({ title: "Fix login" });
		});

		expect(mockCreateCard).toHaveBeenCalledTimes(1);
		expect(mockCreateCard).toHaveBeenCalledWith(2, {
			columnId: 11,
			title: "Fix login",
			assigneeIds: [7],
		});
		expect(mockCreateWorkItem).not.toHaveBeenCalled();
		expect(created).toEqual({
			id: 101,
			key: "CAM-5",
			source: "board",
			workspaceId: 2,
			title: "Fix login",
			description: null,
			inDoneColumn: false,
		});
		expect(onCreated).toHaveBeenCalledWith(created);
		expect(readRememberedNewTaskTarget(7)).toEqual({
			workspaceId: 2,
			destination: "board",
		});
	});

	it("creates a tracker item without statusId when none is chosen", async () => {
		mockCreateWorkItem.mockResolvedValue({ id: 55, key: "TRK-1" });
		const { result } = setup();
		await waitFor(() => expect(result.current.columns.status).toBe("ready"));
		act(() =>
			result.current.setTarget({ workspaceId: 3, destination: "tracker" }),
		);
		await waitFor(() => expect(result.current.columns.status).toBe("ready"));

		await act(async () => {
			await result.current.submit({ title: "Plan" });
		});

		expect(mockCreateWorkItem).toHaveBeenCalledTimes(1);
		const [workspaceId, body] = mockCreateWorkItem.mock.calls[0];
		expect(workspaceId).toBe(3);
		expect(body).not.toHaveProperty("statusId");
		expect(body.assigneeIds).toEqual([7]);
		expect(mockCreateCard).not.toHaveBeenCalled();
	});

	it("dedupes the creator among chosen assignees", async () => {
		mockCreateCard.mockResolvedValue({ id: 1 });
		const { result } = setup();
		await waitFor(() => expect(result.current.columns.status).toBe("ready"));
		act(() =>
			result.current.dispatchMetadata({ type: "toggleAssignee", id: 9 }),
		);
		await act(async () => {
			await result.current.submit({ title: "A" });
		});
		expect(mockCreateCard.mock.calls[0][1].assigneeIds).toEqual([7, 9]);

		act(() =>
			result.current.dispatchMetadata({ type: "toggleAssignee", id: 7 }),
		);
		await act(async () => {
			await result.current.submit({ title: "A" });
		});
		expect(mockCreateCard.mock.calls[1][1].assigneeIds).toEqual([7, 9]);
	});
});

describe("useMyWorkNewTask target change", () => {
	it("clears workspace-scoped fields but not the caller-owned title", async () => {
		mockCreateCard.mockResolvedValue({ id: 1 });
		const { result } = setup();
		await waitFor(() => expect(result.current.columns.status).toBe("ready"));
		act(() => {
			result.current.dispatchMetadata({ type: "toggleLabel", id: 4 });
			result.current.dispatchMetadata({ type: "toggleAssignee", id: 9 });
			result.current.dispatchMetadata({ type: "setPriority", value: 2 });
			result.current.dispatchMetadata({
				type: "setProject",
				projectId: 5,
				projects: [{ id: 5, phases: [{ id: 6, projectId: 5 }] }],
			});
			result.current.dispatchMetadata({ type: "setPhase", phaseId: 6 });
			result.current.setColumnId(11);
		});
		expect(result.current.draft.labelIds).toEqual([4]);

		act(() =>
			result.current.setTarget({ workspaceId: 3, destination: "board" }),
		);

		const d = result.current.draft;
		expect(d.labelIds).toEqual([]);
		expect(d.assigneeIds).toEqual([]);
		expect(d.priorityId).toBeNull();
		expect(d.projectId).toBeNull();
		expect(d.phaseId).toBeNull();
		await waitFor(() => expect(result.current.columns.status).toBe("ready"));
		expect(result.current.columnId).toBe(21);
		// Title is passed at submit time, so it is never held (or cleared) here.
		await act(async () => {
			await result.current.submit({ title: "Kept", description: "Body" });
		});
		expect(mockCreateCard.mock.calls[0][1]).toMatchObject({
			title: "Kept",
			description: "Body",
		});
	});

	it("ignores a stale board response that arrives after the newer one", async () => {
		const first = deferred<{ columns: unknown[] }>();
		const second = deferred<{ columns: unknown[] }>();
		mockGetBoard.mockReset();
		mockGetBoard.mockReturnValueOnce(first.promise);
		mockGetBoard.mockReturnValueOnce(second.promise);
		const { result } = setup();
		act(() =>
			result.current.setTarget({ workspaceId: 3, destination: "board" }),
		);
		await act(async () => {
			second.resolve({ columns: [column(31)] });
		});
		await act(async () => {
			first.resolve({ columns: [column(11)] });
		});
		expect(result.current.columns.items.map((c) => c.id)).toEqual([31]);
		expect(result.current.columnId).toBe(31);
	});

	it("is loading with no selected column right after the switch", async () => {
		const { result } = setup();
		await waitFor(() => expect(result.current.columns.status).toBe("ready"));
		expect(result.current.columnId).toBe(11);
		const pendingBoard = deferred<{ columns: unknown[] }>();
		mockGetBoard.mockReturnValueOnce(pendingBoard.promise);
		act(() =>
			result.current.setTarget({ workspaceId: 3, destination: "board" }),
		);
		expect(result.current.columns.status).toBe("loading");
		expect(result.current.columns.items).toEqual([]);
		expect(result.current.columnId).toBeNull();
		expect(result.current.canSubmit).toBe(false);
	});
});

describe("useMyWorkNewTask pending lock", () => {
	async function ready() {
		const hook = setup();
		await waitFor(() =>
			expect(hook.result.current.columns.status).toBe("ready"),
		);
		return hook;
	}

	it("sends one request and locks the target while pending", async () => {
		const d = deferred<{ id: number }>();
		mockCreateCard.mockReturnValue(d.promise);
		const { result } = await ready();
		act(() => {
			void result.current.submit({ title: "A" });
			void result.current.submit({ title: "A" });
		});
		act(() =>
			result.current.setTarget({ workspaceId: 3, destination: "board" }),
		);
		expect(mockCreateCard).toHaveBeenCalledTimes(1);
		expect(result.current.target?.workspaceId).toBe(2);
		expect(result.current.pending).toBe(true);
		expect(result.current.canSubmit).toBe(false);
		await act(async () => {
			d.resolve({ id: 1 });
		});
	});

	it("unlocks after a rejection and allows a second request", async () => {
		const d = deferred<{ id: number }>();
		mockCreateCard.mockReturnValueOnce(d.promise);
		mockCreateCard.mockResolvedValueOnce({ id: 2 });
		const { result } = await ready();
		act(() => {
			void result.current.submit({ title: "A" });
		});
		await act(async () => {
			d.reject(new Error("boom"));
		});
		expect(result.current.pending).toBe(false);
		act(() =>
			result.current.setTarget({ workspaceId: 3, destination: "board" }),
		);
		expect(result.current.target?.workspaceId).toBe(3);
		await waitFor(() => expect(result.current.columns.status).toBe("ready"));
		await act(async () => {
			await result.current.submit({ title: "A" });
		});
		expect(mockCreateCard).toHaveBeenCalledTimes(2);
	});

	it("unlocks after a resolve", async () => {
		const d = deferred<{ id: number }>();
		mockCreateCard.mockReturnValue(d.promise);
		const { result } = await ready();
		act(() => {
			void result.current.submit({ title: "A" });
		});
		await act(async () => {
			d.resolve({ id: 1 });
		});
		expect(result.current.pending).toBe(false);
	});
});

describe("useMyWorkNewTask board availability", () => {
	it("falls back to tracker when only done columns exist", async () => {
		mockGetBoard.mockResolvedValue({
			columns: [column(11, { isDone: true }), column(12, { isDone: true })],
		});
		const { result } = setup();
		await waitFor(() => expect(result.current.columns.status).toBe("ready"));
		expect(result.current.boardAvailable).toBe(false);
		expect(result.current.destination).toBe("tracker");
		expect(result.current.canSubmit).toBe(true);
	});

	it("disables board submit on load failure and recovers via reloadColumns", async () => {
		mockGetBoard.mockRejectedValueOnce(new Error("down"));
		const { result } = setup();
		await waitFor(() => expect(result.current.columns.status).toBe("failed"));
		expect(result.current.canSubmit).toBe(false);
		expect(result.current.columnId).toBeNull();

		act(() => result.current.reloadColumns());
		expect(result.current.columns.status).toBe("loading");
		await waitFor(() => expect(result.current.columns.status).toBe("ready"));
		expect(result.current.columnId).toBe(11);
		expect(result.current.canSubmit).toBe(true);
	});
});

describe("useMyWorkNewTask post-create failures", () => {
	it("does not report a create failure when onCreated throws", async () => {
		mockCreateCard.mockResolvedValue({ id: 101, key: "CAM-5" });
		const spy = vi.spyOn(console, "error").mockImplementation(() => {});
		onCreated.mockImplementationOnce(() => {
			throw new Error("render boom");
		});
		const { result } = setup();
		await waitFor(() => expect(result.current.columns.status).toBe("ready"));
		let out: unknown;
		await act(async () => {
			out = await result.current.submit({ title: "T" });
		});
		expect(out).toMatchObject({ id: 101 });
		expect(result.current.error).toBeNull();
		expect(mockCreateCard).toHaveBeenCalledTimes(1);
		spy.mockRestore();
	});

	it("marks a tracker item with a done status as hidden from Active", async () => {
		mockCreateWorkItem.mockResolvedValue({ id: 55, key: "TRK-1" });
		const { result } = setup();
		act(() =>
			result.current.setTarget({ workspaceId: 2, destination: "tracker" }),
		);
		let out: unknown;
		await act(async () => {
			out = await result.current.submit({ title: "T", statusIsDone: true });
		});
		expect(out).toMatchObject({ source: "tracker", inDoneColumn: true });
		expect(mockCreateWorkItem.mock.calls[0][1]).not.toHaveProperty(
			"statusIsDone",
		);
	});
});

describe("useMyWorkNewTask create failures", () => {
	async function failWith(error: unknown) {
		mockCreateCard.mockRejectedValue(error);
		const hook = setup();
		await waitFor(() =>
			expect(hook.result.current.columns.status).toBe("ready"),
		);
		act(() => {
			hook.result.current.dispatchMetadata({ type: "toggleLabel", id: 4 });
		});
		let out: unknown;
		await act(async () => {
			out = await hook.result.current.submit({ title: "T" });
		});
		expect(out).toBeNull();
		expect(onCreated).not.toHaveBeenCalled();
		expect(hook.result.current.pending).toBe(false);
		expect(hook.result.current.draft.labelIds).toEqual([4]);
		return hook;
	}

	it("maps a WIP 409 to a columnId field error", async () => {
		const { result } = await failWith(new ApiError("WIP limit reached", 409));
		expect(result.current.fieldErrors).toEqual({
			columnId: "WIP limit reached",
		});
	});

	it("maps 400 phaseId to a field error and retries the project catalog", async () => {
		const { result } = await failWith(
			new ApiError("bad", 400, undefined, undefined, { phaseId: "Phase gone" }),
		);
		expect(result.current.fieldErrors.phaseId).toBe("Phase gone");
		expect(catalogRetry).toHaveBeenCalledTimes(1);
		expect(catalogRetry).toHaveBeenCalledWith("project");
	});

	it("maps 400 labelIds to a field error and retries the label catalog", async () => {
		const { result } = await failWith(
			new ApiError("bad", 400, undefined, undefined, {
				labelIds: "Label gone",
			}),
		);
		expect(result.current.fieldErrors.labelIds).toBe("Label gone");
		expect(catalogRetry).toHaveBeenCalledTimes(1);
		expect(catalogRetry).toHaveBeenCalledWith("label");
		expect(result.current.draft.labelIds).toEqual([4]);
	});

	it("keeps a signable-assignee columnId message on the column field", async () => {
		const msg = "column signable assignee must be a member of this workspace";
		const { result } = await failWith(
			new ApiError("bad", 400, undefined, undefined, {
				columnId: msg,
			} as never),
		);
		expect(result.current.fieldErrors.columnId).toBe(msg);
		expect(catalogRetry).not.toHaveBeenCalled();
	});

	it("reloads columns and resets a chosen column to the default when it no longer exists", async () => {
		mockGetBoard.mockReset();
		mockGetBoard.mockResolvedValueOnce({ columns: [column(11), column(12)] });
		mockGetBoard.mockResolvedValueOnce({ columns: [column(11)] });
		mockCreateCard.mockRejectedValue(new ApiError("column not found", 404));
		const { result } = setup();
		await waitFor(() => expect(result.current.columns.status).toBe("ready"));
		act(() => result.current.setColumnId(12));
		expect(result.current.columnId).toBe(12);
		await act(async () => {
			await result.current.submit({ title: "T" });
		});
		expect(result.current.error?.message).toBe("That column no longer exists");
		expect(mockGetBoard).toHaveBeenCalledTimes(2);
		await waitFor(() => expect(result.current.columns.status).toBe("ready"));
		expect(result.current.columnId).toBe(11);
	});

	it("marks network errors retryable", async () => {
		const { result } = await failWith(new TypeError("Failed to fetch"));
		expect(result.current.error?.retryable).toBe(true);
	});

	it("carries validation and session messages as non-retryable", async () => {
		const v = await failWith(new ApiError("Title too long", 400));
		expect(v.result.current.error).toMatchObject({
			kind: "validation",
			message: "Title too long",
			retryable: false,
		});
		const s = await failWith(new ApiError("nope", 401));
		expect(s.result.current.error).toMatchObject({
			kind: "session",
			retryable: false,
		});
	});

	it("clears errors when the target workspace changes", async () => {
		const { result } = await failWith(new ApiError("WIP limit reached", 409));
		act(() =>
			result.current.setTarget({ workspaceId: 3, destination: "board" }),
		);
		expect(result.current.fieldErrors).toEqual({});
		expect(result.current.error).toBeNull();
	});

	it("drops the column error when another column is chosen", async () => {
		const { result } = await failWith(new ApiError("WIP limit reached", 409));
		act(() => result.current.setColumnId(12));
		expect(result.current.fieldErrors.columnId).toBeUndefined();
	});

	it("clears previous errors when a new submit starts", async () => {
		const { result } = await failWith(new ApiError("WIP limit reached", 409));
		mockCreateCard.mockResolvedValue({ id: 9 });
		await act(async () => {
			await result.current.submit({ title: "T" });
		});
		expect(result.current.fieldErrors).toEqual({});
		expect(result.current.error).toBeNull();
	});
});

describe("useMyWorkNewTask lost access", () => {
	async function notFound(fresh: ReturnType<typeof ws>[]) {
		mockCreateCard.mockRejectedValue(new ApiError("Not found", 404));
		const hook = setup();
		reloadWorkspaces.mockResolvedValue(fresh);
		await waitFor(() =>
			expect(hook.result.current.columns.status).toBe("ready"),
		);
		writeRememberedNewTaskTarget(7, { workspaceId: 2, destination: "board" });
		await act(async () => {
			await hook.result.current.submit({ title: "T" });
		});
		return hook;
	}

	it("reports lost access, falls back and forgets the remembered target", async () => {
		const { result } = await notFound([ws(3)]);
		expect(result.current.error?.message).toBe(
			"You no longer have access to this workspace",
		);
		expect(result.current.target).toEqual({
			workspaceId: 3,
			destination: "board",
		});
		expect(readRememberedNewTaskTarget(7)).toBeNull();
	});

	it("keeps the target when membership is intact", async () => {
		const { result } = await notFound([ws(2), ws(3)]);
		expect(result.current.error?.message).toBe(
			"Could not create — the target was not found",
		);
		expect(result.current.target?.workspaceId).toBe(2);
		expect(readRememberedNewTaskTarget(7)).toEqual({
			workspaceId: 2,
			destination: "board",
		});
	});
});

describe("useMyWorkNewTask target removed from workspaces", () => {
	it("re-resolves the target when its workspace disappears", async () => {
		const { result, rerender } = setup();
		await waitFor(() => expect(result.current.columns.status).toBe("ready"));
		expect(result.current.target?.workspaceId).toBe(2);
		act(() => {
			result.current.dispatchMetadata({ type: "toggleLabel", id: 4 });
		});
		mockUseWorkspace.mockReturnValue({
			user: { id: 7 },
			workspaces: [ws(3)],
			activeWorkspaceId: 2,
			reloadWorkspaces,
		});
		rerender();
		await waitFor(() => expect(result.current.target?.workspaceId).toBe(3));
		expect(result.current.draft.labelIds).toEqual([]);
	});
});

describe("useMyWorkNewTask submit guard", () => {
	it("does not create anything while board columns are loading", async () => {
		mockGetBoard.mockReturnValue(new Promise(() => {}));
		const { result } = setup();
		expect(result.current.columns.status).toBe("loading");
		let out: unknown = "unset";
		await act(async () => {
			out = await result.current.submit({ title: "T" });
		});
		expect(out).toBeNull();
		expect(mockCreateCard).not.toHaveBeenCalled();
		expect(mockCreateWorkItem).not.toHaveBeenCalled();
		expect(result.current.pending).toBe(false);
	});

	it("does not create anything after the board columns failed to load", async () => {
		mockGetBoard.mockRejectedValue(new Error("down"));
		const { result } = setup();
		await waitFor(() => expect(result.current.columns.status).toBe("failed"));
		let out: unknown = "unset";
		await act(async () => {
			out = await result.current.submit({ title: "T" });
		});
		expect(out).toBeNull();
		expect(mockCreateCard).not.toHaveBeenCalled();
		expect(mockCreateWorkItem).not.toHaveBeenCalled();
	});
});
