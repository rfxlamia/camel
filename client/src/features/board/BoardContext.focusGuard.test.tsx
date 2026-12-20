import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { type ReactNode, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiMock } from "../../shared/apiMock.test-support";
import {
	MockEventSource,
	setupBoardContextApi,
	testUser,
	workspaceA,
} from "./boardContextHarness.test-support";

const mockPersistWorkspaceId = vi.fn();

vi.mock("../../api", async () =>
	(await import("../../shared/apiMock.test-support")).apiModuleMock(),
);

const { getBoard: mockGetBoard, getSettings: mockGetSettings } = apiMock;
const mockFocusGetConfig = apiMock.focus.getConfig;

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
	readSavedWorkspaceId: () => 1,
	persistWorkspaceId: (...a: unknown[]) => mockPersistWorkspaceId(...a),
	clearSavedWorkspaceId: vi.fn(),
	planWorkspaceRefresh: () => ({}),
	getRemovalRedirect: vi.fn(),
}));

vi.stubGlobal("EventSource", MockEventSource);

function setupApiMocks() {
	setupBoardContextApi({
		workspaces: [
			{ ...workspaceA, id: 1 },
			{
				id: 2,
				name: "Workspace B",
				role: "member",
				isPersonal: false,
				memberCount: 3,
			},
		],
	});
	mockFocusGetConfig.mockResolvedValue({ enabled: true });
}

import { PresenceProvider } from "../../shared/PresenceContext";
import {
	ToastProvider,
	useShowToast,
	useToastState,
} from "../../shared/ToastContext";
import { useWorkspace, WorkspaceProvider } from "../../shared/WorkspaceContext";
import {
	FOCUS_BLOCKED_TOAST,
	FOCUS_LOADING_TOAST,
} from "../../shared/workspaceSwitcher";
import { BoardProvider, useBoard } from "./BoardContext";

function FocusGuardProbe() {
	const {
		activeWorkspaceId,
		attemptSwitchWorkspace,
		setHasActiveFocusSession,
		setFocusSessionHydrated,
		setHasUnsavedCardEdits,
		confirmPendingSwitch,
	} = useWorkspace();
	const toast = useToastState();
	const [switchResult, setSwitchResult] = useState("");
	return (
		<>
			<span data-testid="active-workspace">{String(activeWorkspaceId)}</span>
			<span data-testid="switch-result">{switchResult}</span>
			<span data-testid="toast">{toast?.message ?? ""}</span>
			<button
				type="button"
				data-testid="activate-focus"
				onClick={() => {
					setFocusSessionHydrated(true);
					setHasActiveFocusSession(true);
				}}
			>
				Activate focus
			</button>
			<button
				type="button"
				data-testid="hydrate-focus"
				onClick={() => setFocusSessionHydrated(true)}
			>
				Hydrate focus
			</button>
			<button
				type="button"
				data-testid="mark-unsaved"
				onClick={() => {
					setFocusSessionHydrated(true);
					setHasUnsavedCardEdits(true);
				}}
			>
				Mark unsaved edits
			</button>
			<button
				type="button"
				data-testid="switch-to-2"
				onClick={() => setSwitchResult(String(attemptSwitchWorkspace(2)))}
			>
				Switch to B
			</button>
			<button
				type="button"
				data-testid="activate-focus-inline"
				onClick={() => setHasActiveFocusSession(true)}
			>
				Focus session starts mid-dialog
			</button>
			<button
				type="button"
				data-testid="confirm-pending-switch"
				onClick={() => confirmPendingSwitch()}
			>
				Confirm pending switch
			</button>
		</>
	);
}

function Providers({ children }: { children: ReactNode }) {
	return (
		<ToastProvider>
			<WorkspaceProvider user={testUser} onSignedOut={vi.fn()}>
				<PresenceProvider>
					<BoardProvider>{children}</BoardProvider>
				</PresenceProvider>
			</WorkspaceProvider>
		</ToastProvider>
	);
}

async function renderBoard() {
	await act(async () => {
		render(
			<Providers>
				<FocusGuardProbe />
			</Providers>,
		);
	});
	await waitFor(() =>
		expect(screen.getByTestId("active-workspace").textContent).toBe("1"),
	);
	mockPersistWorkspaceId.mockClear();
}

