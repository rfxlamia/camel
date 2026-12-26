// @vitest-environment jsdom
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiMock } from "../../shared/apiMock.test-support";
import {
	MockEventSource,
	setupBoardContextApi,
	testUser,
	workspaceA,
} from "./boardContextHarness.test-support";
import {
	BOARD_VIEW_STORAGE_KEY,
	readBoardViewMode,
	writeBoardViewMode,
} from "./boardViewPrefs";

vi.mock("../../api", async () =>
	(await import("../../shared/apiMock.test-support")).apiModuleMock(),
);

vi.mock("../../shared/workspaceSelection", () => ({
	chooseInitialWorkspace: ({
		workspaces,
		savedWorkspaceId,
	}: {
		workspaces: { id: number }[];
		savedWorkspaceId: number | null;
	}) => {
		if (savedWorkspaceId !== null) {
			const saved = workspaces.find((w) => w.id === savedWorkspaceId);
			if (saved) {
				return {
					activeWorkspaceId: saved.id,
					pickerRequired: false,
					clearSavedWorkspace: false,
				};
			}
		}
		return {
			activeWorkspaceId: workspaces[0]?.id ?? null,
			pickerRequired: false,
			clearSavedWorkspace: false,
		};
	},
	readSavedWorkspaceId: () => 7,
	persistWorkspaceId: vi.fn(),
	clearSavedWorkspaceId: vi.fn(),
	planWorkspaceRefresh: () => ({}),
	getRemovalRedirect: vi.fn(),
}));

vi.stubGlobal("EventSource", MockEventSource);

function setupApiMocks() {
	setupBoardContextApi({
		workspaces: [
			workspaceA,
			{
				id: 9,
				name: "Workspace B",
				role: "member",
				isPersonal: false,
				memberCount: 3,
			},
		],
		activity: [],
	});
}

import { PresenceProvider } from "../../shared/PresenceContext";
import { ToastProvider } from "../../shared/ToastContext";
import { useWorkspace, WorkspaceProvider } from "../../shared/WorkspaceContext";
import { BoardProvider, useBoard } from "./BoardContext";

function ViewModeProbe() {
	const { boardViewMode, switchWorkspace, setBoardViewMode } = useWorkspace();
	const { guests, ownWorkflowProjectIds } = useBoard();
	return (
		<>
			<span data-testid="guests">{guests?.length ?? "none"}</span>
			<span data-testid="own">
				{ownWorkflowProjectIds?.join() ?? "unknown"}
			</span>
			<span data-testid="view-mode">{boardViewMode}</span>
			<button
				type="button"
				data-testid="switch-to-9"
				onClick={() => switchWorkspace(9)}
			>
				Switch to B
			</button>
			<button
				type="button"
				data-testid="set-timeline"
				onClick={() => setBoardViewMode("timeline")}
			>
				Set timeline
			</button>
		</>
	);
}

async function renderBoard() {
	await act(async () => {
		render(
			<ToastProvider>
				<WorkspaceProvider user={testUser} onSignedOut={vi.fn()}>
					<PresenceProvider>
						<BoardProvider>
							<ViewModeProbe />
						</BoardProvider>
					</PresenceProvider>
				</WorkspaceProvider>
			</ToastProvider>,
		);
	});
	await waitFor(() => expect(screen.getByTestId("view-mode")).toBeTruthy());
}

describe("BoardContext view mode", () => {
	beforeEach(() => {
		localStorage.clear();
		MockEventSource.instances = [];
		setupApiMocks();
	});

	afterEach(() => {
		cleanup();
		localStorage.clear();
		vi.clearAllMocks();
	});

	it("defaults to board when no preference stored", async () => {
		await renderBoard();
		expect(screen.getByTestId("view-mode").textContent).toBe("board");
	});

	it("restores stored view mode for active workspace", async () => {
		writeBoardViewMode(7, "list");
		await renderBoard();
		expect(screen.getByTestId("view-mode").textContent).toBe("list");
	});

	it("opens Timeline for a stored legacy calendar preference", async () => {
		localStorage.setItem(
			BOARD_VIEW_STORAGE_KEY,
			JSON.stringify({ "7": "calendar" }),
		);
		await renderBoard();
		expect(screen.getByTestId("view-mode").textContent).toBe("timeline");
	});

	it("re-resolves view mode immediately on workspace switch", async () => {
		writeBoardViewMode(7, "list");
		writeBoardViewMode(9, "timeline");
		await renderBoard();
		expect(screen.getByTestId("view-mode").textContent).toBe("list");
		await act(async () => {
			fireEvent.click(screen.getByTestId("switch-to-9"));
		});
		await waitFor(() =>
			expect(screen.getByTestId("view-mode").textContent).toBe("timeline"),
		);
	});

	it("drops the guest cards of the workspace that was left (#472)", async () => {
		apiMock.getBoard.mockImplementation((workspaceId: number) =>
			workspaceId === 7
				? Promise.resolve({ columns: [], guests: [{ id: 1 }] })
				: new Promise(() => {}),
		);
		await renderBoard();
		await waitFor(() =>
			expect(screen.getByTestId("guests").textContent).toBe("1"),
		);
		await act(async () => {
			fireEvent.click(screen.getByTestId("switch-to-9"));
		});
		expect(screen.getByTestId("guests").textContent).toBe("none");
	});

	it("hands on which projects have columns of their own (#472)", async () => {
		apiMock.getBoard.mockImplementation((workspaceId: number) =>
			workspaceId === 7
				? Promise.resolve({ columns: [], ownWorkflowProjectIds: [5] })
				: new Promise(() => {}),
		);
		await renderBoard();
		await waitFor(() =>
			expect(screen.getByTestId("own").textContent).toBe("5"),
		);
		await act(async () => {
			fireEvent.click(screen.getByTestId("switch-to-9"));
		});
		expect(screen.getByTestId("own").textContent).toBe("unknown");
	});

	it("persists view mode via setBoardViewMode per workspace", async () => {
		await renderBoard();
		await act(async () => {
			fireEvent.click(screen.getByTestId("set-timeline"));
		});
		expect(screen.getByTestId("view-mode").textContent).toBe("timeline");
		expect(readBoardViewMode(7)).toBe("timeline");
		expect(readBoardViewMode(9)).toBe("board");
	});

	it("falls back to board when localStorage read fails on workspace switch", async () => {
		writeBoardViewMode(9, "timeline");
		const getItem = vi
			.spyOn(Storage.prototype, "getItem")
			.mockImplementation(() => {
				throw new Error("blocked");
			});
		await renderBoard();
		await act(async () => {
			fireEvent.click(screen.getByTestId("switch-to-9"));
		});
		await waitFor(() =>
			expect(screen.getByTestId("view-mode").textContent).toBe("board"),
		);
		getItem.mockRestore();
	});
});
