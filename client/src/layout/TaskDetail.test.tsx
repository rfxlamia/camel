import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const {
	mockGetTrackerItem,
	mockUpdateTrackerItem,
	mockGetTrackerChangelog,
	mockListVocabularies,
	mockListTrackerProjects,
	mockGetWorkspaceMembers,
	mockNavigate,
	mockUseBoard,
	mockUseWorkspace,
	mockShowToast,
	mockUpdateCard,
	mockListWorkItems,
	mockListSubtasks,
	mockListDependencies,
	mockCreateDependency,
	mockListEpics,
	mockListSprints,
	mockMoveTask,
	mockGetEstimate,
	mockSavePart,
	route,
} = vi.hoisted(() => ({
	mockGetTrackerItem: vi.fn(),
	mockUpdateTrackerItem: vi.fn(),
	mockGetTrackerChangelog: vi.fn(),
	mockListVocabularies: vi.fn(),
	mockListTrackerProjects: vi.fn(),
	mockGetWorkspaceMembers: vi.fn(),
	mockNavigate: vi.fn(),
	mockUseBoard: vi.fn(),
	mockUseWorkspace: vi.fn(),
	mockShowToast: vi.fn(),
	mockUpdateCard: vi.fn(),
	mockListWorkItems: vi.fn(),
	mockListSubtasks: vi.fn(),
	mockListDependencies: vi.fn(),
	mockCreateDependency: vi.fn(),
	mockListEpics: vi.fn(),
	mockListSprints: vi.fn(),
	mockMoveTask: vi.fn(),
	mockGetEstimate: vi.fn(),
	mockSavePart: vi.fn(),
	route: { key: "CA-42" },
}));

vi.mock("../api", () => ({
	api: {
		listWorkItems: (...a: unknown[]) => mockListWorkItems(...a),
		listSubtasks: (...a: unknown[]) => mockListSubtasks(...a),
		listTrackerDependencies: (...a: unknown[]) => mockListDependencies(...a),
		createTrackerDependency: (...a: unknown[]) => mockCreateDependency(...a),
		listTrackerEpics: (...a: unknown[]) => mockListEpics(...a),
		listTrackerSprints: (...a: unknown[]) => mockListSprints(...a),
		moveTaskInSprint: (...a: unknown[]) => mockMoveTask(...a),
		getItemEstimate: (...a: unknown[]) => mockGetEstimate(...a),
		saveEstimatePart: (...a: unknown[]) => mockSavePart(...a),
		getWorkItem: (...a: unknown[]) => mockGetTrackerItem(...a),
		getTrackerItem: (...a: unknown[]) => mockGetTrackerItem(...a),
		updateWorkItem: (...a: unknown[]) => mockUpdateTrackerItem(...a),
		updateTrackerItem: (...a: unknown[]) => mockUpdateTrackerItem(...a),
		updateCard: (...a: unknown[]) => mockUpdateCard(...a),
		getWorkItemChangelog: (...a: unknown[]) => mockGetTrackerChangelog(...a),
		getTrackerChangelog: (...a: unknown[]) => mockGetTrackerChangelog(...a),
		listTrackerVocabularies: (...a: unknown[]) => mockListVocabularies(...a),
		listTrackerProjects: (...a: unknown[]) => mockListTrackerProjects(...a),
		getWorkspaceMembers: (...a: unknown[]) => mockGetWorkspaceMembers(...a),
	},
	ApiError: class ApiError extends Error {
		status: number;
		code?: string;
		constructor(message: string, status: number, code?: string) {
			super(message);
			this.status = status;
			this.code = code;
		}
	},
}));

vi.mock("../features/board", () => ({
	SubtaskCardSections: (props: {
		workspaceId: number;
		cardId: number;
		children?: React.ReactNode;
	}) => (
		<>
			<label>
				{`Sections of ${props.workspaceId}/${props.cardId}`}
				<input />
			</label>
			{props.children}
		</>
	),
	useBoard: () => mockUseBoard(),
}));

vi.mock("../features/starred", () => ({
	StarButton: ({ label }: { label: string }) => (
		<button type="button">Star {label}</button>
	),
}));

vi.mock("../shared/WorkspaceContext", () => ({
	useWorkspace: () => mockUseWorkspace(),
}));

vi.mock("../shared/ToastContext", () => ({
	useShowToast: () => mockShowToast,
}));

vi.mock("react-router", () => ({
	Link: ({ to, ...rest }: { to: string }) => <a href={to} {...rest} />,
	useNavigate: () => mockNavigate,
	useLocation: () => ({
		pathname: "/projects/1",
		search: `?task=${route.key}`,
		state: null,
	}),
	useBlocker: () => ({ state: "unblocked" }),
}));

import { ApiError } from "../api";
import { CardEditingContext } from "../shared/cardEditingContext";
import {
	isOwnCardVersion,
	noteCardWrite,
	resetCardVersions,
} from "../shared/cardVersionRegistry";
import { makeEpic, makeSprint } from "../shared/trackerFixtures.test-support";
import type { TrackerPhase, TrackerProject, WorkItem } from "../types";
import TaskDetail from "./TaskDetail";

const mockClose = vi.fn();
const mockRenamed = vi.fn();
const mockStay = vi.fn();
const Detail = () => (
	<TaskDetail
		key={route.key}
		taskKey={route.key}
		actionsSlot={document.body}
		onClose={mockClose}
		onStay={mockStay}
		onRenamed={mockRenamed}
	/>
);

const persiapan: TrackerPhase = {
	id: 9,
	projectId: 1,
	name: "Persiapan",
	subtitle: "",
	startDate: null,
	endDate: null,
	position: 1024,
	version: 1,
	createdAt: "2026-08-01T00:00:00Z",
	updatedAt: "2026-08-01T00:00:00Z",
};

const projectA: TrackerProject = {
	id: 1,
	name: "Rilis v2",
	startDate: null,
	endDate: null,
	position: 1024,
	version: 1,
	phases: [persiapan],
	createdAt: "2026-08-01T00:00:00Z",
	updatedAt: "2026-08-01T00:00:00Z",
};

const projectB: TrackerProject = {
	id: 2,
	name: "Rilis v3",
	startDate: null,
	endDate: null,
	position: 2048,
	version: 1,
	phases: [],
	createdAt: "2026-08-01T00:00:00Z",
	updatedAt: "2026-08-01T00:00:00Z",
};

const backlog = {
	id: 1,
	kind: "status" as const,
	name: "Backlog",
	position: 1000,
	colour: "oklch(0.7 0.1 200)",
};
const inProgress = {
	id: 2,
	kind: "status" as const,
	name: "In Progress",
	position: 2000,
	colour: "oklch(0.7 0.1 90)",
};
const bugLabel = {
	id: 3,
	kind: "label" as const,
	name: "Bug",
	position: 1000,
	colour: "oklch(0.7 0.1 15)",
};
const featureLabel = {
	id: 4,
	kind: "label" as const,
	name: "Feature",
	position: 2000,
	colour: "oklch(0.7 0.1 280)",
};

const item = {
	id: 42,
	key: "CK-42",
	title: "Workspace Rename",
	description: "details",
	source: "tracker" as const,
	status: backlog,
	priority: null,
	labels: [],
	assignees: [],
	version: 1,
	createdAt: "2026-07-04T00:00:00Z",
	updatedAt: "2026-07-04T00:00:00Z",
};

beforeEach(() => {
	route.key = "CA-42";
	mockListWorkItems.mockResolvedValue([]);
	mockListSubtasks.mockResolvedValue([]);
	mockListDependencies.mockResolvedValue({ dependencies: [] });
	mockListEpics.mockResolvedValue({ epics: [] });
	mockGetTrackerItem.mockReset();
	mockUpdateTrackerItem.mockReset();
	mockListTrackerProjects.mockResolvedValue([projectA, projectB]);
	mockGetTrackerItem.mockResolvedValue(item);
	mockGetTrackerChangelog.mockResolvedValue({
		events: [
			{
				id: 1,
				eventType: "tracker_item_created",
				trackerItemId: 42,
				title: "Workspace Rename",
				actor: { username: "alice", displayName: "Alice" },
				createdAt: "2026-07-04T00:00:00Z",
			},
			{
				id: 2,
				eventType: "tracker_item_updated",
				trackerItemId: 42,
				title: "Workspace Rename",
				actor: { username: "alice", displayName: "Alice" },
				payload: { title: "Workspace Rename", changed: ["status", "title"] },
				createdAt: "2026-07-05T00:00:00Z",
			},
			{
				id: 3,
				eventType: "tracker_item_updated",
				trackerItemId: 42,
				title: null,
				actor: { username: "alice", displayName: "Alice" },
				payload: { field: "status", from: "Backlog", to: "In Progress" },
				createdAt: "2026-07-06T00:00:00Z",
			},
		],
	});
	mockUpdateTrackerItem.mockResolvedValue({ ...item, version: 2 });
	mockListVocabularies.mockImplementation((_ws: number, kind: string) =>
		Promise.resolve(
			kind === "status"
				? [backlog, inProgress]
				: kind === "label"
					? [bugLabel, featureLabel]
					: [],
		),
	);
	mockGetWorkspaceMembers.mockResolvedValue({ members: [] });
	mockUseWorkspace.mockReturnValue({
		activeWorkspaceId: 7,
	});
	mockUseBoard.mockReturnValue({
		refreshTrackerList: vi.fn(),
		subscribeTrackerEvents: vi.fn(() => () => {}),
		subscribeCardEvents: vi.fn(() => () => {}),
	});
});

