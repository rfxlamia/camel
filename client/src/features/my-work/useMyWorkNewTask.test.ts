import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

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

import { readRememberedNewTaskTarget } from "./myWorkNewTaskDefaults";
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
