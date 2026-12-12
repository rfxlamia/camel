// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiMock } from "../../shared/apiMock.test-support";
import {
	MockEventSource,
	setupBoardContextApi,
	testUser,
} from "./boardContextHarness.test-support";

vi.mock("../../api", async () =>
	(await import("../../shared/apiMock.test-support")).apiModuleMock(),
);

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
	readSavedWorkspaceId: () => 7,
	persistWorkspaceId: vi.fn(),
	clearSavedWorkspaceId: vi.fn(),
	planWorkspaceRefresh: () => ({}),
	getRemovalRedirect: vi.fn(),
}));

vi.stubGlobal("EventSource", MockEventSource);

function setupApiMocks() {
	setupBoardContextApi({ activity: [] });
}

import { PresenceProvider } from "../../shared/PresenceContext";
import { ToastProvider } from "../../shared/ToastContext";
import { useWorkspace, WorkspaceProvider } from "../../shared/WorkspaceContext";
import { BoardProvider } from "./BoardContext";

function FocusFlagProbe() {
	const { focusModeEnabled } = useWorkspace();
	return <span data-testid="focus-enabled">{String(focusModeEnabled)}</span>;
}

async function renderBoard() {
	await act(async () => {
		render(
			<ToastProvider>
				<WorkspaceProvider user={testUser} onSignedOut={vi.fn()}>
					<PresenceProvider>
						<BoardProvider>
							<FocusFlagProbe />
						</BoardProvider>
					</PresenceProvider>
				</WorkspaceProvider>
			</ToastProvider>,
		);
	});
}

describe("BoardContext focusModeEnabled", () => {
	beforeEach(() => {
		localStorage.clear();
		MockEventSource.instances = [];
		setupApiMocks();
		mockFocusGetConfig.mockReset();
	});

	afterEach(() => {
		cleanup();
		localStorage.clear();
		vi.clearAllMocks();
	});

	it("defaults to false while getConfig is pending", async () => {
		let resolve!: (value: { enabled: boolean }) => void;
		mockFocusGetConfig.mockReturnValue(
			new Promise((resolveFn) => {
				resolve = resolveFn;
			}),
		);

		await renderBoard();

		expect(screen.getByTestId("focus-enabled").textContent).toBe("false");

		await act(async () => {
			resolve({ enabled: true });
		});

		await waitFor(() =>
			expect(screen.getByTestId("focus-enabled").textContent).toBe("true"),
		);
	});

	it("stays false when getConfig rejects without surfacing an error", async () => {
		mockFocusGetConfig.mockRejectedValue(new Error("network"));

		await renderBoard();

		await waitFor(() => expect(mockFocusGetConfig).toHaveBeenCalled());
		expect(screen.getByTestId("focus-enabled").textContent).toBe("false");
	});
});