afterEach(() => {
	cleanup();
	resetCardVersions();
	vi.clearAllMocks();
});

describe("TaskDetail", () => {
	it("loads item by key and renders changelog", async () => {
		render(<Detail />);
		await waitFor(() =>
			expect(screen.getByDisplayValue("Workspace Rename")).toBeTruthy(),
		);
		expect(screen.getByText(/created this item/i)).toBeTruthy();
		expect(screen.getByText(/changed the status and the title/i)).toBeTruthy();
		expect(
			screen.getByText(/changed the status from Backlog to In Progress/i),
		).toBeTruthy();
		expect(mockGetTrackerItem).toHaveBeenCalledWith(7, "CA-42");
	});

	it("commits a status pick straight away with the current version", async () => {
		mockUpdateTrackerItem.mockResolvedValue({
			...item,
			status: inProgress,
			version: 2,
		});
		render(<Detail />);
		await waitFor(() => screen.getByDisplayValue("Workspace Rename"));
		await waitFor(() =>
			expect(screen.getByRole("button", { name: /backlog/i })).toBeTruthy(),
		);
		fireEvent.click(screen.getByRole("button", { name: /backlog/i }));
		fireEvent.click(screen.getByRole("option", { name: /in progress/i }));
		await waitFor(() =>
			expect(mockUpdateTrackerItem).toHaveBeenCalledWith(7, "CK-42", {
				statusId: 2,
				version: 1,
			}),
		);

		// The pick moved the server version on; a following title save must
		// carry the new one or it would conflict with the page's own write.
		fireEvent.change(screen.getByDisplayValue("Workspace Rename"), {
			target: { value: "Renamed" },
		});
		fireEvent.click(screen.getByRole("button", { name: /save/i }));
		await waitFor(() =>
			expect(mockUpdateTrackerItem).toHaveBeenLastCalledWith(7, "CK-42", {
				title: "Renamed",
				description: "details",
				version: 2,
			}),
		);
	});

	it("shows a Subtask's checklist, images and comments, and no star (#476)", async () => {
		const write = vi.fn().mockResolvedValue(undefined);
		const page = (
			<CardEditingContext.Provider
				value={{ scope: "7", workspaceId: 7, selfId: 1, editors: [], write }}
			>
				<Detail />
			</CardEditingContext.Provider>
		);
		mockGetTrackerItem.mockResolvedValue({
			...item,
			source: "board",
			parent: { id: 2, key: "CA-2", title: "Dark mode" },
		});
		render(page);
		const field = await screen.findByLabelText("Sections of 7/42");
		expect(screen.queryByRole("button", { name: /star/i })).toBeNull();
		act(() => field.focus());
		fireEvent.input(field, { target: { value: "Mobile" } });
		await act(async () => {});
		expect(write).not.toHaveBeenCalled();
		cleanup();

		mockGetTrackerItem.mockResolvedValue({ ...item, source: "board" });
		render(page);
		expect(await screen.findByRole("button", { name: /star/i })).toBeTruthy();
		// A Task with a column has them too (#600).
		expect(screen.getByLabelText("Sections of 7/42")).toBeTruthy();
	});

	it.each([
		{ by: "this member", sent: 1, sends: 2 },
		{ by: "this member after a teammate's change", sent: 2, sends: 1 },
	])("saves after a checklist write by $by", async ({ sent, sends }) => {
		mockUpdateTrackerItem.mockImplementation((_ws, _key, patch) =>
			Promise.resolve({ ...item, ...patch, version: patch.version + 1 }),
		);
		render(<Detail />);
		await screen.findByDisplayValue("Workspace Rename");
		noteCardWrite(item.id, sent, sent + 1);
		fireEvent.click(await screen.findByRole("button", { name: /backlog/i }));
		fireEvent.click(screen.getByRole("option", { name: /in progress/i }));
		await waitFor(() =>
			expect(mockUpdateTrackerItem).toHaveBeenLastCalledWith(7, "CK-42", {
				statusId: 2,
				version: sends,
			}),
		);
		cleanup();

		resetCardVersions();
		render(<Detail />);
		const title = await screen.findByDisplayValue("Workspace Rename");
		noteCardWrite(item.id, sent, sent + 1);
		fireEvent.change(title, { target: { value: "Renamed" } });
		fireEvent.click(screen.getByRole("button", { name: /save/i }));
		await waitFor(() =>
			expect(mockUpdateTrackerItem).toHaveBeenLastCalledWith(
				7,
				"CK-42",
				expect.objectContaining({ title: "Renamed", version: sends }),
			),
		);
		// The checklist finds the page's own write, so it does not conflict.
		await waitFor(() =>
			expect(isOwnCardVersion(item.id, sends + 1)).toBe(true),
		);
	});

	it("keeps an unsaved title through a background refresh", async () => {
		let sseHandler:
			| ((e: { type: string; trackerItemId?: number }) => void)
			| undefined;
		mockUseWorkspace.mockReturnValue({
			activeWorkspaceId: 7,
		});
		mockUseBoard.mockReturnValue({
			refreshTrackerList: vi.fn(),
			subscribeTrackerEvents: (cb: typeof sseHandler) => {
				sseHandler = cb;
				return () => {};
			},
		});
		render(<Detail />);
		await waitFor(() => screen.getByDisplayValue("Workspace Rename"));
		fireEvent.change(screen.getByDisplayValue("Workspace Rename"), {
			target: { value: "Half-typed draft" },
		});
		mockGetTrackerItem.mockResolvedValueOnce({ ...item, version: 5 });
		sseHandler?.({ type: "tracker.updated", trackerItemId: 42 });
		await waitFor(() => expect(mockGetTrackerItem).toHaveBeenCalledTimes(2));
		expect(screen.getByDisplayValue("Half-typed draft")).toBeTruthy();
	});

	it("does not overwrite a teammate's change of the drafted field unseen", async () => {
		let onCard: ((e: { type: string; cardId: number }) => void) | undefined;
		mockUseBoard.mockReturnValue({
			refreshTrackerList: vi.fn(),
			subscribeTrackerEvents: () => () => {},
			subscribeCardEvents: (cb: typeof onCard) => {
				onCard = cb;
				return () => {};
			},
		});
		const board = { ...item, source: "board" as const };
		mockGetTrackerItem.mockResolvedValue(board);
		render(<Detail />);
		const draft = await screen.findByDisplayValue("details");
		fireEvent.change(draft, { target: { value: "my text" } });
		const reload = async (next: object) => {
			const loads = mockGetTrackerItem.mock.calls.length;
			mockGetTrackerItem.mockResolvedValue({ ...board, ...next });
			await act(async () => onCard?.({ type: "card.updated", cardId: 42 }));
			await waitFor(() =>
				expect(mockGetTrackerItem.mock.calls.length).toBeGreaterThan(loads),
			);
		};
		// Another field: the draft can still be saved on top of it.
		await reload({ version: 2, status: inProgress });
		// The drafted field, and then another field again.
		await reload({ version: 3, status: inProgress, description: "theirs" });
		await reload({ version: 4, status: backlog, description: "theirs" });

		mockUpdateTrackerItem.mockRejectedValueOnce(
			new ApiError("stale", 409, "version_conflict"),
		);
		fireEvent.click(screen.getByRole("button", { name: /save/i }));
		await waitFor(() => expect(mockShowToast).toHaveBeenCalled());
		expect(mockUpdateTrackerItem.mock.calls[0][2]).toMatchObject({
			version: 2,
		});
		expect(screen.getByDisplayValue("my text")).toBeTruthy();

		// Told about it, the member can save on purpose.
		mockUpdateTrackerItem.mockResolvedValueOnce({ ...board, version: 5 });
		fireEvent.click(await screen.findByRole("button", { name: /save/i }));
		await waitFor(() => expect(mockUpdateTrackerItem).toHaveBeenCalledTimes(2));
		expect(mockUpdateTrackerItem.mock.calls[1][2]).toMatchObject({
			description: "my text",
			version: 4,
		});
	});

	it("reports a conflict once when only the reload shows the change", async () => {
		const board = { ...item, source: "board" as const };
		mockGetTrackerItem.mockResolvedValue(board);
		render(<Detail />);
		fireEvent.change(await screen.findByDisplayValue("details"), {
			target: { value: "my text" },
		});
		mockGetTrackerItem.mockResolvedValue({
			...board,
			version: 2,
			description: "theirs",
		});
		mockUpdateTrackerItem.mockRejectedValueOnce(
			new ApiError("stale", 409, "version_conflict"),
		);
		fireEvent.click(screen.getByRole("button", { name: /save/i }));
		await waitFor(() => expect(mockShowToast).toHaveBeenCalled());
		await act(async () => {});
		mockUpdateTrackerItem.mockResolvedValueOnce({ ...board, version: 3 });
		fireEvent.click(screen.getByRole("button", { name: /save/i }));
		await waitFor(() => expect(mockUpdateTrackerItem).toHaveBeenCalledTimes(2));
		expect(mockUpdateTrackerItem.mock.calls[1][2]).toMatchObject({
			description: "my text",
			version: 2,
		});
	});

	it("redirects to canonical key when API returns stale prefix", async () => {
		mockGetTrackerItem.mockResolvedValueOnce({
			...item,
			key: "CK-42",
			canonicalKey: "CK-42",
			redirectFrom: "CA-42",
		});
		render(<Detail />);
		await waitFor(() => expect(mockRenamed).toHaveBeenCalledWith("CK-42"));
	});

	it("shows conflict toast on 409 save mirroring cards", async () => {
		mockUpdateTrackerItem.mockRejectedValueOnce(
			new ApiError("conflict", 409, "version_conflict"),
		);
		render(<Detail />);
		await waitFor(() => screen.getByDisplayValue("Workspace Rename"));
		fireEvent.change(screen.getByDisplayValue("Workspace Rename"), {
			target: { value: "Renamed" },
		});
		fireEvent.click(screen.getByRole("button", { name: /save/i }));
		await waitFor(() =>
			expect(mockShowToast).toHaveBeenCalledWith(
				"Someone else updated this tracker item first — refreshed.",
				"warning",
			),
		);
	});

	it("refetches item on tracker.updated SSE", async () => {
		let sseHandler:
			| ((e: {
					type: string;
					payload?: unknown;
					trackerItemId?: number;
			  }) => void)
			| undefined;
		mockGetTrackerItem.mockResolvedValueOnce(item).mockResolvedValueOnce({
			...item,
			title: "Live title",
			version: 3,
		});
		mockUseWorkspace.mockReturnValue({
			activeWorkspaceId: 7,
		});
		mockUseBoard.mockReturnValue({
			refreshTrackerList: vi.fn(),
			subscribeTrackerEvents: (cb: typeof sseHandler) => {
				sseHandler = cb;
				return () => {};
			},
		});
		render(<Detail />);
		await waitFor(() => screen.getByDisplayValue("Workspace Rename"));
		sseHandler?.({ type: "tracker.updated", trackerItemId: 42 });
		await waitFor(() =>
			expect(screen.getByDisplayValue("Live title")).toBeTruthy(),
		);
		expect(mockGetTrackerItem).toHaveBeenCalledTimes(2);
	});

	it("removes item from list context on tracker.deleted SSE", async () => {
		const refreshTrackerList = vi.fn();
		let sseHandler:
			| ((e: { type: string; payload?: unknown }) => void)
			| undefined;
		mockUseWorkspace.mockReturnValue({
			activeWorkspaceId: 7,
		});
		mockUseBoard.mockReturnValue({
			refreshTrackerList,
			subscribeTrackerEvents: (cb: typeof sseHandler) => {
				sseHandler = cb;
				return () => {};
			},
		});
		render(<Detail />);
		await waitFor(() => screen.getByDisplayValue("Workspace Rename"));
		sseHandler?.({ type: "tracker.deleted", payload: { key: "CK-42" } });
		await waitFor(() => expect(mockClose).toHaveBeenCalled());
		expect(refreshTrackerList).toHaveBeenCalled();
	});

	it("queues rapid assignee toggles against the latest assignee list", async () => {
		const alice = {
			userId: 10,
			username: "alice",
			displayName: "Alice",
			role: "member" as const,
		};
		const bob = {
			userId: 11,
			username: "bob",
			displayName: "Bob",
			role: "member" as const,
		};
		mockGetWorkspaceMembers.mockResolvedValue({ members: [alice, bob] });
		let resolveFirst: (value: WorkItem) => void = () => {};
		mockUpdateTrackerItem
			.mockImplementationOnce(
				() =>
					new Promise((resolve) => {
						resolveFirst = resolve;
					}),
			)
			.mockResolvedValueOnce({
				...item,
				assignees: [
					{ id: 10, username: "alice", displayName: "Alice" },
					{ id: 11, username: "bob", displayName: "Bob" },
				],
				version: 3,
			});
		render(<Detail />);
		await waitFor(() => screen.getByDisplayValue("Workspace Rename"));
		await waitFor(() =>
			expect(screen.getByRole("button", { name: /assignee/i })).toBeTruthy(),
		);
		fireEvent.click(screen.getByRole("button", { name: /assignee/i }));
		fireEvent.click(screen.getByRole("option", { name: /alice/i }));
		fireEvent.click(screen.getByRole("option", { name: /bob/i }));
		await waitFor(() =>
			expect(mockUpdateTrackerItem).toHaveBeenCalledWith(7, "CK-42", {
				assigneeIds: [10],
				version: 1,
			}),
		);
		resolveFirst({
			...item,
			assignees: [{ id: 10, username: "alice", displayName: "Alice" }],
			version: 2,
		});
		await waitFor(() =>
			expect(mockUpdateTrackerItem).toHaveBeenLastCalledWith(7, "CK-42", {
				assigneeIds: [10, 11],
				version: 2,
			}),
		);
	});

	it("serialises a title save behind an in-flight property pick", async () => {
		let resolveStatus: (value: typeof item) => void = () => {};
		mockUpdateTrackerItem
			.mockImplementationOnce(
				() =>
					new Promise((resolve) => {
						resolveStatus = resolve;
					}),
			)
			.mockResolvedValueOnce({ ...item, title: "Renamed", version: 3 });
		render(<Detail />);
		await waitFor(() => screen.getByDisplayValue("Workspace Rename"));
		await waitFor(() =>
			expect(screen.getByRole("button", { name: /backlog/i })).toBeTruthy(),
		);
		fireEvent.click(screen.getByRole("button", { name: /backlog/i }));
		fireEvent.click(screen.getByRole("option", { name: /in progress/i }));
		fireEvent.change(screen.getByDisplayValue("Workspace Rename"), {
			target: { value: "Renamed" },
		});
		fireEvent.click(screen.getByRole("button", { name: /save/i }));
		await waitFor(() => expect(mockUpdateTrackerItem).toHaveBeenCalledTimes(1));
		resolveStatus({ ...item, status: inProgress, version: 2 });
		await waitFor(() =>
			expect(mockUpdateTrackerItem).toHaveBeenLastCalledWith(7, "CK-42", {
				title: "Renamed",
				description: "details",
				version: 2,
			}),
		);
	});

	it("ignores stale loadItem responses when a newer refresh finishes first", async () => {
		let resolveStale: (value: typeof item) => void = () => {};
		let resolveFresh: (value: typeof item) => void = () => {};
		mockGetTrackerItem
			.mockResolvedValueOnce(item)
			.mockImplementationOnce(
				() =>
					new Promise((resolve) => {
						resolveStale = resolve;
					}),
			)
			.mockImplementationOnce(
				() =>
					new Promise((resolve) => {
						resolveFresh = resolve;
					}),
			);
		let sseHandler:
			| ((e: { type: string; trackerItemId?: number }) => void)
			| undefined;
		mockUseWorkspace.mockReturnValue({
			activeWorkspaceId: 7,
		});
		mockUseBoard.mockReturnValue({
			refreshTrackerList: vi.fn(),
			subscribeTrackerEvents: (cb: typeof sseHandler) => {
				sseHandler = cb;
				return () => {};
			},
		});
		render(<Detail />);
		await waitFor(() => screen.getByDisplayValue("Workspace Rename"));
		const handler = await waitFor(() => {
			if (!sseHandler) throw new Error("Waiting for tracker subscription");
			return sseHandler;
		});
		act(() => {
			handler({ type: "tracker.updated", trackerItemId: 42 });
			handler({ type: "tracker.updated", trackerItemId: 42 });
		});
		expect(mockGetTrackerItem).toHaveBeenCalledTimes(3);
		await act(async () => {
			resolveFresh({ ...item, title: "Fresh title", version: 4 });
			resolveStale({ ...item, title: "Stale title", version: 3 });
		});
		await waitFor(() =>
			expect(screen.getByDisplayValue("Fresh title")).toBeTruthy(),
		);
		expect(screen.queryByDisplayValue("Stale title")).toBeNull();
	});

	it("queues rapid label toggles against the latest label list", async () => {
		let resolveFirst: (value: WorkItem) => void = () => {};
		mockUpdateTrackerItem
			.mockImplementationOnce(
				() =>
					new Promise((resolve) => {
						resolveFirst = resolve;
					}),
			)
			.mockResolvedValueOnce({
				...item,
				labels: [bugLabel, featureLabel],
				version: 3,
			});
		render(<Detail />);
		await waitFor(() => screen.getByDisplayValue("Workspace Rename"));
		await waitFor(() =>
			expect(screen.getByRole("button", { name: /add label/i })).toBeTruthy(),
		);
		fireEvent.click(screen.getByRole("button", { name: /add label/i }));
		fireEvent.click(screen.getByRole("option", { name: /bug/i }));
		fireEvent.click(screen.getByRole("option", { name: /feature/i }));
		await waitFor(() =>
			expect(mockUpdateTrackerItem).toHaveBeenCalledWith(7, "CK-42", {
				labelIds: [3],
				version: 1,
			}),
		);
		resolveFirst({ ...item, labels: [bugLabel], version: 2 });
		await waitFor(() =>
			expect(mockUpdateTrackerItem).toHaveBeenLastCalledWith(7, "CK-42", {
				labelIds: [3, 4],
				version: 2,
			}),
		);
	});
});

