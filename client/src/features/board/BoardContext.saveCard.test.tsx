// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { User } from "../../types";

const mockGetBoard = vi.fn();
const mockGetWorkspaces = vi.fn();
const mockGetMetrics = vi.fn();
const mockGetActivity = vi.fn();
const mockGetSettings = vi.fn();
const mockHeartbeat = vi.fn();
const mockGetPresence = vi.fn();
const mockUpdateCard = vi.fn();

vi.mock("../../api", () => ({
	api: {
		getBoard: (...a: unknown[]) => mockGetBoard(...a),
		getWorkspaces: (...a: unknown[]) => mockGetWorkspaces(...a),
		getMetrics: (...a: unknown[]) => mockGetMetrics(...a),
		getActivity: (...a: unknown[]) => mockGetActivity(...a),
		getSettings: (...a: unknown[]) => mockGetSettings(...a),
		heartbeat: (...a: unknown[]) => mockHeartbeat(...a),
		getPresence: (...a: unknown[]) => mockGetPresence(...a),
		updateCard: (...a: unknown[]) => mockUpdateCard(...a),
		ticketIntake: {
			getConfig: vi.fn().mockResolvedValue({ enabled: false }),
		},
		focus: {
			getConfig: vi.fn().mockResolvedValue({ enabled: false }),
		},
	},
	ApiError: class ApiError extends Error {
		status: number;
		code?: string;
		constructor(message: string, status = 0, code?: string) {
			super(message);
			this.status = status;
			this.code = code;
		}
	},
}));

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

class MockEventSource {
	static instances: MockEventSource[] = [];
	url: string;
	onopen: (() => void) | null = null;
	onmessage: ((event: { data: string }) => void) | null = null;
	close = vi.fn();
	constructor(url: string) {
		this.url = url;
		MockEventSource.instances.push(this);
	}
}
vi.stubGlobal("EventSource", MockEventSource);

const testUser: User = {
	id: 1,
	username: "alice",
	displayName: "Alice",
	emailVerified: true,
	needsUsername: false,
};

function setupApiMocks() {
	mockGetWorkspaces.mockResolvedValue({
		workspaces: [
			{
				id: 7,
				name: "Workspace A",
				role: "member",
				isPersonal: false,
				memberCount: 2,
			},
		],
		invites: [],
	});
	mockGetBoard.mockResolvedValue({ columns: [] });
	mockGetMetrics.mockResolvedValue(null);
	mockGetActivity.mockResolvedValue({ events: [] });
	mockGetSettings.mockResolvedValue({ settings: {} });
	mockHeartbeat.mockResolvedValue({ ok: true });
	mockGetPresence.mockResolvedValue({ users: [] });
}

import { ApiError } from "../../api";
import {
	newestCardVersion,
	noteCardWrite,
	resetCardVersions,
} from "../../shared/cardVersionRegistry";
import { PresenceProvider } from "../../shared/PresenceContext";
import { ToastProvider, useToastState } from "../../shared/ToastContext";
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

describe("BoardContext saveCard errors (#266)", () => {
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

	async function saveWith(error: unknown) {
		mockUpdateCard.mockRejectedValue(error);
		let save: ReturnType<typeof useBoard>["saveCard"] | null = null;
		function Probe() {
			save = useBoard().saveCard;
			const toast = useToastState();
			return toast ? <p>{toast.message}</p> : null;
		}
		await renderBoard(<Probe />);
		let result: unknown;
		await act(async () => {
			result = await save?.(42, { dueDate: "2026-12-01" });
		});
		return result;
	}

	it("shows the server's reason for a 400 instead of a connection error", async () => {
		const result = await saveWith(
			new ApiError("start date must not be after due date", 400),
		);
		expect(result).toBe("error");
		expect(
			await screen.findByText("start date must not be after due date"),
		).toBeTruthy();
		expect(screen.queryByText(/check your connection/i)).toBeNull();
	});

	it("refreshes and says so when a teammate saved first (409)", async () => {
		const result = await saveWith(
			new ApiError("stale", 409, "version_conflict"),
		);
		expect(result).toBe("conflict");
		expect(
			await screen.findByText(/Someone else updated this card first/),
		).toBeTruthy();
	});

	it("keeps the connection message for other failures", async () => {
		await saveWith(new ApiError("boom", 500));
		expect(await screen.findByText(/check your connection/i)).toBeTruthy();
	});
});

describe("BoardContext saveCard version (#271)", () => {
	beforeEach(() => {
		localStorage.clear();
		MockEventSource.instances = [];
		setupApiMocks();
		resetCardVersions();
	});

	afterEach(() => {
		cleanup();
		localStorage.clear();
		vi.clearAllMocks();
		resetCardVersions();
	});

	async function renderSave() {
		let save: ReturnType<typeof useBoard>["saveCard"] | null = null;
		function Probe() {
			save = useBoard().saveCard;
			return null;
		}
		await renderBoard(<Probe />);
		return (patch: Parameters<ReturnType<typeof useBoard>["saveCard"]>[1]) =>
			act(async () => {
				await save?.(42, patch);
			});
	}

	it("sends the version this client's own later write produced", async () => {
		mockUpdateCard.mockResolvedValue({ id: 42, version: 8 });
		// A checklist toggle went 6 → 7 before the board refreshed.
		noteCardWrite(42, 6, 7);
		const save = await renderSave();
		await save({ dueDate: "2026-12-01", version: 6 });
		expect(mockUpdateCard.mock.calls[0][2].version).toBe(7);
	});

	it("keeps a stale panel draft's version, so a teammate's change still conflicts", async () => {
		mockUpdateCard.mockResolvedValue({ id: 42, version: 8 });
		// Panel loaded at 5, a teammate made 6, our checklist write went 6 → 7.
		noteCardWrite(42, 6, 7);
		const save = await renderSave();
		await save({ description: "draft", version: 5 });
		expect(mockUpdateCard.mock.calls[0][2].version).toBe(5);
	});

	it("forwards a start date to the API", async () => {
		mockUpdateCard.mockResolvedValue({ id: 42, version: 8 });
		const save = await renderSave();
		await save({ startDate: "2026-12-08", dueDate: "2026-12-10", version: 7 });
		expect(mockUpdateCard.mock.calls[0][2]).toMatchObject({
			startDate: "2026-12-08",
			dueDate: "2026-12-10",
		});
	});

	it("records the version a successful save returns", async () => {
		mockUpdateCard.mockResolvedValue({ id: 42, version: 8 });
		const save = await renderSave();
		await save({ dueDate: "2026-12-01", version: 7 });
		expect(newestCardVersion(42, 7)).toBe(8);
	});

	it("does not raise the version on a conflict", async () => {
		mockUpdateCard.mockRejectedValue(
			new ApiError("stale", 409, "version_conflict"),
		);
		const save = await renderSave();
		await save({ dueDate: "2026-12-01", version: 7 });
		expect(newestCardVersion(42, 7)).toBe(7);
	});
});
