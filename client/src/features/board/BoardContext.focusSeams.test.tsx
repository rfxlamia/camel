import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiMock } from "../../shared/apiMock.test-support";
import {
	type HarnessWorkspace,
	MockEventSource,
	setupBoardContextApi,
	testUser,
	workspaceA,
} from "./boardContextHarness.test-support";

vi.mock("../../api", async () =>
	(await import("../../shared/apiMock.test-support")).apiModuleMock(),
);

const { getBoard: mockGetBoard, getWorkspaces: mockGetWorkspaces } = apiMock;

vi.mock("../../shared/workspaceSelection", async (importOriginal) => {
	const actual =
		await importOriginal<typeof import("../../shared/workspaceSelection")>();
	return {
		...actual,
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
	};
});

vi.stubGlobal("EventSource", MockEventSource);

const testActor = {
	id: 1,
	username: "alice",
	displayName: "Alice",
	emailVerified: true,
	needsUsername: false,
};

function setupApiMocks(
	workspaces: HarnessWorkspace[] = [
		workspaceA,
		{
			id: 99,
			name: "Personal",
			role: "owner",
			isPersonal: true,
			memberCount: 1,
		},
	],
) {
	setupBoardContextApi({ workspaces });
}

function getEventSource(): MockEventSource {
	const instance = MockEventSource.instances.at(-1);
	if (!instance) throw new Error("EventSource not created");
	return instance;
}

async function emitSse(data: Record<string, unknown>) {
	const stream = getEventSource();
	await act(async () => {
		stream.onmessage?.({ data: JSON.stringify(data) });
	});
}

async function advanceRefreshDebounce() {
	await act(async () => {
		await new Promise((resolve) => setTimeout(resolve, 200));
	});
}

import { PresenceProvider } from "../../shared/PresenceContext";
import { ToastProvider, useToastState } from "../../shared/ToastContext";
import { useWorkspace, WorkspaceProvider } from "../../shared/WorkspaceContext";
import { BoardProvider, useBoard } from "./BoardContext";