describe("TaskDetail dates and project/phase pickers", () => {
	it("sets and saves start and end dates from the property rail", async () => {
		mockUpdateTrackerItem.mockResolvedValue({
			...item,
			startDate: "2026-09-21",
			endDate: "2026-09-30",
			version: 2,
		});
		render(<Detail />);
		await waitFor(() => screen.getByDisplayValue("Workspace Rename"));
		fireEvent.change(screen.getByLabelText(/start date/i), {
			target: { value: "2026-09-21" },
		});
		fireEvent.change(screen.getByLabelText(/end date/i), {
			target: { value: "2026-09-30" },
		});
		fireEvent.click(screen.getByRole("button", { name: /save/i }));
		await waitFor(() =>
			expect(mockUpdateTrackerItem).toHaveBeenCalledWith(7, "CK-42", {
				title: "Workspace Rename",
				description: "details",
				startDate: "2026-09-21",
				endDate: "2026-09-30",
				version: 1,
			}),
		);
	});

	it("resets the phase selection when a different project is picked", async () => {
		mockUpdateTrackerItem
			.mockResolvedValueOnce({
				...item,
				projectId: 1,
				phaseId: null,
				version: 2,
			})
			.mockResolvedValueOnce({ ...item, projectId: 1, phaseId: 9, version: 3 })
			.mockResolvedValueOnce({
				...item,
				projectId: 2,
				phaseId: null,
				version: 4,
			});
		render(<Detail />);
		await waitFor(() => screen.getByDisplayValue("Workspace Rename"));

		fireEvent.click(await screen.findByRole("button", { name: /project/i }));
		fireEvent.click(screen.getByRole("option", { name: /rilis v2/i }));
		await waitFor(() =>
			expect(mockUpdateTrackerItem).toHaveBeenCalledWith(7, "CK-42", {
				projectId: 1,
				phaseId: null,
				version: 1,
			}),
		);

		fireEvent.click(screen.getByRole("button", { name: /phase/i }));
		fireEvent.click(screen.getByRole("option", { name: /persiapan/i }));
		await waitFor(() =>
			expect(mockUpdateTrackerItem).toHaveBeenLastCalledWith(7, "CK-42", {
				projectId: 1,
				phaseId: 9,
				version: 2,
			}),
		);

		fireEvent.click(screen.getByRole("button", { name: /rilis v2/i }));
		fireEvent.click(screen.getByRole("option", { name: /rilis v3/i }));
		await waitFor(() =>
			expect(mockUpdateTrackerItem).toHaveBeenLastCalledWith(7, "CK-42", {
				projectId: 2,
				phaseId: null,
				version: 3,
			}),
		);
	});

	it("shows why a move to another project was refused", async () => {
		mockGetTrackerItem.mockResolvedValue({ ...item, projectId: 1 });
		mockUpdateTrackerItem.mockRejectedValue(
			new ApiError(
				"Remove this task's dependencies before moving it to another project.",
				400,
			),
		);
		render(<Detail />);
		fireEvent.click(await screen.findByRole("button", { name: /rilis v2/i }));
		fireEvent.click(screen.getByRole("option", { name: /rilis v3/i }));
		await waitFor(() =>
			expect(mockShowToast).toHaveBeenCalledWith(
				"Remove this task's dependencies before moving it to another project.",
				"error",
			),
		);
		expect(screen.getByRole("button", { name: /rilis v2/i })).toBeTruthy();
	});

	it("surfaces inverted date range validation inline instead of a connection toast", async () => {
		mockUpdateTrackerItem.mockRejectedValue(
			new ApiError("end date must not precede start date", 400),
		);
		render(<Detail />);
		await waitFor(() => screen.getByDisplayValue("Workspace Rename"));
		fireEvent.change(screen.getByLabelText(/start date/i), {
			target: { value: "2026-09-30" },
		});
		fireEvent.change(screen.getByLabelText(/end date/i), {
			target: { value: "2026-09-21" },
		});
		fireEvent.click(screen.getByRole("button", { name: /save/i }));
		expect(
			await screen.findByText(/end date must not precede start date/i),
		).toBeTruthy();
		expect(mockShowToast).not.toHaveBeenCalledWith(
			"Couldn't save the tracker item. Check your connection and try again.",
			"error",
		);
	});

	it("shows the overdue marker for a past end date with a live status", async () => {
		mockGetTrackerItem.mockResolvedValue({
			...item,
			status: inProgress,
			endDate: "2026-07-01",
		});
		vi.setSystemTime(new Date("2026-08-05T12:00:00"));
		render(<Detail />);
		await waitFor(() => screen.getByDisplayValue("Workspace Rename"));
		expect(screen.getByLabelText(/overdue/i)).toBeTruthy();
		vi.useRealTimers();
	});
});

