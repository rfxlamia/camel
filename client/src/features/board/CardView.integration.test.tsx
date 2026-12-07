// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PresenceProvider } from "../../shared/PresenceContext";
import { ToastProvider } from "../../shared/ToastContext";
import { WorkspaceProvider } from "../../shared/WorkspaceContext";
import type { User } from "../../types";
import { BoardProvider, useBoard } from "./BoardContext";
import { CardBody } from "./CardView";

const mockGetBoard = vi.fn();
const mockUpdateCard = vi.fn();
const mockGetWorkspaces = vi.fn();
const mockGetMetrics = vi.fn();
const mockGetActivity = vi.fn();
const mockGetSettings = vi.fn();
const mockHeartbeat = vi.fn();
const mockGetPresence = vi.fn();

vi.mock("../../api", () => ({
	api: {
		getBoard: (...args: unknown[]) => mockGetBoard(...args),
		updateCard: (...args: unknown[]) => mockUpdateCard(...args),
		getWorkspaces: (...args: unknown[]) => mockGetWorkspaces(...args),
		getMetrics: (...args: unknown[]) => mockGetMetrics(...args),
		getActivity: (...args: unknown[]) => mockGetActivity(...args),
		getSettings: (...args: unknown[]) => mockGetSettings(...args),
		heartbeat: (...args: unknown[]) => mockHeartbeat(...args),
		getPresence: (...args: unknown[]) => mockGetPresence(...args),
		ticketIntake: {
			getConfig: vi.fn().mockResolvedValue({ enabled: false }),
		},
		focus: {
			getConfig: vi.fn().mockResolvedValue({ enabled: false }),
		},
	},
	ApiError: class ApiError extends Error {
		status: number;
		constructor(message: string, status = 0) {
			super(message);
			this.status = status;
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

function serverBoardWithAttachments() {
	const workspaceId = 7;
	const cardId = 42;
	const makeServerAttachment = (id: number, label: "A" | "B" | "C") => ({
		id,
		thumbnailUrl: `/api/workspaces/${workspaceId}/cards/${cardId}/attachments/${id}/thumbnail-${label}`,
		originalUrl: `/api/workspaces/${workspaceId}/cards/${cardId}/attachments/${id}/original-${label}`,
		downloadUrl: `/api/workspaces/${workspaceId}/cards/${cardId}/attachments/${id}/original/download-${label}`,
		mimeType: "image/png",
		createdAt: `2026-09-05T10:0${id}:00.000Z`,
	});

	return {
		columns: [
			{
				id: 1,
				title: "Todo",
				position: 1,
				wipLimit: null,
				policy: "",
				isDone: false,
				isSignable: false,
				signableAssigneeId: null,
				color: null,
				cards: [
					{
						id: cardId,
						key: "WS-42",
						columnId: 1,
						title: "Hydrated cover card",
						description: "",
						position: 1,
						version: 1,
						createdAt: "2026-09-05T09:00:00.000Z",
						updatedAt: "2026-09-05T09:00:00.000Z",
						startedAt: null,
						doneAt: null,
						dueDate: null,
						assignees: [],
						attachments: [
							makeServerAttachment(1, "A"),
							makeServerAttachment(2, "B"),
							makeServerAttachment(3, "C"),
						],
					},
				],
			},
		],
	};
}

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
	mockGetBoard.mockResolvedValue(serverBoardWithAttachments());
	mockGetMetrics.mockResolvedValue(null);
	mockGetActivity.mockResolvedValue({ events: [] });
	mockGetSettings.mockResolvedValue({ settings: {} });
	mockHeartbeat.mockResolvedValue({ ok: true });
	mockGetPresence.mockResolvedValue({ users: [] });
}

function HydratedCardBodyProbe({
	saveTaxonomy = false,
}: {
	saveTaxonomy?: boolean;
}) {
	const { columns, saveCard } = useBoard();
	const card = columns?.[0]?.cards[0];
	if (!card) {
		return <span data-testid="board-loading">loading</span>;
	}
	return (
		<>
			<CardBody card={card} />
			{saveTaxonomy && (
				<button
					type="button"
					onClick={() => void saveCard(card.id, { projectId: 12, phaseId: 17 })}
				>
					Save project and phase
				</button>
			)}
		</>
	);
}

async function renderHydratedBoard(saveTaxonomy = false) {
	await act(async () => {
		render(
			<ToastProvider>
				<WorkspaceProvider user={testUser} onSignedOut={vi.fn()}>
					<PresenceProvider>
						<BoardProvider>
							<HydratedCardBodyProbe saveTaxonomy={saveTaxonomy} />
						</BoardProvider>
					</PresenceProvider>
				</WorkspaceProvider>
			</ToastProvider>,
		);
	});
	await waitFor(() => expect(mockGetBoard).toHaveBeenCalled());
	await waitFor(() => expect(screen.queryByTestId("board-loading")).toBeNull());
}

describe("CardBody with hydrated board data", () => {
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

	it("renders the server-ordered cover from a hydrated board response", async () => {
		const board = serverBoardWithAttachments();
		const coverUrl = board.columns[0].cards[0].attachments[0].thumbnailUrl;

		await renderHydratedBoard();

		const cover = screen.getByRole("img", {
			name: "Attachment preview for Hydrated cover card",
		});
		expect(cover.getAttribute("src")).toBe(coverUrl);
		expect(screen.getByText("+2")).toBeTruthy();
		expect(screen.getByLabelText("2 more attachments")).toBeTruthy();
		expect(screen.getByText("Hydrated cover card")).toBeTruthy();
	});

	it("shows project and phase names after a card save refreshes the board", async () => {
		const board = serverBoardWithAttachments();
		const column = board.columns[0];
		const savedCard = {
			...column.cards[0],
			projectId: 12,
			projectName: "Project A1",
			phaseId: 17,
			phaseName: "Phase 1",
		};
		mockUpdateCard.mockImplementationOnce(async () => {
			mockGetBoard.mockResolvedValue({
				columns: [{ ...column, cards: [savedCard] }],
			});
			return savedCard;
		});
		await renderHydratedBoard(true);
		expect(screen.queryByText("Project A1")).toBeNull();

		await act(async () => {
			screen.getByRole("button", { name: "Save project and phase" }).click();
		});

		expect(mockUpdateCard).toHaveBeenCalledWith(7, 42, {
			projectId: 12,
			phaseId: 17,
			version: 1,
		});
		expect(await screen.findByText("Project A1")).toBeTruthy();
		expect(screen.getByText("Phase 1")).toBeTruthy();
	});
});
