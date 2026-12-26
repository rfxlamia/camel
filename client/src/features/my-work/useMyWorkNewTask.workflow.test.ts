// #472: a create refused on the column reads the columns again, so a project
// customized or returned meanwhile is judged by its current workflow.
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../shared/apiRequest";

const { mockGetBoard, mockCreateCard } = vi.hoisted(() => ({
	mockGetBoard: vi.fn(),
	mockCreateCard: vi.fn(),
}));

vi.mock("../../api", () => ({
	api: {
		getBoard: (...args: unknown[]) => mockGetBoard(...args),
		createCard: (...args: unknown[]) => mockCreateCard(...args),
	},
}));

const workspaces = [
	{ id: 2, name: "WS", role: "member", isPersonal: false, memberCount: 2 },
];
vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => ({
		user: { id: 7 },
		workspaces,
		activeWorkspaceId: 2,
		reloadWorkspaces: vi.fn(),
	}),
}));

import { useMyWorkNewTask } from "./useMyWorkNewTask";

const PROJECT = 5;
const backlog = (id: number, wipLimit: number | null = null) => ({
	id,
	title: "Backlog",
	position: 1,
	wipLimit,
	policy: "",
	isDone: false,
	statusRole: "backlog",
	isSignable: false,
	signableAssigneeId: null,
	color: null,
	cards: [],
});

/** The server's workflows; a test changes them as another member would. */
let customized = false;
const board = async (_: number, filter?: { projectId: number }) => ({
	ownWorkflowProjectIds: customized ? [PROJECT] : [],
	// The workspace's Backlog is full, the project's own one is not.
	columns: [
		customized && filter?.projectId === PROJECT ? backlog(51) : backlog(11, 0),
	],
});
const reads = () => mockGetBoard.mock.calls.map((call) => call[1]);

async function inProject() {
	const hook = renderHook(() =>
		useMyWorkNewTask({ onCreated: vi.fn(), catalogRetry: vi.fn() }),
	);
	await act(async () =>
		hook.result.current.dispatchMetadata({
			type: "setProject",
			projectId: PROJECT,
		}),
	);
	await waitFor(() => expect(hook.result.current.columns.status).toBe("ready"));
	return hook;
}

beforeEach(() => {
	vi.clearAllMocks();
	localStorage.clear();
	customized = false;
	mockGetBoard.mockImplementation(board);
});
afterEach(cleanup);

describe("a create refused on the column", () => {
	it.each([
		["customized", false, { projectId: PROJECT }],
		["returned", true, undefined],
	])("follows a project %s meanwhile", async (_, before, expected) => {
		customized = before;
		// Both Backlogs take a task at first, so that Create is possible.
		let full = false;
		mockGetBoard.mockImplementation(async (id, filter) => {
			const answer = await board(id, filter);
			const own = answer.columns[0].id === 51;
			return {
				...answer,
				columns: [backlog(own ? 51 : 11, full && !own ? 0 : null)],
			};
		});
		const { result } = await inProject();
		expect(result.current.canSubmit).toBe(true);

		customized = !before;
		full = true;
		mockCreateCard.mockRejectedValue(new ApiError("Backlog changed", 409));
		await act(async () => {
			await result.current.submit({ title: "T" });
		});

		await waitFor(() => expect(result.current.columns.status).toBe("ready"));
		expect(reads().at(-1)).toEqual(expected);
		expect(result.current.columnId).toBe(before ? 11 : 51);
		expect(result.current.canSubmit).toBe(!before);
		expect(result.current.fieldErrors.columnId).toBe("Backlog changed");
	});

	it("reads the project picked while the create was pending", async () => {
		customized = true;
		const { result } = await inProject();
		let refuse!: (error: unknown) => void;
		mockCreateCard.mockReturnValue(
			new Promise((_, reject) => {
				refuse = reject;
			}),
		);
		let submitted: Promise<unknown>;
		act(() => {
			submitted = result.current.submit({ title: "T" });
		});
		await act(async () =>
			result.current.dispatchMetadata({
				type: "setProject",
				projectId: null,
			}),
		);
		await act(async () => {
			refuse(new ApiError("Backlog changed", 409));
			await submitted;
		});

		expect(result.current.columns.status).toBe("ready");
		expect(result.current.columnId).toBe(11);
		// The refusal was about the other project.
		expect(result.current.fieldErrors.columnId).toBeUndefined();
	});
});