describe("TaskDetail write races (PR #242 review)", () => {
	it("keeps text typed while a save is in flight", async () => {
		let resolveSave: (value: typeof item) => void = () => {};
		mockUpdateTrackerItem.mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					resolveSave = resolve;
				}),
		);
		render(<Detail />);
		await waitFor(() => screen.getByDisplayValue("Workspace Rename"));
		fireEvent.change(screen.getByDisplayValue("Workspace Rename"), {
			target: { value: "First" },
		});
		fireEvent.click(screen.getByRole("button", { name: /save/i }));
		await waitFor(() => expect(mockUpdateTrackerItem).toHaveBeenCalledTimes(1));
		fireEvent.change(screen.getByDisplayValue("First"), {
			target: { value: "Second" },
		});

		await act(async () => resolveSave({ ...item, title: "First", version: 2 }));
		expect(screen.getByDisplayValue("Second")).toBeTruthy();
		expect(screen.queryByDisplayValue("First")).toBeNull();
	});

	it("ignores a load that started before a property write finished", async () => {
		let resolveStale: (value: typeof item) => void = () => {};
		mockGetTrackerItem.mockResolvedValueOnce(item).mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					resolveStale = resolve;
				}),
		);
		mockUpdateTrackerItem.mockResolvedValue({
			...item,
			status: inProgress,
			version: 2,
		});
		let sseHandler:
			| ((e: { type: string; trackerItemId?: number }) => void)
			| undefined;
		mockUseBoard.mockReturnValue({
			refreshTrackerList: vi.fn(),
			subscribeTrackerEvents: (cb: typeof sseHandler) => {
				sseHandler = cb;
				return () => {};
			},
		});
		render(<Detail />);
		await waitFor(() => screen.getByDisplayValue("Workspace Rename"));
		await waitFor(() =>
			expect(screen.getByRole("button", { name: /backlog/i })).toBeTruthy(),
		);
		act(() => sseHandler?.({ type: "tracker.updated", trackerItemId: 42 }));
		await waitFor(() => expect(mockGetTrackerItem).toHaveBeenCalledTimes(2));

		fireEvent.click(screen.getByRole("button", { name: /backlog/i }));
		fireEvent.click(screen.getByRole("option", { name: /in progress/i }));
		await waitFor(() =>
			expect(screen.getByRole("button", { name: /in progress/i })).toBeTruthy(),
		);

		await act(async () => resolveStale(item));
		expect(screen.getByRole("button", { name: /in progress/i })).toBeTruthy();
		expect(screen.queryByRole("button", { name: /backlog/i })).toBeNull();
	});
});