describe("BoardContext focus workspace switch guard", () => {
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

	it("blocks workspace switch while a focus session is active", async () => {
		await renderBoard();

		await act(async () => {
			fireEvent.click(screen.getByTestId("activate-focus"));
		});
		await act(async () => {
			fireEvent.click(screen.getByTestId("switch-to-2"));
		});

		expect(screen.getByTestId("active-workspace").textContent).toBe("1");
		expect(mockPersistWorkspaceId).not.toHaveBeenCalled();
		expect(screen.getByTestId("toast").textContent).toBe(FOCUS_BLOCKED_TOAST);
		expect(screen.getByTestId("switch-result").textContent).toBe("false");
	});

	it("allows workspace switch when focus is hydrated and no session is active", async () => {
		await renderBoard();

		await act(async () => {
			fireEvent.click(screen.getByTestId("hydrate-focus"));
		});
		await act(async () => {
			fireEvent.click(screen.getByTestId("switch-to-2"));
		});

		await waitFor(() =>
			expect(screen.getByTestId("active-workspace").textContent).toBe("2"),
		);
		expect(mockPersistWorkspaceId).toHaveBeenCalledWith(2);
		expect(screen.getByTestId("toast").textContent).toBe("");
		expect(screen.getByTestId("switch-result").textContent).toBe("true");
	});

	it("blocks workspace switch while focus session is still hydrating", async () => {
		await renderBoard();

		await act(async () => {
			fireEvent.click(screen.getByTestId("switch-to-2"));
		});

		expect(screen.getByTestId("active-workspace").textContent).toBe("1");
		expect(mockPersistWorkspaceId).not.toHaveBeenCalled();
		expect(screen.getByTestId("toast").textContent).toBe(FOCUS_LOADING_TOAST);
		expect(screen.getByTestId("switch-result").textContent).toBe("false");
	});

	it("re-checks the focus guard before confirming a pending switch", async () => {
		await renderBoard();

		// Opens the unsaved-edits confirmation dialog.
		await act(async () => {
			fireEvent.click(screen.getByTestId("mark-unsaved"));
		});
		await act(async () => {
			fireEvent.click(screen.getByTestId("switch-to-2"));
		});
		expect(screen.getByTestId("active-workspace").textContent).toBe("1");

		// A focus session becomes active while the dialog is still open.
		await act(async () => {
			fireEvent.click(screen.getByTestId("activate-focus-inline"));
		});

		await act(async () => {
			fireEvent.click(screen.getByTestId("confirm-pending-switch"));
		});

		expect(screen.getByTestId("active-workspace").textContent).toBe("1");
		expect(mockPersistWorkspaceId).not.toHaveBeenCalled();
		expect(screen.getByTestId("toast").textContent).toBe(FOCUS_BLOCKED_TOAST);
	});

	it("does not re-render useBoard consumers when toast state changes", async () => {
		const renders = { count: 0 };
		let showToast: (message: string) => void = () => {};

		function BoardOnlyProbe() {
			const board = useBoard();
			renders.count += 1;
			return (
				<span data-testid="board-only">
					{board.columns === null ? "loading" : "ready"}
				</span>
			);
		}

		function ToastTriggerProbe() {
			showToast = useShowToast();
			return null;
		}

		function IsolatedToastProbe() {
			const toast = useToastState();
			return <span data-testid="isolated-toast">{toast?.message ?? ""}</span>;
		}

		await act(async () => {
			render(
				<Providers>
					<BoardOnlyProbe />
					<ToastTriggerProbe />
					<IsolatedToastProbe />
				</Providers>,
			);
		});

		await waitFor(() => {
			expect(screen.getByTestId("board-only").textContent).toBe("ready");
			expect(mockGetBoard).toHaveBeenCalled();
			expect(mockGetSettings).toHaveBeenCalled();
			expect(mockFocusGetConfig).toHaveBeenCalled();
		});
		await act(async () => {
			await Promise.resolve();
		});
		const afterIdle = renders.count;

		await act(async () => {
			showToast("isolated");
		});

		expect(screen.getByTestId("isolated-toast").textContent).toBe("isolated");
		expect(renders.count).toBe(afterIdle);
	});
});
