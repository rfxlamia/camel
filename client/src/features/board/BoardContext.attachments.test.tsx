// @vitest-environment jsdom
import { act, cleanup, render, waitFor } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiMock } from "../../shared/apiMock.test-support";
import type { User } from "../../types";
import {
	MockEventSource,
	setupBoardContextApi,
	testUser,
} from "./boardContextHarness.test-support";

vi.mock("../../api", async () =>
	(await import("../../shared/apiMock.test-support")).apiModuleMock(),
);

const { getBoard: mockGetBoard } = apiMock;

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

const testActor: User = {
	id: 2,
	username: "sinta",
	displayName: "Sinta",
	emailVerified: true,
	needsUsername: false,
};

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
import { ToastProvider } from "../../shared/ToastContext";
import { WorkspaceProvider } from "../../shared/WorkspaceContext";
import { BoardProvider, useBoard } from "./BoardContext";

async function renderBoard(children: React.ReactNode) {
	await act(async () => {
		render(
			<ToastProvider>
				<WorkspaceProvider user={testUser} onSignedOut={vi.fn()}>
					<PresenceProvider>
						<BoardProvider>{children}</BoardProvider>
					</PresenceProvider>
				</WorkspaceProvider>
			</ToastProvider>,
		);
	});
	await waitFor(() => expect(mockGetBoard).toHaveBeenCalled());
	mockGetBoard.mockClear();
}

describe("BoardContext attachment SSE", () => {
	beforeEach(() => {
		localStorage.clear();
		MockEventSource.instances = [];
		setupBoardContextApi();
	});

	afterEach(() => {
		cleanup();
		localStorage.clear();
		vi.clearAllMocks();
	});

	it("attachment.added fans out to card subscribers and schedules board refresh", async () => {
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

		const attachmentEvent = {
			type: "attachment.added",
			actor: testActor,
			cardId: 42,
			payload: {
				attachmentId: 9,
				mimeType: "image/png",
				createdAt: "2026-09-05T10:00:00.000Z",
			},
		};
		await emitSse(attachmentEvent);

		expect(cardHandler).toHaveBeenCalledWith(attachmentEvent);
		await advanceRefreshDebounce();
		expect(mockGetBoard).toHaveBeenCalled();
	});

	it("attachment.removed fans out to card subscribers and schedules board refresh", async () => {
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

		const attachmentEvent = {
			type: "attachment.removed",
			actor: testActor,
			cardId: 42,
			payload: {
				attachmentId: 9,
				mimeType: "image/png",
				createdAt: "2026-09-05T10:00:00.000Z",
			},
		};
		await emitSse(attachmentEvent);

		expect(cardHandler).toHaveBeenCalledWith(attachmentEvent);
		await advanceRefreshDebounce();
		expect(mockGetBoard).toHaveBeenCalled();
	});
});