describe("TaskDetail Epic (#475)", () => {
	const epics = [
		makeEpic({ id: 40, title: "Checkout" }),
		makeEpic({ id: 41, title: "Dark theme", state: "done" }),
	];
	const inProject = { ...item, projectId: 1, phaseId: 9, epicId: null };

	beforeEach(() => {
		mockListEpics.mockResolvedValue({ epics });
	});

	const chip = (name: string | RegExp) => screen.findByRole("button", { name });
	async function pick(from: string | RegExp, option: RegExp) {
		fireEvent.click(await chip(from));
		fireEvent.click(await screen.findByRole("option", { name: option }));
	}

	it.each([
		["tracker item", { ...inProject }, mockUpdateTrackerItem, "CK-42"],
		[
			"board card",
			{ ...inProject, source: "board", columnId: 3 },
			mockUpdateTrackerItem,
			"CK-42",
		],
	])("sets, changes and clears the Epic of a %s", async (_kind, start, update, target) => {
		mockGetTrackerItem.mockResolvedValue(start);
		let version = 1;
		update.mockImplementation(async (_ws, _target, patch) => ({
			...start,
			...patch,
			version: ++version,
		}));
		render(<Detail />);
		await pick("Epic", /CA-40 Checkout/);
		await chip("Epic: Checkout");
		expect(update).toHaveBeenLastCalledWith(7, target, {
			epicId: 40,
			version: 1,
		});
		await pick("Epic: Checkout", /CA-41 Dark theme/);
		await chip("Epic: Dark theme");
		await pick("Epic: Dark theme", /No Epic/);
		await chip("Epic");
		expect(update).toHaveBeenLastCalledWith(7, target, {
			epicId: null,
			version: 3,
		});
		expect(update).toHaveBeenCalledTimes(3);
	});

	it("shows why an open task cannot join a Done Epic", async () => {
		const reason = "This task's Epic is Done. Reopen the Epic first.";
		mockGetTrackerItem.mockResolvedValue(inProject);
		mockUpdateTrackerItem.mockRejectedValue(
			new ApiError(reason, 409, "epic_done"),
		);
		render(<Detail />);
		await pick("Epic", /CA-41 Dark theme/);
		await waitFor(() =>
			expect(mockShowToast).toHaveBeenCalledWith(reason, "error"),
		);
		await chip("Epic");
	});

	it("offers no Epic to a task without a project", async () => {
		render(<Detail />);
		await chip("Project");
		expect(screen.queryByRole("button", { name: /Epic/ })).toBeNull();
		expect(mockListEpics).not.toHaveBeenCalled();
	});

	it("names the Epic in the activity", async () => {
		mockGetTrackerChangelog.mockResolvedValue({
			events: [
				{
					id: 1,
					eventType: "tracker_item_updated",
					trackerItemId: 42,
					title: null,
					actor: { username: "alice", displayName: "Alice" },
					payload: { changed: ["epic"] },
					createdAt: "2026-07-05T00:00:00Z",
				},
			],
		});
		render(<Detail />);
		await screen.findByText("changed the Epic");
	});
});