function Providers({ children }: { children: React.ReactNode }) {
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

async function renderBoard(children: React.ReactNode) {
	await act(async () => {
		render(<Providers>{children}</Providers>);
	});
	await waitFor(() => expect(mockGetBoard).toHaveBeenCalled());
	const callsAfterLoad = mockGetBoard.mock.calls.length;
	mockGetBoard.mockClear();
	return callsAfterLoad;
}

describe("BoardContext focus SSE seams", () => {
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

	it("increments the connection revision without adding a synthetic agent event", async () => {
		function Probe() {
			const { agentEvents, connectionRevision } = useBoard();
			return (
				<>
					<output data-testid="agent-events">
						{JSON.stringify(agentEvents)}
					</output>
					<output data-testid="connection-revision">
						{connectionRevision}
					</output>
				</>
			);
		}

		await renderBoard(<Probe />);
		await act(async () => {
			getEventSource().onopen?.();
		});
		await act(async () => {
			getEventSource().onopen?.();
		});

		expect(screen.getByTestId("connection-revision").textContent).toBe("2");
		expect(screen.getByTestId("agent-events").textContent).toBe("[]");
	});

	it("focus_session.updated reaches subscribers without scheduling board refresh", async () => {
		const focusHandler = vi.fn();
		let unsubscribe = () => {};

		function Probe() {
			const { subscribeFocusEvents } = useBoard();
			React.useEffect(() => {
				unsubscribe = subscribeFocusEvents(focusHandler);
				return unsubscribe;
			}, [subscribeFocusEvents]);
			return null;
		}

		await renderBoard(<Probe />);

		const event = {
			type: "focus_session.updated",
			userId: 1,
			workspaceId: 7,
			payload: { session: null },
		};
		await emitSse(event);

		expect(focusHandler).toHaveBeenCalledWith(event);
		await advanceRefreshDebounce();
		expect(mockGetBoard).not.toHaveBeenCalled();

		focusHandler.mockClear();
		unsubscribe();
		await emitSse(event);
		expect(focusHandler).not.toHaveBeenCalled();
	});

	it("card.updated fans out to subscribers and still schedules board refresh", async () => {
		const cardHandler = vi.fn();
		const trackerHandler = vi.fn();
		let unsubscribeCard = () => {};

		function Probe() {
			const { subscribeCardEvents, subscribeTrackerEvents } = useBoard();
			React.useEffect(() => {
				unsubscribeCard = subscribeCardEvents(cardHandler);
				const unsubTracker = subscribeTrackerEvents(trackerHandler);
				return () => {
					unsubscribeCard();
					unsubTracker();
				};
			}, [subscribeCardEvents, subscribeTrackerEvents]);
			return null;
		}

		await renderBoard(<Probe />);

		const cardEvent = {
			type: "card.updated",
			actor: testActor,
			cardId: 481,
			payload: { key: "CAM-42" },
		};
		await emitSse(cardEvent);
		expect(cardHandler).toHaveBeenCalledWith(cardEvent);
		await advanceRefreshDebounce();
		expect(mockGetBoard).toHaveBeenCalled();

		cardHandler.mockClear();
		trackerHandler.mockClear();
		mockGetBoard.mockClear();

		const trackerEvent = {
			type: "card.updated",
			actor: testActor,
			cardId: 77,
		};
		await emitSse(trackerEvent);
		expect(cardHandler).toHaveBeenCalledTimes(1);
		expect(cardHandler).toHaveBeenCalledWith(trackerEvent);
		expect(trackerHandler).not.toHaveBeenCalled();

		cardHandler.mockClear();
		unsubscribeCard();
		await emitSse(cardEvent);
		expect(cardHandler).not.toHaveBeenCalled();
	});

	it("card.deleted fans out to subscribers and still schedules board refresh", async () => {
		const cardHandler = vi.fn();

		function Probe() {
			const { subscribeCardEvents } = useBoard();
			React.useEffect(
				() => subscribeCardEvents(cardHandler),
				[subscribeCardEvents],
			);
			return null;
		}

		await renderBoard(<Probe />);

		const cardEvent = {
			type: "card.deleted",
			actor: testActor,
			cardId: 481,
			payload: { key: "CAM-42" },
		};
		await emitSse(cardEvent);
		expect(cardHandler).toHaveBeenCalledWith(cardEvent);
		await advanceRefreshDebounce();
		expect(mockGetBoard).toHaveBeenCalled();
	});

	it("tracker.project.deleted fans out to tracker subscribers", async () => {
		const trackerHandler = vi.fn();

		function Probe() {
			const { subscribeTrackerEvents } = useBoard();
			React.useEffect(
				() => subscribeTrackerEvents(trackerHandler),
				[subscribeTrackerEvents],
			);
			return null;
		}

		await renderBoard(<Probe />);

		const trackerEvent = {
			type: "tracker.project.deleted",
			actor: testActor,
		};
		await emitSse(trackerEvent);
		expect(trackerHandler).toHaveBeenCalledWith(trackerEvent);
	});

	it("membership.removed reaches subscribers and preserves redirect behavior", async () => {
		const membershipHandler = vi.fn();
		let unsubscribe = () => {};

		function Probe() {
			const { subscribeMembershipEvents } = useBoard();
			const toast = useToastState();
			React.useEffect(() => {
				unsubscribe = subscribeMembershipEvents(membershipHandler);
				return unsubscribe;
			}, [subscribeMembershipEvents]);
			return <span data-testid="toast">{toast?.message ?? ""}</span>;
		}

		await renderBoard(<Probe />);

		const redirectEvent = {
			type: "membership.removed",
			userId: testUser.id,
			workspaceId: 7,
			workspaceName: "Removed Workspace",
		};
		await emitSse(redirectEvent);
		expect(membershipHandler).toHaveBeenCalledWith(redirectEvent);
		await waitFor(() =>
			expect(screen.getByTestId("toast").textContent).toMatch(
				/You were removed from Removed Workspace/,
			),
		);

		membershipHandler.mockClear();
		mockGetWorkspaces.mockResolvedValue({
			workspaces: [
				{
					id: 7,
					name: "Workspace A",
					role: "member",
					isPersonal: false,
					memberCount: 2,
				},
				{
					id: 9,
					name: "Workspace B",
					role: "member",
					isPersonal: false,
					memberCount: 3,
				},
			],
			invites: [],
		});
		await act(async () => {
			cleanup();
			MockEventSource.instances = [];
			render(
				<Providers>
					<Probe />
				</Providers>,
			);
		});
		await waitFor(() => expect(mockGetBoard).toHaveBeenCalled());

		const noRedirectEvent = {
			type: "membership.removed",
			userId: testUser.id,
			workspaceId: 9,
			workspaceName: "Workspace B",
		};
		await emitSse(noRedirectEvent);
		expect(membershipHandler).toHaveBeenCalledWith(noRedirectEvent);

		membershipHandler.mockClear();
		unsubscribe();
		const otherUserEvent = {
			type: "membership.removed",
			userId: 999,
			workspaceId: 7,
			workspaceName: "Removed Workspace",
		};
		await emitSse(otherUserEvent);
		expect(membershipHandler).not.toHaveBeenCalled();
	});

	it("focus flags on the real provider expose defaults and setters", async () => {
		function Probe() {
			const {
				hasActiveFocusSession,
				focusSessionHydrated,
				setHasActiveFocusSession,
				setFocusSessionHydrated,
			} = useWorkspace();
			return (
				<>
					<span data-testid="has-active">{String(hasActiveFocusSession)}</span>
					<span data-testid="hydrated">{String(focusSessionHydrated)}</span>
					<span data-testid="has-set-active">
						{String(typeof setHasActiveFocusSession === "function")}
					</span>
					<span data-testid="has-set-hydrated">
						{String(typeof setFocusSessionHydrated === "function")}
					</span>
				</>
			);
		}

		await renderBoard(<Probe />);

		expect(screen.getByTestId("has-active").textContent).toBe("false");
		expect(screen.getByTestId("hydrated").textContent).toBe("false");
		expect(screen.getByTestId("has-set-active").textContent).toBe("true");
		expect(screen.getByTestId("has-set-hydrated").textContent).toBe("true");
	});
});

// React is used only for hooks in probe components.
import React from "react";