describe("TaskDetail sprint (#409)", () => {
	type Emit = (event: Record<string, unknown>) => void;
	const running = makeSprint({ id: 61, number: 4, state: "running" });
	const planned = makeSprint({ id: 62, number: 5 });
	const ended = makeSprint({ id: 60, number: 3, state: "ended" });
	const planning = { ...projectA, sprintsEnabled: true };
	const open = { ...item, projectId: 1, sprintId: null as number | null };
	const status = (category: "completed" | "canceled") => ({
		...backlog,
		id: 5,
		name: category,
		category,
	});
	const done = { ...open, status: status("completed"), sprintId: 61 };
	const REOPEN = "Reopen this task before adding it to a sprint.";
	const CHANGED =
		"Someone else changed this task first. This is the latest version.";
	let emit: Emit;
	let connectionRevision: number;

	beforeEach(() => {
		connectionRevision = 0;
		mockMoveTask.mockReset();
		mockListTrackerProjects.mockResolvedValue([planning, projectB]);
		mockListSprints.mockResolvedValue({ sprints: [running, planned, ended] });
		const subscribeTrackerEvents = (handler: Emit) => {
			emit = handler;
			return () => {};
		};
		const refreshTrackerList = vi.fn();
		const subscribeCardEvents = () => () => {};
		mockUseBoard.mockImplementation(() => ({
			refreshTrackerList,
			subscribeTrackerEvents,
			subscribeCardEvents,
			connectionRevision,
		}));
	});

	const show = async (task: object) => {
		mockGetTrackerItem.mockResolvedValue(task);
		const view = render(<Detail />);
		await screen.findByDisplayValue("Workspace Rename");
		return view;
	};
	const field = (name: string | RegExp = /^Sprint/) =>
		screen.findByRole("button", { name });
	const options = () =>
		screen
			.queryAllByRole("option")
			.map((option) => option.textContent?.replace("Running", ""));
	async function pick(from: string, option: RegExp) {
		fireEvent.click(await field(from));
		fireEvent.click(await screen.findByRole("option", { name: option }));
	}
	const projectEvent = () =>
		act(async () => emit({ type: "tracker.project.updated" }));
	const dialog = () => screen.queryByRole("dialog");
	const button = (name: string) => screen.getByRole("button", { name });
	const answerMoves = (start: object) => {
		let version = 1;
		mockMoveTask.mockImplementation(async (_ws, _key, move) => ({
			...start,
			sprintId: move.sprintId,
			version: ++version,
		}));
	};

	it.each([
		["an unplaced Task", open],
		["a board card", { ...open, source: "board", columnId: 3 }],
	])("sets, changes and clears the sprint of %s", async (_name, start) => {
		answerMoves(start);
		await show(start);
		fireEvent.click(await field("Sprint"));
		await screen.findByRole("option", { name: /Sprint 4/ });
		expect(options()).toEqual(["No sprint", "Sprint 4", "Sprint 5"]);
		fireEvent.click(screen.getByRole("option", { name: /Sprint 4/ }));
		await pick("Sprint: Sprint 4", /Sprint 5/);
		await pick("Sprint: Sprint 5", /No sprint/);
		await field("Sprint");
		expect(mockMoveTask.mock.calls).toEqual([
			[7, "CK-42", { version: 1, sprintId: 61, fromSprintId: null }],
			[7, "CK-42", { version: 2, sprintId: 62, fromSprintId: 61 }],
			[7, "CK-42", { version: 3, sprintId: null, fromSprintId: 62 }],
		]);
		expect(dialog()).toBeNull();
	});

	it("does nothing when the current sprint is picked", async () => {
		await show(done);
		await pick("Sprint: Sprint 4", /Sprint 4/);
		expect(mockMoveTask).not.toHaveBeenCalled();
		expect(mockShowToast).not.toHaveBeenCalled();
	});

	it("asks before a completed Task leaves the running sprint (S3.7b)", async () => {
		answerMoves(done);
		await show(done);
		await pick("Sprint: Sprint 4", /No sprint/);
		expect(dialog()?.textContent).toContain("Take CK-42 out of Sprint 4?");
		fireEvent.click(button("Cancel"));
		expect(dialog()).toBeNull();
		expect(mockMoveTask).not.toHaveBeenCalled();
		expect(document.activeElement).toBe(await field("Sprint: Sprint 4"));

		await pick("Sprint: Sprint 4", /No sprint/);
		fireEvent.click(button("Take out"));
		await field("Sprint");
		expect(mockMoveTask).toHaveBeenCalledExactlyOnceWith(7, "CK-42", {
			version: 1,
			sprintId: null,
			fromSprintId: 61,
		});
	});

	it.each([
		["a canceled Task", { ...done, status: status("canceled") }, 4],
		["a completed Task of a planned sprint", { ...done, sprintId: 62 }, 5],
	])("does not ask for %s", async (_name, task, number) => {
		answerMoves(task);
		await show(task);
		await pick(`Sprint: Sprint ${number}`, /No sprint/);
		await field("Sprint");
		expect(dialog()).toBeNull();
		expect(mockMoveTask).toHaveBeenCalledTimes(1);
	});

	it.each([
		["the Task is reopened", { ...done, status: backlog, version: 2 }],
		["the sprint ends", { ...done, sprintId: null }],
	])("closes the question when %s", async (_name, next) => {
		await show(done);
		await pick("Sprint: Sprint 4", /No sprint/);
		mockGetTrackerItem.mockResolvedValue(next);
		await projectEvent();
		await waitFor(() => expect(dialog()).toBeNull());
		expect(mockShowToast).toHaveBeenCalledExactlyOnceWith(CHANGED, "error");
		expect(mockMoveTask).not.toHaveBeenCalled();
	});

	it("offers nothing until it knows the sprint, and tries again on open", async () => {
		mockListSprints.mockRejectedValue(new Error("offline"));
		await show(done);
		fireEvent.click(await field("Sprint"));
		await act(async () => {});
		expect(options()).toEqual([]);
		fireEvent.click(await field("Sprint"));
		// Loaded, but from before the Task's sprint was made.
		mockListSprints.mockResolvedValue({ sprints: [planned] });
		fireEvent.click(await field("Sprint"));
		await act(async () => {});
		expect(options()).toEqual([]);
		fireEvent.click(await field("Sprint"));
		mockListSprints.mockResolvedValue({ sprints: [running, planned] });
		fireEvent.click(await field("Sprint"));
		await screen.findByRole("option", { name: /No sprint/ });
	});

	it.each([
		"completed",
		"canceled",
	] as const)("keeps a %s Task out of a sprint", async (category) => {
		await show({ ...open, status: status(category) });
		await pick("Sprint", /Sprint 5/);
		expect(mockShowToast).toHaveBeenCalledExactlyOnceWith(REOPEN, "error");
		expect(mockMoveTask).not.toHaveBeenCalled();
	});

	it("does not skip the question when the Task completes while the move waits", async () => {
		const start = { ...open, sprintId: 61 };
		await show(start);
		let finish: (value: object) => void = () => {};
		mockUpdateTrackerItem.mockReturnValue(
			new Promise((resolve) => {
				finish = resolve;
			}),
		);
		fireEvent.click(await screen.findByRole("button", { name: /backlog/i }));
		fireEvent.click(screen.getByRole("option", { name: /in progress/i }));
		await pick("Sprint: Sprint 4", /No sprint/);
		await act(async () => finish({ ...done, version: 2 }));
		await waitFor(() =>
			expect(mockShowToast).toHaveBeenCalledWith(CHANGED, "error"),
		);
		expect(mockMoveTask).not.toHaveBeenCalled();
	});

	it.each([
		["This sprint has ended.", 409, "sprint_ended", "This sprint has ended."],
		["Not found", 404, "", "That sprint or task is no longer available."],
		["Stale", 409, "version_conflict", CHANGED],
	])("explains the refusal %s, reloads and keeps the draft", async (reason, code, name, text) => {
		await show(open);
		fireEvent.change(screen.getByDisplayValue("Workspace Rename"), {
			target: { value: "My draft" },
		});
		mockMoveTask.mockRejectedValue(new ApiError(reason, code, name));
		await field("Sprint");
		fireEvent.click(await field("Sprint"));
		await screen.findByRole("option", { name: /Sprint 4/ });
		mockGetTrackerItem.mockResolvedValue({ ...open, sprintId: 62, version: 4 });
		fireEvent.click(screen.getByRole("option", { name: /Sprint 4/ }));
		await field("Sprint: Sprint 5");
		expect(mockShowToast).toHaveBeenCalledExactlyOnceWith(text, "error");
		expect(screen.getByDisplayValue("My draft")).toBeTruthy();
	});

	it("does not reload when no answer came", async () => {
		await show(open);
		mockMoveTask.mockRejectedValue(new Error("offline"));
		await pick("Sprint", /Sprint 4/);
		await waitFor(() =>
			expect(mockShowToast).toHaveBeenCalledWith(
				"Couldn't move the task. Check your connection and try again.",
				"error",
			),
		);
		expect(mockGetTrackerItem).toHaveBeenCalledTimes(1);
	});

	it.each([
		["planning is off", projectA, open, "Rilis v2"],
		["it has no project", planning, { ...open, projectId: null }, "Project"],
		[
			"planning is off for its Subtask",
			projectA,
			{ ...open, parent: { id: 7, key: "CK-7", title: "Launch" } },
			"Project, phase and Epic follow the parent task.",
		],
	])("is absent, and asks for nothing, when %s (S8.2, S8.4)", async (_name, project, task, shown) => {
		mockListTrackerProjects.mockResolvedValue([project]);
		await show(task);
		await screen.findByText(shown);
		expect(screen.queryByText(/sprint/i)).toBeNull();
		expect(mockListSprints).not.toHaveBeenCalled();
	});

	it("shows a Subtask the sprint of its Task, read-only (S2.4)", async () => {
		const subtask = {
			...open,
			sprintId: 61,
			parent: { id: 7, key: "CK-7", title: "Launch" },
		};
		let answer: (value: object) => void = () => {};
		mockListSprints.mockReturnValue(
			new Promise((resolve) => {
				answer = resolve;
			}),
		);
		await show(subtask);
		await screen.findByText(
			"Project, phase, Epic and sprint follow the parent task.",
		);
		expect(screen.queryByText("No sprint")).toBeNull();
		await act(async () => answer({ sprints: [running, planned] }));
		expect(screen.getByText("Sprint 4")).toBeTruthy();
		expect(screen.queryByRole("button", { name: /sprint/i })).toBeNull();

		for (const [sprintId, text] of [
			[62, "Sprint 5"],
			[null, "No sprint"],
		] as const) {
			mockGetTrackerItem.mockResolvedValue({ ...subtask, sprintId });
			act(() => emit({ type: "tracker.updated", trackerItemId: 7 }));
			await screen.findByText(text);
		}
	});

	it("follows a renamed and an ended sprint, and planning turned off", async () => {
		await show({ ...open, sprintId: 61 });
		await field("Sprint: Sprint 4");
		mockListTrackerProjects.mockImplementation(async () => [{ ...planning }]);
		mockListSprints.mockResolvedValue({
			sprints: [{ ...running, name: "Launch week", version: 2 }],
		});
		await projectEvent();
		await field("Sprint: Launch week");
		mockGetTrackerItem.mockResolvedValue(open);
		await projectEvent();
		await field("Sprint");
		mockListTrackerProjects.mockResolvedValue([projectA]);
		await projectEvent();
		await waitFor(() =>
			expect(screen.queryByRole("button", { name: /^Sprint/ })).toBeNull(),
		);
	});

	it("catches up after a reconnect", async () => {
		const { rerender } = await show({ ...open, sprintId: 61 });
		await field("Sprint: Sprint 4");
		mockGetTrackerItem.mockResolvedValue({ ...open, sprintId: 62 });
		connectionRevision = 1;
		rerender(<Detail />);
		await field("Sprint: Sprint 5");
	});

	it("keeps the newest project list, also when a later load fails", async () => {
		await show(open);
		await field();
		const replies: ((value: TrackerProject[]) => void)[] = [];
		mockListTrackerProjects.mockImplementation(
			() => new Promise((resolve) => void replies.push(resolve)),
		);
		await projectEvent();
		await projectEvent();
		await act(async () => replies[1]([projectA]));
		await act(async () => replies[0]([planning]));
		expect(screen.queryByRole("button", { name: /^Sprint/ })).toBeNull();
		mockListTrackerProjects.mockRejectedValue(new Error("offline"));
		await projectEvent();
		expect(button("Rilis v2")).toBeTruthy();
	});
});

describe("TaskDetail board card schedule (#266)", () => {
	const card = {
		...item,
		key: "CA-42",
		source: "board" as const,
		columnId: 3,
		columnName: "Todo",
		startDate: null,
		endDate: null,
		dueDate: "2026-12-11",
	};

	beforeEach(() => {
		mockGetTrackerItem.mockResolvedValue(card);
	});

	async function renderCard() {
		render(<Detail />);
		await waitFor(() => screen.getByDisplayValue("Workspace Rename"));
	}

	it("shows start date and due date fields, with the due date filled in", async () => {
		await renderCard();
		expect(
			(screen.getByLabelText(/start date/i) as HTMLInputElement).value,
		).toBe("");
		expect((screen.getByLabelText(/due date/i) as HTMLInputElement).value).toBe(
			"2026-12-11",
		);
	});

	it("shows checklist progress with the board card's schedule", async () => {
		mockGetTrackerItem.mockResolvedValue({
			...card,
			checklist: { done: 1, total: 4 },
		});
		await renderCard();

		const label = screen.getByText("Progress", { selector: "dt" });
		expect(label.nextElementSibling?.textContent).toBe("25%");
		expect((screen.getByLabelText(/due date/i) as HTMLInputElement).value).toBe(
			"2026-12-11",
		);
	});

	it("saves a start date through the key PATCH and settles the draft", async () => {
		mockUpdateTrackerItem.mockResolvedValue({
			...card,
			startDate: "2026-12-07",
			version: 2,
		});
		await renderCard();
		fireEvent.change(screen.getByLabelText(/start date/i), {
			target: { value: "2026-12-07" },
		});
		fireEvent.click(screen.getByRole("button", { name: /save/i }));
		await waitFor(() =>
			expect(mockUpdateTrackerItem).toHaveBeenCalledWith(7, "CA-42", {
				title: "Workspace Rename",
				description: "details",
				startDate: "2026-12-07",
				version: 1,
			}),
		);
		await waitFor(() =>
			expect(screen.queryByText(/unsaved changes/i)).toBeNull(),
		);
		expect((screen.getByLabelText(/due date/i) as HTMLInputElement).value).toBe(
			"2026-12-11",
		);
		expect(mockUpdateCard).not.toHaveBeenCalled();
	});

	it("sends only endDate when just the due date changes", async () => {
		mockUpdateTrackerItem.mockResolvedValue({
			...card,
			dueDate: "2026-12-14",
			version: 2,
		});
		await renderCard();
		fireEvent.change(screen.getByLabelText(/due date/i), {
			target: { value: "2026-12-14" },
		});
		fireEvent.click(screen.getByRole("button", { name: /save/i }));
		await waitFor(() =>
			expect(mockUpdateTrackerItem).toHaveBeenCalledWith(7, "CA-42", {
				title: "Workspace Rename",
				description: "details",
				endDate: "2026-12-14",
				version: 1,
			}),
		);
	});

	it("clears a start date with null", async () => {
		mockGetTrackerItem.mockResolvedValue({ ...card, startDate: "2026-12-07" });
		mockUpdateTrackerItem.mockResolvedValue({ ...card, version: 2 });
		await renderCard();
		fireEvent.change(screen.getByLabelText(/start date/i), {
			target: { value: "" },
		});
		fireEvent.click(screen.getByRole("button", { name: /save/i }));
		await waitFor(() =>
			expect(mockUpdateTrackerItem).toHaveBeenCalledWith(7, "CA-42", {
				title: "Workspace Rename",
				description: "details",
				startDate: null,
				version: 1,
			}),
		);
	});

	it("shows the server's 400 inline when the start is after the due date", async () => {
		mockUpdateTrackerItem.mockRejectedValue(
			new ApiError("start date must not be after due date", 400),
		);
		await renderCard();
		fireEvent.change(screen.getByLabelText(/start date/i), {
			target: { value: "2026-12-20" },
		});
		fireEvent.click(screen.getByRole("button", { name: /save/i }));
		expect(
			await screen.findByText(/start date must not be after due date/i),
		).toBeTruthy();
		expect(mockShowToast).not.toHaveBeenCalledWith(
			"Couldn't save the tracker item. Check your connection and try again.",
			"error",
		);
	});
});

describe("TaskDetail linked tasks (#406)", () => {
	const linked = { ...item, projectId: 1, phaseId: null };
	const next = { ...linked, id: 43, key: "CA-43", title: "Next task" };

	beforeEach(() => {
		mockGetTrackerItem.mockImplementation(async (_ws: number, key: string) =>
			key === "CA-43" ? next : { ...linked, key: "CA-42" },
		);
		mockListWorkItems.mockResolvedValue([{ ...linked, key: "CA-42" }, next]);
	});

	it("opens a linked task with none of the previous task's draft or links", async () => {
		mockListDependencies.mockResolvedValue({
			dependencies: [{ predecessorId: 42, successorId: 43 }],
		});
		const { rerender } = render(<Detail />);
		fireEvent.click(await screen.findByText("Linked tasks (1)"));
		const row = await screen.findByRole("button", { name: "CA-43 Next task" });
		fireEvent.change(screen.getByDisplayValue("Workspace Rename"), {
			target: { value: "Unsaved words" },
		});
		fireEvent.click(row);
		expect(mockNavigate).toHaveBeenCalledWith("/projects/1?task=CA-43", {
			replace: true,
			state: null,
		});

		route.key = "CA-43";
		rerender(<Detail />);
		expect(
			screen.queryByRole("button", { name: "CA-43 Next task" }),
		).toBeNull();
		await screen.findByDisplayValue("Next task");
		expect(screen.queryByDisplayValue("Unsaved words")).toBeNull();
		expect(screen.queryByRole("button", { name: /save/i })).toBeNull();
	});

	it("refreshes the activity after a change without taking the card editing lease", async () => {
		const write = vi.fn(async () => {});
		mockGetTrackerItem.mockResolvedValue({
			...linked,
			key: "CA-42",
			source: "board",
		});
		mockCreateDependency.mockResolvedValue({});
		render(
			<CardEditingContext.Provider
				value={{ scope: "7", workspaceId: 7, selfId: 1, editors: [], write }}
			>
				<Detail />
			</CardEditingContext.Provider>,
		);
		await waitFor(() =>
			expect(screen.getAllByText("No tasks linked.")).toHaveLength(2),
		);
		const links = await screen.findByText("Linked tasks (0)");
		expect(links.closest("details")?.open).toBe(false);
		fireEvent.click(links);
		expect(links.closest("details")?.open).toBe(true);
		const loads = mockGetTrackerChangelog.mock.calls.length;
		const add = screen.getByRole("button", { name: /^Add task that blocks/ });
		act(() => add.focus());
		fireEvent.click(add);
		fireEvent.input(screen.getByRole("combobox"), {
			target: { value: "Next" },
		});
		fireEvent.click(screen.getByRole("option", { name: /Next task/ }));
		await waitFor(() =>
			expect(mockGetTrackerChangelog.mock.calls.length).toBeGreaterThan(loads),
		);
		expect(write).not.toHaveBeenCalled();

		act(() => screen.getByLabelText("Title").focus());
		await waitFor(() => expect(write).toHaveBeenCalled());
	});

	it("keeps Activity folded until requested and uses a single description row", async () => {
		render(<Detail />);
		const summary = await screen.findByText("Activity");
		expect(summary.closest("details")?.open).toBe(false);
		fireEvent.click(summary);
		expect(summary.closest("details")?.open).toBe(true);
		expect(screen.getByLabelText("Description").getAttribute("rows")).toBe("1");
	});
	it("describes added and removed links in the activity", async () => {
		mockGetTrackerChangelog.mockResolvedValue({
			events: ["added", "removed"].map((what, id) => ({
				id,
				eventType: `tracker_dependency_${what}`,
				trackerItemId: 42,
				title: null,
				actor: { username: "alice", displayName: "Alice" },
				payload: { predecessorId: 1, predecessorTitle: "Design" },
				createdAt: "2026-12-05T00:00:00Z",
			})),
		});
		render(<Detail />);
		await screen.findByText("made this task wait for “Design”");
		screen.getByText("stopped this task waiting for “Design”");
	});
});

describe("TaskDetail for a Subtask (#476)", () => {
	const parent = { id: 7, key: "CK-7", title: "Launch" };
	const subtask = { ...item, source: "board" as const, projectId: 1, parent };
	type Emit = (event: Record<string, unknown>) => void;
	let emitTracker: Emit;
	let emitCard: Emit;

	async function showSubtask() {
		mockGetTrackerItem.mockResolvedValue(subtask);
		mockUseBoard.mockReturnValue({
			refreshTrackerList: vi.fn(),
			subscribeTrackerEvents: (handler: Emit) => {
				emitTracker = handler;
				return () => {};
			},
			subscribeCardEvents: (handler: Emit) => {
				emitCard = handler;
				return () => {};
			},
		});
		render(<Detail />);
		await screen.findByDisplayValue("Workspace Rename");
		await screen.findByText("Rilis v2");
	}

	it("links to its parent and leaves out what only a Task has", async () => {
		await showSubtask();
		expect(
			screen.getByRole("link", { name: "CK-7 Launch" }).getAttribute("href"),
		).toBe("/projects/1?task=CK-7");
		expect(screen.queryByRole("heading", { name: "Subtasks" })).toBeNull();
		expect(screen.queryByRole("heading", { name: "Linked tasks" })).toBeNull();
		expect(
			screen.getByText("Project, phase and Epic follow the parent task."),
		).toBeTruthy();
		for (const name of [/rilis v2/i, /^phase/i, /^epic/i])
			expect(screen.queryByRole("button", { name })).toBeNull();
	});

	it.each([
		[
			"a card event by key",
			() => emitCard,
			{ type: "card.updated", cardId: 7, payload: { key: "CK-7" } },
		],
		[
			"a card event by id only",
			() => emitCard,
			{ type: "card.updated", cardId: 7 },
		],
		[
			"an unplaced parent's event",
			() => emitTracker,
			{ type: "tracker.updated", trackerItemId: 7 },
		],
		[
			"the parent's deletion",
			() => emitCard,
			{ type: "card.deleted", cardId: 7, payload: { key: "CK-7" } },
		],
		[
			"its own event by id only",
			() => emitCard,
			{ type: "card.updated", cardId: 42 },
		],
	])("reloads and stays open on %s", async (_name, emit, event) => {
		await showSubtask();
		mockGetTrackerItem.mockResolvedValue({
			...subtask,
			parent: { ...parent, title: "Launch day" },
		});
		act(() => emit()(event));
		expect(
			await screen.findByRole("link", { name: "CK-7 Launch day" }),
		).toBeTruthy();
		expect(mockNavigate).not.toHaveBeenCalled();
		expect(mockClose).not.toHaveBeenCalled();
	});

	it("ignores other cards and leaves when it is deleted itself", async () => {
		await showSubtask();
		const loads = mockGetTrackerItem.mock.calls.length;
		act(() => emitCard({ type: "card.updated", cardId: 8 }));
		expect(mockGetTrackerItem).toHaveBeenCalledTimes(loads);
		act(() =>
			emitCard({ type: "card.deleted", cardId: 42, payload: { key: "CK-42" } }),
		);
		expect(mockClose).toHaveBeenCalled();
	});

	it("lists a Task's Subtasks without claiming to edit the Task", async () => {
		mockListSubtasks.mockResolvedValue([{ ...subtask, id: 43, key: "CK-43" }]);
		render(<Detail />);
		const link = await screen.findByRole("link", { name: /CK-43/ });
		expect(link.getAttribute("href")).toBe("/projects/1?task=CK-43");
		expect(
			screen
				.getByRole("textbox", { name: "Add a Subtask" })
				.closest("[data-no-card-lease]"),
		).toBeTruthy();
	});
});

describe("Estimate (#410)", () => {
	type Emit = (event: Record<string, unknown>) => void;
	// The page and its Subtasks both listen.
	const card = new Set<Emit>();
	const tracker = new Set<Emit>();
	const listen = (to: Set<Emit>) => (cb: Emit) => {
		to.add(cb);
		return () => void to.delete(cb);
	};
	const onCard: Emit = (event) => {
		for (const cb of [...card]) cb(event);
	};
	const onTracker: Emit = (event) => {
		for (const cb of [...tracker]) cb(event);
	};
	const estimate = (minutes: number | null) => ({
		source: "assignees",
		minutes,
		missing: minutes === null ? 1 : 0,
		canManage: false,
		people: [{ id: 5, username: "budi", displayName: "Budi", minutes }],
		subtasks: [],
	});
	const project = (timeEstimatesEnabled: boolean) => [
		{ ...projectA, timeEstimatesEnabled },
	];
	const section = () => screen.queryByRole("region", { name: "Estimate" });

	beforeEach(() => {
		mockUseWorkspace.mockReturnValue({
			activeWorkspaceId: 7,
			user: { id: 5 },
		});
		mockUseBoard.mockReturnValue({
			refreshTrackerList: vi.fn(),
			subscribeCardEvents: listen(card),
			subscribeTrackerEvents: listen(tracker),
		});
		mockListTrackerProjects.mockResolvedValue(project(true));
		mockGetTrackerItem.mockResolvedValue({ ...item, projectId: 1 });
		mockGetEstimate.mockResolvedValue(estimate(90));
	});

	it("places the estimate in Properties before Planning and Schedule", async () => {
		mockListTrackerProjects.mockResolvedValue([
			{ ...projectA, timeEstimatesEnabled: true, sprintsEnabled: true },
		]);
		mockGetTrackerItem.mockResolvedValue({
			...item,
			projectId: 1,
			source: "board",
			columnName: "Ready",
		});
		window.history.replaceState(null, "", "#estimate");
		try {
			render(<Detail />);
			const rail = within(await screen.findByRole("complementary"));
			const heading = await rail.findByRole("heading", { name: "Estimate" });
			await waitFor(() => expect(document.activeElement).toBe(heading));
			expect(
				rail
					.getAllByRole("heading")
					.map((el) => el.textContent)
					.slice(0, 4),
			).toEqual(["Properties", "Estimate", "Planning", "Schedule"]);
			expect(rail.getByRole("button", { name: "Open on board" })).toBeTruthy();
			const fields = rail.getAllByRole("term").map((el) => el.textContent);
			expect(
				fields.filter((label) =>
					["Project", "Epic", "Sprint", "Phase"].includes(label ?? ""),
				),
			).toEqual(["Project", "Epic", "Sprint", "Phase"]);
		} finally {
			window.history.replaceState(null, "", window.location.pathname);
		}
	});

	it.each([
		["its project has estimates off", 1, false],
		["it has no project", null, true],
	])("shows and asks nothing when %s", async (_why, projectId, enabled) => {
		mockListTrackerProjects.mockResolvedValue(project(enabled));
		mockGetTrackerItem.mockResolvedValue({ ...item, projectId });
		render(<Detail />);
		await screen.findByDisplayValue("Workspace Rename");
		await act(async () => {});
		expect(section()).toBeNull();
		expect(mockGetEstimate).not.toHaveBeenCalled();
	});

	it.each([
		["tracker" as const, "tracker.updated", null],
		["board" as const, "card.updated", null],
		["tracker" as const, "tracker.updated", { id: 2, key: "CK-2", title: "T" }],
		["board" as const, "card.updated", { id: 2, key: "CK-2", title: "T" }],
	])("shows someone's change of a %s item on %s (parent %o)", async (source, type, parent) => {
		mockGetTrackerItem.mockResolvedValue({
			...item,
			projectId: 1,
			source,
			parent,
		});
		render(<Detail />);
		await waitFor(() => expect(section()?.textContent).toContain("1h 30m"));
		mockGetEstimate.mockResolvedValue(estimate(0));
		act(() =>
			(source === "board" ? onCard : onTracker)({
				type,
				...(source === "board" ? { cardId: 42 } : { trackerItemId: 42 }),
				payload: { key: "CK-42" },
			}),
		);
		await waitFor(() => expect(section()?.textContent).toContain("0m"));
	});

	it("goes and comes back with the project's setting", async () => {
		render(<Detail />);
		await waitFor(() => expect(section()).toBeTruthy());
		mockListTrackerProjects.mockResolvedValue(project(false));
		await act(async () => onTracker({ type: "tracker.project.updated" }));
		await waitFor(() => expect(section()).toBeNull());
		mockListTrackerProjects.mockResolvedValue(project(true));
		await act(async () => onTracker({ type: "tracker.project.updated" }));
		await waitFor(() => expect(section()?.textContent).toContain("1h 30m"));
	});

	it("follows someone who left the workspace", async () => {
		render(<Detail />);
		await waitFor(() => expect(section()?.textContent).toContain("1h 30m"));
		mockGetEstimate.mockResolvedValue(estimate(0));
		await act(async () => onTracker({ type: "membership.removed" }));
		await waitFor(() => expect(section()?.textContent).toContain("0m"));
	});

	it("saves without editing the card and refreshes the activity", async () => {
		const write = vi.fn().mockResolvedValue(undefined);
		mockGetTrackerItem.mockResolvedValue({
			...item,
			projectId: 1,
			source: "board",
		});
		mockSavePart.mockResolvedValue(estimate(150));
		render(
			<CardEditingContext.Provider
				value={{ scope: "7", workspaceId: 7, selfId: 5, editors: [], write }}
			>
				<Detail />
			</CardEditingContext.Provider>,
		);
		fireEvent.click(
			await screen.findByRole("button", { name: "Change Budi's estimate" }),
		);
		const hours = screen.getByLabelText("Hours");
		act(() => hours.focus());
		fireEvent.input(hours, { target: { value: "2" } });
		await act(async () => {});
		expect(write).not.toHaveBeenCalled();
		mockGetTrackerChangelog.mockClear();
		mockGetEstimate.mockResolvedValue(estimate(150));
		fireEvent.submit(hours.closest("form")!);
		await waitFor(() =>
			expect(mockSavePart).toHaveBeenCalledWith(7, "CK-42", 5, {
				minutes: 150,
				from: 90,
			}),
		);
		await waitFor(() => expect(mockGetTrackerChangelog).toHaveBeenCalled());
	});

	it.each([
		"tracker_item_updated",
		"update",
	])("tells who changed whose estimate in the activity (%s)", async (eventType) => {
		const event = (id: number, from: number | null, to: number | null) => ({
			id,
			eventType,
			trackerItemId: 42,
			title: "T",
			actor: { username: "maya", displayName: "Maya" },
			payload: {
				changed: ["estimate"],
				estimate: { userId: 5, name: "Budi", from, to },
			},
			createdAt: "2026-07-04T00:00:00Z",
		});
		const whole = (id: number, estimate: object) => ({
			...event(id, null, null),
			payload: { changed: ["estimate"], estimate },
		});
		const parts = { minutes: 90, missing: 2 };
		const subtasks = { minutes: 40, missing: 0 };
		mockGetTrackerChangelog.mockResolvedValue({
			events: [
				event(1, null, 150),
				event(2, 150, 0),
				event(3, 0, null),
				whole(4, {
					divided: 120,
					parts: [
						{ userId: 5, name: "Budi", from: 90, to: 40 },
						{ userId: 6, name: "Maya", from: null, to: 40 },
					],
				}),
				whole(5, { source: "subtasks", from: parts, to: subtasks }),
				whole(6, { source: "assignees", from: subtasks, to: parts }),
			],
		});
		render(<Detail />);
		await screen.findByText("set Budi's estimate to 2h 30m");
		screen.getByText("changed Budi's estimate from 2h 30m to 0m");
		screen.getByText("cleared Budi's estimate of 0m");
		screen.getByText("divided 2h equally: Budi from 1h 30m to 40m, Maya 40m");
		screen.getByText(
			"switched the estimate from its assignees (1h 30m so far, 2 not estimated) to its Subtasks (40m)",
		);
		screen.getByText(
			"switched the estimate from its Subtasks (40m) to its assignees (1h 30m so far, 2 not estimated)",
		);
	});
});
