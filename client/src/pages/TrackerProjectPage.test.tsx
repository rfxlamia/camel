// client/src/pages/TrackerProjectPage.test.tsx
import {
	act,
	cleanup,
	fireEvent,
	render as renderView,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import type { ReactElement } from "react";
import { type InitialEntry, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TrackerItem } from "../types";

const {
	mockNavigate,
	mockUseParams,
	mockUseBoard,
	mockUseWorkspace,
	mockShowToast,
	failTour,
} = vi.hoisted(() => ({
	mockNavigate: vi.fn(),
	mockUseParams: vi.fn(),
	mockUseBoard: vi.fn(),
	mockUseWorkspace: vi.fn(),
	mockShowToast: vi.fn(),
	failTour: { now: false },
}));

vi.mock("driver.js", async (importOriginal) => {
	const actual = await importOriginal<typeof import("driver.js")>();
	return {
		...actual,
		driver: (...args: Parameters<typeof actual.driver>) => {
			if (failTour.now) throw new Error("no tour");
			return actual.driver(...args);
		},
	};
});

vi.mock("../api", async () =>
	(await import("../shared/apiMock.test-support")).apiModuleMock(),
);

vi.mock("../features/board", async (importOriginal) => ({
	...(await importOriginal<typeof import("../features/board")>()),
	useBoard: () => mockUseBoard(),
}));

vi.mock("../shared/WorkspaceContext", () => ({
	useWorkspace: () => mockUseWorkspace(),
}));

vi.mock("../shared/ToastContext", () => ({
	useShowToast: () => mockShowToast,
}));

vi.mock("react-router", async (importOriginal) => {
	const actual = await importOriginal<typeof import("react-router")>();
	return {
		...actual,
		useNavigate: () => mockNavigate,
		useParams: () => mockUseParams(),
	};
});

import { ApiError } from "../api";
import { UnifiedBoardList } from "../features/board";
import { workloadApi } from "../features/workload";
import { apiMock } from "../shared/apiMock.test-support";
import { DataRouter } from "../shared/dataRouter.test-support";
import {
	makeEpic,
	makePhase,
	makeProject,
	makeSprint,
	persiapan,
} from "../shared/trackerFixtures.test-support";
import TrackerProjectPage from "./TrackerProjectPage";

const {
	listTrackerProjects: mockListTrackerProjects,
	listWorkItems: mockListWorkItems,
	listTrackerVocabularies: mockListTrackerVocabularies,
	updateTrackerProject: mockUpdateTrackerProject,
	updateTrackerProjectSettings: mockUpdateSettings,
	addTrackerProjectManager: mockAddManager,
	removeTrackerProjectManager: mockRemoveManager,
	deleteTrackerProject: mockDeleteTrackerProject,
	createTrackerPhase: mockCreateTrackerPhase,
	updateTrackerPhase: mockUpdateTrackerPhase,
	deleteTrackerPhase: mockDeleteTrackerPhase,
	reorderWorkItem: mockReorderWorkItem,
	updateWorkItem: mockUpdateWorkItem,
	createWorkItem: mockCreateWorkItem,
	getWorkspaceMembers: mockGetWorkspaceMembers,
} = apiMock;

const pengembangan = makePhase({
	id: 10,
	name: "Pengembangan",
	position: 2048,
});

const project = makeProject({
	id: 1,
	name: "Rilis v2",
	phases: [persiapan, pengembangan],
	defaultView: "list",
});

/** The same project for the project's manager and for a plain member. */
const manager = { ...project, canManage: true, canAppoint: false };
const member = { ...project, canManage: false, canAppoint: false };

function render(view: ReactElement, initialEntries?: InitialEntry[]) {
	return renderView(view, {
		wrapper: ({ children }) => (
			<DataRouter initialEntries={initialEntries}>{children}</DataRouter>
		),
	});
}

/** The button waits for what a customized project would move (#472). */
async function pressDelete(dialog: HTMLElement) {
	const button = within(dialog).getByRole("button", {
		name: /^Delete( project)?$/,
	});
	await waitFor(() => expect(button).toHaveProperty("disabled", false));
	fireEvent.click(button);
}

function headerContent() {
	return within(
		screen
			.getByRole("navigation", { name: "Breadcrumb" })
			.closest<HTMLElement>('[data-testid="page-header-inline"]')!,
	);
}

const backlog = {
	id: 1,
	kind: "status" as const,
	name: "Backlog",
	position: 1000,
	colour: "oklch(0.7 0.1 200)",
	category: "backlog" as const,
};
const inProgress = {
	id: 2,
	kind: "status" as const,
	name: "In Progress",
	position: 2000,
	colour: "oklch(0.7 0.1 90)",
	category: "started" as const,
};
const done = {
	id: 3,
	kind: "status" as const,
	name: "Done",
	position: 3000,
	colour: "oklch(0.7 0.1 140)",
	category: "completed" as const,
};

function projectItem(
	overrides: Partial<TrackerItem> & { id: number },
): TrackerItem {
	return {
		key: `CA-${overrides.id}`,
		title: "Task",
		description: "",
		status: backlog,
		priority: null,
		labels: [],
		assignees: [],
		version: 1,
		createdAt: "2026-08-01T00:00:00Z",
		updatedAt: "2026-08-01T00:00:00Z",
		projectId: 1,
		phaseId: 9,
		startDate: null,
		endDate: null,
		completedAt: null,
		position: 1024,
		...overrides,
	};
}

beforeEach(() => {
	apiMock.getTrackerProjectDeletion.mockResolvedValue({
		token: "t1",
		archived: false,
		counts: { epics: 0, tasks: 18, subtasks: 0 },
		losses: [],
	});
	apiMock.getProjectActivity.mockResolvedValue({ events: [] });
	apiMock.listTrackerMilestones.mockResolvedValue({ milestones: [] });
	apiMock.listTrackerDependencies.mockResolvedValue({ dependencies: [] });
	apiMock.listTrackerBaselines.mockResolvedValue({ baselines: [] });
	apiMock.listTrackerEpics.mockResolvedValue({ epics: [] });
	apiMock.listTrackerSprints.mockResolvedValue({ sprints: [] });
	mockUseParams.mockReturnValue({ projectId: "1" });
	mockListTrackerProjects.mockResolvedValue([project]);
	mockListWorkItems.mockResolvedValue([
		projectItem({ id: 1, key: "CA-1", phaseId: 9, status: done }),
		projectItem({ id: 2, key: "CA-2", phaseId: 9, status: inProgress }),
	]);
	mockListTrackerVocabularies.mockImplementation(
		(_workspaceId: unknown, kind: string) => {
			if (kind === "status")
				return Promise.resolve([backlog, inProgress, done]);
			if (kind === "priority") return Promise.resolve([]);
			return Promise.resolve([]);
		},
	);
	mockUseWorkspace.mockReturnValue({
		activeWorkspaceId: 7,
		user: { id: 4 },
	});
	mockUseBoard.mockReturnValue({
		subscribeTrackerEvents: vi.fn(() => () => {}),
	});
	apiMock.listArchivedProjects.mockResolvedValue([]);
	mockGetWorkspaceMembers.mockResolvedValue({ members: [] });
	mockCreateWorkItem.mockResolvedValue({ id: 99, key: "CA-99" });
});

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
	window.sessionStorage.clear();
	window.localStorage.clear();
});

describe("TrackerProjectPage", () => {
	afterEach(() => vi.useRealTimers());

	it("shows breadcrumb, health and completion for the whole project", async () => {
		mockListWorkItems.mockResolvedValueOnce([
			projectItem({ id: 1, phaseId: 9, status: done }),
			projectItem({ id: 2, phaseId: 9, status: inProgress }),
			projectItem({ id: 3, phaseId: null, status: done }),
			projectItem({
				id: 4,
				phaseId: 10,
				status: { ...backlog, category: "canceled" },
			}),
			projectItem({ id: 5, projectId: 8, endDate: "2000-01-01" }),
		]);
		render(<TrackerProjectPage />);

		await screen.findByRole("heading", { name: "Rilis v2", level: 1 });
		const breadcrumb = within(
			screen.getByRole("navigation", { name: "Breadcrumb" }),
		);
		expect(
			breadcrumb.getByRole("link", { name: "Projects" }).getAttribute("href"),
		).toBe("/projects");
		expect(breadcrumb.getByText("Rilis v2").getAttribute("aria-current")).toBe(
			"page",
		);
		expect(
			headerContent()
				.getByText("On track")
				.classList.contains("bg-success-100"),
		).toBe(true);
		expect(
			headerContent().getByText("67%").classList.contains("rounded-pill"),
		).toBe(true);
		expect(
			within(screen.getByTestId("phase-Persiapan")).getByText("50%"),
		).toBeTruthy();
	});

	it("shows no health or progress chips while the project has no tasks", async () => {
		mockListWorkItems.mockResolvedValueOnce([]);
		render(<TrackerProjectPage />);

		await screen.findByRole("heading", { name: "Rilis v2" });
		for (const text of ["On track", "No tasks", "0%"]) {
			expect(headerContent().queryByText(text)).toBeNull();
		}
	});

	it("still flags an overdue phase when the project has no tasks", async () => {
		mockListTrackerProjects.mockResolvedValueOnce([
			{ ...project, phases: [{ ...persiapan, endDate: "2000-01-01" }] },
		]);
		mockListWorkItems.mockResolvedValueOnce([]);
		render(<TrackerProjectPage />);

		await screen.findByRole("heading", { name: "Rilis v2" });
		expect(headerContent().getByText("Overdue")).toBeTruthy();
		expect(headerContent().queryByText("No tasks")).toBeNull();
	});

	it.each([
		{
			label: "No active work",
			items: [
				projectItem({ id: 1, status: { ...backlog, category: "canceled" } }),
			],
		},
		{ label: "0%", items: [projectItem({ id: 1, status: backlog })] },
	])("shows $label for the project completion state", async ({
		label,
		items,
	}) => {
		mockListWorkItems.mockResolvedValueOnce(items);
		render(<TrackerProjectPage />);

		await screen.findByRole("heading", { name: "Rilis v2" });
		expect(headerContent().getByText(label)).toBeTruthy();
		if (label !== "0%") expect(headerContent().queryByText("0%")).toBeNull();
		// Like the project card: no "On track" without active work to judge.
		expect(Boolean(headerContent().queryByText("On track"))).toBe(
			label === "0%",
		);
	});

	it("shows no On track on a phase without tasks", async () => {
		mockListWorkItems.mockResolvedValueOnce([]);
		render(<TrackerProjectPage />);
		const phase = await screen.findByTestId("phase-Persiapan");
		expect(within(phase).queryByText("On track")).toBeNull();
	});

	it("renders phases with a rollup percentage and a derived date range", async () => {
		mockListWorkItems.mockResolvedValueOnce([
			projectItem({
				id: 1,
				key: "CA-1",
				phaseId: 9,
				status: done,
				startDate: "2026-09-05",
				endDate: "2026-09-15",
			}),
			projectItem({
				id: 2,
				key: "CA-2",
				phaseId: 9,
				status: inProgress,
				startDate: "2026-09-10",
				endDate: "2026-09-25",
			}),
		]);
		render(<TrackerProjectPage />);
		await waitFor(() => screen.getByTestId("phase-Persiapan"));
		const section = screen.getByTestId("phase-Persiapan");
		const progress = within(section).getByRole("progressbar");
		expect(section.classList.contains("rounded-lg")).toBe(true);
		expect(progress.classList.contains("rounded-full")).toBe(true);
		expect(
			progress.firstElementChild?.classList.contains("text-cat-mint-700"),
		).toBe(true);
		expect(within(section).getByText("50%")).toBeTruthy();
		expect(within(section).getByText(/Sep 5.*Sep 25/)).toBeTruthy();
	});

	it("edits the same item using its key and latest version", async () => {
		const high = {
			...backlog,
			kind: "priority" as const,
			id: 10,
			name: "High",
		};
		const low = { ...high, id: 11, name: "Low" };
		mockListTrackerVocabularies.mockImplementation(async (_, kind) =>
			kind === "priority" ? [high, low] : [],
		);
		let saved = projectItem({ id: 1, priority: high });
		mockListWorkItems.mockImplementation(async () => [saved]);
		mockUpdateWorkItem
			.mockImplementationOnce(async (_, key, patch) => {
				if (key !== saved.key) throw new Error("Wrong item");
				saved = {
					...saved,
					version: saved.version + 1,
					priority: [high, low].find((p) => p.id === patch.priorityId) ?? null,
				};
				return saved;
			})
			.mockRejectedValueOnce(new Error("offline"));
		const view = render(<TrackerProjectPage />);
		fireEvent.click(
			await screen.findByRole("button", { name: "More properties for CA-1" }),
		);
		fireEvent.click(
			screen.getByRole("button", { name: "Priority: High", hidden: true }),
		);
		fireEvent.click(screen.getByRole("option", { name: "Low" }));
		await waitFor(() =>
			expect(mockUpdateWorkItem).toHaveBeenCalledWith(7, "CA-1", {
				priorityId: 11,
				version: 1,
			}),
		);
		fireEvent.click(
			screen.getByRole("button", { name: "Priority: Low", hidden: true }),
		);
		fireEvent.click(screen.getByRole("option", { name: "High" }));
		await waitFor(() =>
			expect(mockUpdateWorkItem).toHaveBeenCalledWith(7, "CA-1", {
				priorityId: 10,
				version: 2,
			}),
		);
		await waitFor(() =>
			expect(mockShowToast).toHaveBeenCalledWith(expect.any(String), "error"),
		);
		expect(
			screen.getByRole("button", { name: "Priority: Low", hidden: true }),
		).toBeTruthy();
		view.unmount();
		const subscribe = () => () => {};
		render(
			<UnifiedBoardList
				workspaceId={7}
				priorities={[high, low]}
				board={{
					connectionRevision: 0,
					subscribeCardEvents: subscribe,
					subscribeTrackerEvents: subscribe,
				}}
			/>,
		);
		fireEvent.click(
			await screen.findByRole("button", { name: "More properties for CA-1" }),
		);
		expect(screen.getByRole("button", { name: "Priority: Low" })).toBeTruthy();
		expect(
			screen.getByRole("link", { name: /CA-1/ }).getAttribute("href"),
		).toBe("/?task=CA-1");
	});
	it('shows a "No phase" section when phase-less tasks exist for this project', async () => {
		mockListWorkItems.mockResolvedValueOnce([
			projectItem({ id: 1, key: "CA-1", phaseId: null }),
			projectItem({ id: 99, key: "CA-99", projectId: 2, phaseId: null }),
		]);
		render(<TrackerProjectPage />);
		await waitFor(() => screen.getByTestId("phase-No phase"));
		expect(screen.queryByTestId("tracker-row-CA-99")).toBeNull();
		expect(screen.getByTestId("tracker-row-CA-1")).toBeTruthy();
	});

	it('filters to an empty "No phase" section when every task has a phase', async () => {
		render(<TrackerProjectPage />);
		await waitFor(() => screen.getByTestId("phase-Persiapan"));
		fireEvent.click(screen.getByRole("button", { name: "No phase, 0 items" }));
		expect(screen.queryByTestId("phase-Persiapan")).toBeNull();
		expect(screen.getByTestId("phase-No phase")).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: /^All items,/ }));
		expect(screen.getByTestId("phase-Persiapan")).toBeTruthy();
	});

	it("opens the create modal from a phase and submits with locked project and phase ids", async () => {
		render(<TrackerProjectPage />);
		await waitFor(() => screen.getByTestId("phase-Persiapan"));
		fireEvent.click(
			screen.getByRole("button", { name: "Add task to Persiapan" }),
		);
		expect(screen.getByRole("dialog")).toBeTruthy();
		expect(
			within(screen.getByRole("dialog")).queryByText("Project"),
		).toBeNull();
		fireEvent.change(screen.getByLabelText("Item title"), {
			target: { value: "Gather requirements doc" },
		});
		fireEvent.click(screen.getByRole("button", { name: "Create item" }));
		await waitFor(() =>
			expect(mockCreateWorkItem).toHaveBeenCalledWith(7, {
				title: "Gather requirements doc",

				priorityId: null,
				projectId: 1,
				phaseId: 9,
			}),
		);
	});

	it("shows a CTA empty state for a project with zero phases and zero tasks", async () => {
		mockListTrackerProjects.mockResolvedValueOnce([
			{ ...project, id: 5, name: "Rilis v3", phases: [] },
		]);
		mockListWorkItems.mockResolvedValueOnce([]);
		mockUseParams.mockReturnValue({ projectId: "5" });
		render(<TrackerProjectPage />);
		expect(
			await screen.findByRole("heading", { name: "Clean slate" }),
		).toBeTruthy();
		expect(screen.getByRole("button", { name: "New task" })).toBeTruthy();
		expect(screen.getByRole("button", { name: "Add phase" })).toBeTruthy();
	});

	it("creates a task without a phase from the empty project's New task", async () => {
		mockListTrackerProjects.mockResolvedValueOnce([
			{ ...project, id: 5, name: "Rilis v3", phases: [] },
		]);
		mockListWorkItems.mockResolvedValueOnce([]);
		mockUseParams.mockReturnValue({ projectId: "5" });
		render(<TrackerProjectPage />);
		fireEvent.click(await screen.findByRole("button", { name: "New task" }));
		fireEvent.change(screen.getByLabelText("Item title"), {
			target: { value: "Write the brief" },
		});
		fireEvent.click(screen.getByRole("button", { name: "Create item" }));
		await waitFor(() =>
			expect(mockCreateWorkItem).toHaveBeenCalledWith(7, {
				title: "Write the brief",
				priorityId: null,
				projectId: 5,
			}),
		);
	});

	it("renders the 404 state for an unknown project id", async () => {
		mockUseParams.mockReturnValue({ projectId: "999" });
		render(<TrackerProjectPage />);
		expect(await screen.findByText(/not found/i)).toBeTruthy();
		expect(screen.queryByText("Persiapan")).toBeNull();
	});

	it("renders the 404 state for a project id belonging to another workspace", async () => {
		mockUseParams.mockReturnValue({ projectId: "42" });
		render(<TrackerProjectPage />);
		expect(await screen.findByText(/not found/i)).toBeTruthy();
	});

	it("renders a Done task with the done status glyph, not the pending glyph", async () => {
		render(<TrackerProjectPage />);
		await waitFor(() => screen.getByTestId("tracker-row-CA-1"));
		const trigger = screen.getByLabelText("Status for CA-1: Done");
		expect(
			trigger.querySelector("circle[stroke-dasharray='1.6 2.2']"),
		).toBeNull();
		expect(trigger.querySelector("circle[fill='currentColor']")).toBeTruthy();
	});

	it("shows a load error instead of the 404 state when listTrackerProjects fails", async () => {
		mockListTrackerProjects.mockRejectedValueOnce(new Error("network down"));
		render(<TrackerProjectPage />);
		expect(await screen.findByText(/couldn't load the tracker/i)).toBeTruthy();
		expect(screen.queryByText(/not found/i)).toBeNull();
	});

	it("persists a collapsed phase across a fresh mount within the same session", async () => {
		const { unmount } = render(<TrackerProjectPage />);
		await waitFor(() => screen.getByTestId("tracker-row-CA-1"));
		fireEvent.click(screen.getByTestId("toggle-phase-9"));
		expect(screen.queryByTestId("tracker-row-CA-1")).toBeNull();
		unmount();

		render(<TrackerProjectPage />);
		await waitFor(() => screen.getByTestId("phase-Persiapan"));
		expect(screen.queryByTestId("tracker-row-CA-1")).toBeNull();
	});

	it("keeps a collapsed phase collapsed through an SSE-triggered reload", async () => {
		let sseHandler: ((e: { type: string }) => void) | undefined;
		mockUseWorkspace.mockReturnValue({
			activeWorkspaceId: 7,
			user: { id: 4 },
		});
		mockUseBoard.mockReturnValue({
			subscribeTrackerEvents: (cb: (e: { type: string }) => void) => {
				sseHandler = cb;
				return () => {};
			},
		});
		render(<TrackerProjectPage />);
		await waitFor(() => screen.getByTestId("tracker-row-CA-1"));
		fireEvent.click(screen.getByTestId("toggle-phase-9"));
		expect(screen.queryByTestId("tracker-row-CA-1")).toBeNull();

		sseHandler?.({ type: "tracker.updated" });
		await waitFor(() => expect(mockListWorkItems).toHaveBeenCalledTimes(2));
		expect(screen.queryByTestId("tracker-row-CA-1")).toBeNull();
	});

	it("shows the 404 state when tracker.project.deleted fires for the open project", async () => {
		let sseHandler: ((e: { type: string }) => void) | undefined;
		mockUseWorkspace.mockReturnValue({
			activeWorkspaceId: 7,
			user: { id: 4 },
		});
		mockUseBoard.mockReturnValue({
			subscribeTrackerEvents: (cb: (e: { type: string }) => void) => {
				sseHandler = cb;
				return () => {};
			},
		});
		render(<TrackerProjectPage />);
		await waitFor(() => screen.getByTestId("phase-Persiapan"));

		mockListTrackerProjects.mockResolvedValueOnce([]);
		sseHandler?.({ type: "tracker.project.deleted" });
		await waitFor(() => expect(screen.getByText(/not found/i)).toBeTruthy());
	});

	it("removes a board card's row on card.deleted from the card stream without a reload", async () => {
		let cardHandler:
			| ((e: { type: string; payload?: unknown }) => void)
			| undefined;
		mockUseWorkspace.mockReturnValue({ activeWorkspaceId: 7, user: { id: 4 } });
		mockUseBoard.mockReturnValue({
			subscribeTrackerEvents: () => () => {},
			subscribeCardEvents: (
				cb: (e: { type: string; payload?: unknown }) => void,
			) => {
				cardHandler = cb;
				return () => {};
			},
		});
		render(<TrackerProjectPage />);
		await waitFor(() => screen.getByTestId("tracker-row-CA-2"));

		mockListWorkItems.mockClear();
		act(() =>
			cardHandler?.({ type: "card.deleted", payload: { key: "CA-2" } }),
		);
		await waitFor(() =>
			expect(screen.queryByTestId("tracker-row-CA-2")).toBeNull(),
		);
		expect(mockListWorkItems).not.toHaveBeenCalled();

		act(() => cardHandler?.({ type: "card.updated" }));
		await waitFor(() => expect(mockListWorkItems).toHaveBeenCalledTimes(1));
	});

	it("reloads on every project/phase event plus the three item events (eight of the nine)", async () => {
		let sseHandler: ((e: { type: string }) => void) | undefined;
		mockUseWorkspace.mockReturnValue({
			activeWorkspaceId: 7,
			user: { id: 4 },
		});
		mockUseBoard.mockReturnValue({
			subscribeTrackerEvents: (cb: (e: { type: string }) => void) => {
				sseHandler = cb;
				return () => {};
			},
		});
		render(<TrackerProjectPage />);
		await waitFor(() => screen.getByTestId("phase-Persiapan"));

		const eventTypes = [
			"tracker.project.created",
			"tracker.project.updated",
			"tracker.phase.created",
			"tracker.phase.updated",
			"tracker.phase.deleted",
			"tracker.created",
			"tracker.updated",
			"tracker.deleted",
		];
		for (const type of eventTypes) {
			mockListWorkItems.mockClear();
			sseHandler?.({ type });
			await waitFor(() => expect(mockListWorkItems).toHaveBeenCalled());
		}
	});

	it("refreshes the phase and project percentages after a tracker.updated event", async () => {
		let sseHandler: ((e: { type: string }) => void) | undefined;
		mockUseWorkspace.mockReturnValue({
			activeWorkspaceId: 7,
			user: { id: 4 },
		});
		mockUseBoard.mockReturnValue({
			subscribeTrackerEvents: (cb: (e: { type: string }) => void) => {
				sseHandler = cb;
				return () => {};
			},
		});
		render(<TrackerProjectPage />);
		await waitFor(() => headerContent().getByText("50%"));

		mockListWorkItems.mockResolvedValueOnce([
			projectItem({ id: 1, key: "CA-1", phaseId: 9, status: done }),
			projectItem({ id: 2, key: "CA-2", phaseId: 9, status: done }),
		]);
		sseHandler?.({ type: "tracker.updated" });
		await waitFor(() => expect(headerContent().getByText("100%")).toBeTruthy());
		expect(
			within(screen.getByTestId("phase-Persiapan")).getByText("100%"),
		).toBeTruthy();
	});

	it("shows a new row from a tracker.created event without a manual refresh", async () => {
		let sseHandler: ((e: { type: string }) => void) | undefined;
		mockUseWorkspace.mockReturnValue({
			activeWorkspaceId: 7,
			user: { id: 4 },
		});
		mockUseBoard.mockReturnValue({
			subscribeTrackerEvents: (cb: (e: { type: string }) => void) => {
				sseHandler = cb;
				return () => {};
			},
		});
		render(<TrackerProjectPage />);
		await waitFor(() => screen.getByTestId("tracker-row-CA-1"));

		mockListWorkItems.mockResolvedValueOnce([
			projectItem({ id: 1, key: "CA-1", phaseId: 9, status: done }),
			projectItem({ id: 2, key: "CA-2", phaseId: 9, status: inProgress }),
			projectItem({ id: 3, key: "CA-3", phaseId: 9, title: "New task" }),
		]);
		sseHandler?.({ type: "tracker.created" });
		await waitFor(() =>
			expect(screen.getByTestId("tracker-row-CA-3")).toBeTruthy(),
		);
	});

	it("removes the row and updates the percentages on a tracker.deleted event", async () => {
		let sseHandler: ((e: { type: string }) => void) | undefined;
		mockUseWorkspace.mockReturnValue({
			activeWorkspaceId: 7,
			user: { id: 4 },
		});
		mockUseBoard.mockReturnValue({
			subscribeTrackerEvents: (cb: (e: { type: string }) => void) => {
				sseHandler = cb;
				return () => {};
			},
		});
		render(<TrackerProjectPage />);
		await waitFor(() => headerContent().getByText("50%"));

		mockListWorkItems.mockResolvedValueOnce([
			projectItem({ id: 1, key: "CA-1", phaseId: 9, status: done }),
		]);
		sseHandler?.({ type: "tracker.deleted" });
		await waitFor(() =>
			expect(screen.queryByTestId("tracker-row-CA-2")).toBeNull(),
		);
		expect(headerContent().getByText("100%")).toBeTruthy();
	});

	it('moves a deleted phase\'s tasks into "No phase" on tracker.phase.deleted', async () => {
		let sseHandler: ((e: { type: string }) => void) | undefined;
		mockUseWorkspace.mockReturnValue({
			activeWorkspaceId: 7,
			user: { id: 4 },
		});
		mockUseBoard.mockReturnValue({
			subscribeTrackerEvents: (cb: (e: { type: string }) => void) => {
				sseHandler = cb;
				return () => {};
			},
		});
		render(<TrackerProjectPage />);
		await waitFor(() => screen.getByTestId("phase-Persiapan"));

		fireEvent.click(screen.getByRole("button", { name: /^Persiapan,/ }));
		mockListTrackerProjects.mockResolvedValueOnce([
			{ ...project, phases: [pengembangan] },
		]);
		mockListWorkItems.mockResolvedValueOnce([
			projectItem({ id: 1, key: "CA-1", phaseId: null, status: done }),
			projectItem({ id: 2, key: "CA-2", phaseId: null, status: inProgress }),
		]);
		sseHandler?.({ type: "tracker.phase.deleted" });
		await waitFor(() => expect(screen.queryByText("Persiapan")).toBeNull());
		expect(screen.getByTestId("phase-No phase")).toBeTruthy();
		expect(screen.getByTestId("tracker-row-CA-1")).toBeTruthy();
	});

	it("changes status inline from the row glyph without navigating", async () => {
		mockUpdateWorkItem.mockResolvedValue(
			projectItem({ id: 2, key: "CA-2", phaseId: 9, status: backlog }),
		);
		render(<TrackerProjectPage />, ["/projects/1?view=list"]);
		await waitFor(() => screen.getByTestId("tracker-row-CA-2"));
		fireEvent.click(screen.getByLabelText("Status for CA-2: In Progress"));
		fireEvent.click(screen.getByRole("option", { name: /Backlog/ }));

		await waitFor(() =>
			expect(mockUpdateWorkItem).toHaveBeenCalledWith(7, "CA-2", {
				statusId: 1,
				version: 1,
			}),
		);
		expect(mockNavigate).not.toHaveBeenCalled();
		await waitFor(() =>
			expect(screen.getByLabelText("Status for CA-2: Backlog")).toBeTruthy(),
		);
	});

	it("carries the overdue marker on a near-complete phase with one live task past its end date", async () => {
		vi.setSystemTime(new Date("2026-10-05T12:00:00"));
		mockListWorkItems.mockResolvedValueOnce([
			projectItem({ id: 1, key: "CA-1", phaseId: 9, status: done }),
			projectItem({ id: 2, key: "CA-2", phaseId: 9, status: done }),
			projectItem({
				id: 3,
				key: "CA-3",
				phaseId: 9,
				status: inProgress,
				endDate: "2026-09-20",
			}),
		]);
		render(<TrackerProjectPage />);
		await waitFor(() => screen.getByTestId("phase-Persiapan"));
		const section = within(screen.getByTestId("phase-Persiapan"));
		expect(
			section.getByText("Overdue").classList.contains("bg-error-100"),
		).toBe(true);
		expect(
			headerContent().getByText("Overdue").classList.contains("bg-error-100"),
		).toBe(true);
	});
});

describe("TrackerProjectPage live reconnect (#569)", () => {
	let connectionRevision: number;
	const LOAD_ERROR =
		"Couldn't load the tracker. Check your connection and try again.";

	beforeEach(() => {
		connectionRevision = 1;
		const subscribeTrackerEvents = () => () => {};
		mockUseBoard.mockImplementation(() => ({
			subscribeTrackerEvents,
			connectionRevision,
		}));
	});

	/** The stream opens again, or opens for the first time. */
	const connect = (view: ReturnType<typeof render>) => {
		connectionRevision += 1;
		view.rerender(<TrackerProjectPage />);
	};

	it("shows what changed while the connection was down", async () => {
		mockListTrackerProjects.mockImplementation(async () => [{ ...project }]);
		const view = render(<TrackerProjectPage />, [
			"/projects/1?view=list&group=epic",
		]);
		await screen.findByTestId("tracker-row-CA-2");
		mockListWorkItems.mockResolvedValue([
			projectItem({ id: 1, title: "Renamed", version: 2, epicId: 40 }),
			projectItem({ id: 3, title: "Added" }),
		]);
		apiMock.listTrackerEpics.mockResolvedValue({
			epics: [makeEpic({ id: 40 })],
		});
		connect(view);
		await screen.findByText("Renamed");
		expect(screen.getByText("Added")).toBeTruthy();
		expect(screen.queryByTestId("tracker-row-CA-2")).toBeNull();
		await screen.findByTestId("phase-CA-40 Epic");
	});

	it("loads once while the connection stays up", async () => {
		const view = render(<TrackerProjectPage />);
		await screen.findByTestId("tracker-row-CA-1");
		await act(async () => view.rerender(<TrackerProjectPage />));
		expect(mockListWorkItems).toHaveBeenCalledTimes(1);
	});

	it("keeps the page and an open draft when that reload fails", async () => {
		const view = render(<TrackerProjectPage />);
		fireEvent.click(
			await screen.findByRole("button", { name: "Add task to Persiapan" }),
		);
		fireEvent.change(screen.getByLabelText("Item title"), {
			target: { value: "Half a thought" },
		});
		mockListWorkItems.mockRejectedValue(new Error("offline"));
		connect(view);
		await waitFor(() =>
			expect(mockShowToast).toHaveBeenCalledWith(LOAD_ERROR, "error"),
		);
		expect(
			(screen.getByLabelText("Item title") as HTMLInputElement).value,
		).toBe("Half a thought");
		expect(screen.getByTestId("tracker-row-CA-1")).toBeTruthy();
	});

	it("recovers a page that could not load", async () => {
		mockListWorkItems.mockRejectedValueOnce(new Error("offline"));
		const view = render(<TrackerProjectPage />);
		await waitFor(() => expect(mockShowToast).toHaveBeenCalled());
		expect(screen.queryByTestId("tracker-row-CA-1")).toBeNull();
		connect(view);
		await screen.findByTestId("tracker-row-CA-1");
	});

	describe("while another load is running", () => {
		type Answer = {
			resolve: (rows: TrackerItem[]) => void;
			reject: () => void;
		};
		let answers: Answer[];
		const rows = (title: string) => [projectItem({ id: 1, title })];

		beforeEach(() => {
			answers = [];
			mockListWorkItems.mockImplementation(
				() =>
					new Promise((resolve, reject) =>
						answers.push({ resolve, reject: () => reject(new Error("x")) }),
					),
			);
		});
		const settle = (index: number, how: (answer: Answer) => void) =>
			act(async () => how(answers[index]));

		it("shows the first load's tasks, then what changed meanwhile", async () => {
			const view = render(<TrackerProjectPage />);
			connect(view);
			await settle(0, (a) => a.resolve(rows("First")));
			expect(screen.getByText("First")).toBeTruthy();
			await settle(1, (a) => a.resolve(rows("Second")));
			expect(screen.getByText("Second")).toBeTruthy();
			expect(answers).toHaveLength(2);
		});

		it("waits for a retry too", async () => {
			const view = render(<TrackerProjectPage />);
			await settle(0, (a) => a.reject());
			fireEvent.click(screen.getByRole("button", { name: "Retry" }));
			connect(view);
			await settle(1, (a) => a.resolve(rows("Retried")));
			expect(screen.getByText("Retried")).toBeTruthy();
			await settle(2, (a) => a.reject());
			expect(screen.getByText("Retried")).toBeTruthy();
		});

		it("does not load the old workspace again after a switch", async () => {
			const view = render(<TrackerProjectPage />);
			connect(view);
			mockUseWorkspace.mockReturnValue({
				activeWorkspaceId: 8,
				user: { id: 4 },
			});
			view.rerender(<TrackerProjectPage />);
			await settle(0, (a) => a.resolve(rows("Old")));
			await settle(1, (a) => a.resolve(rows("New")));
			expect(mockListWorkItems.mock.calls.map(([id]) => id)).toEqual([7, 8]);
		});

		describe("that started later", () => {
			let emit: (event: { type: string }) => void;

			beforeEach(async () => {
				const subscribeTrackerEvents = (handler: typeof emit) => {
					emit = handler;
					return () => {};
				};
				mockUseBoard.mockImplementation(() => ({
					subscribeTrackerEvents,
					connectionRevision,
				}));
				const view = render(<TrackerProjectPage />);
				await settle(0, (a) => a.resolve(rows("First")));
				await act(async () => connect(view));
				act(() => emit({ type: "tracker.project.updated" }));
			});

			it("says nothing when it fails after the later one answered", async () => {
				await settle(2, (a) => a.resolve(rows("Newest")));
				await settle(1, (a) => a.reject());
				expect(screen.getByText("Newest")).toBeTruthy();
				expect(mockShowToast).not.toHaveBeenCalled();
			});

			it("does not hide that the later one failed", async () => {
				await settle(2, (a) => a.reject());
				await settle(1, (a) => a.resolve(rows("Stale")));
				expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
			});
		});
	});
});

describe("TrackerProjectPage project and phase management", () => {
	it("renames the project with the current version and updates the header", async () => {
		mockUpdateTrackerProject.mockResolvedValue({
			...project,
			name: "Rilis v2.1",
			version: 2,
		});
		render(<TrackerProjectPage />);
		await screen.findByRole("heading", { name: "Rilis v2" });
		fireEvent.click(screen.getByRole("button", { name: /rename project/i }));
		fireEvent.change(screen.getByLabelText(/project name/i), {
			target: { value: "Rilis v2.1" },
		});
		fireEvent.click(screen.getByRole("button", { name: /^save$/i }));
		await waitFor(() =>
			expect(mockUpdateTrackerProject).toHaveBeenCalledWith(7, 1, {
				name: "Rilis v2.1",
				version: 1,
			}),
		);
		expect(
			await screen.findByRole("heading", { name: "Rilis v2.1", level: 1 }),
		).toBeTruthy();
		expect(
			within(screen.getByRole("navigation", { name: "Breadcrumb" })).getByText(
				"Rilis v2.1",
			),
		).toBeTruthy();
	});

	it("shows the card-mirror conflict UX when a project rename is stale", async () => {
		mockUpdateTrackerProject.mockRejectedValueOnce(
			new ApiError("conflict", 409, "version_conflict"),
		);
		render(<TrackerProjectPage />);
		await screen.findByRole("heading", { name: "Rilis v2" });
		fireEvent.click(screen.getByRole("button", { name: /rename project/i }));
		fireEvent.change(screen.getByLabelText(/project name/i), {
			target: { value: "Rilis v2.1" },
		});
		fireEvent.click(screen.getByRole("button", { name: /^save$/i }));
		await waitFor(() =>
			expect(mockShowToast).toHaveBeenCalledWith(
				expect.stringMatching(/someone else updated this project/i),
				"warning",
			),
		);
		expect(mockListTrackerProjects).toHaveBeenCalledTimes(2);
	});

	it("deletes the project on confirmation and returns to /tracker", async () => {
		mockDeleteTrackerProject.mockResolvedValue(undefined);
		render(<TrackerProjectPage />);
		await screen.findByRole("heading", { name: "Rilis v2" });
		fireEvent.click(screen.getByRole("button", { name: "Delete project" }));
		await screen.findByText(/It has 18 Tasks/);
		await pressDelete(screen.getByRole("dialog"));
		await waitFor(() =>
			expect(mockDeleteTrackerProject).toHaveBeenCalledWith(7, 1, {
				work: "keep",
				confirm: "t1",
			}),
		);
		expect(mockNavigate).toHaveBeenCalledWith("/projects");
	});

	it("creates the first phase from the empty project's CTA", async () => {
		mockListTrackerProjects.mockResolvedValueOnce([
			{ ...project, id: 5, name: "Rilis v3", phases: [] },
		]);
		mockListWorkItems.mockResolvedValueOnce([]);
		mockUseParams.mockReturnValue({ projectId: "5" });
		mockCreateTrackerPhase.mockResolvedValue(persiapan);
		render(<TrackerProjectPage />);
		fireEvent.click(await screen.findByRole("button", { name: "Add phase" }));
		fireEvent.change(screen.getByLabelText(/phase name/i), {
			target: { value: "Persiapan" },
		});
		fireEvent.click(screen.getByRole("button", { name: /^create$/i }));
		await waitFor(() =>
			expect(mockCreateTrackerPhase).toHaveBeenCalledWith(7, 5, {
				name: "Persiapan",
			}),
		);
	});

	it("appends a new phase after the existing last phase", async () => {
		mockCreateTrackerPhase.mockResolvedValue({
			...pengembangan,
			id: 11,
			name: "Peluncuran",
			position: 3072,
		});
		render(<TrackerProjectPage />);
		await waitFor(() => screen.getByTestId("phase-Pengembangan"));
		fireEvent.click(screen.getByRole("button", { name: /add phase/i }));
		fireEvent.change(screen.getByLabelText(/phase name/i), {
			target: { value: "Peluncuran" },
		});
		fireEvent.click(screen.getByRole("button", { name: /^create$/i }));
		await waitFor(() => expect(mockCreateTrackerPhase).toHaveBeenCalled());
		const order = screen
			.getAllByTestId(/^phase-/)
			.map((section) => section.dataset.testid);
		expect(order).toEqual([
			"phase-Persiapan",
			"phase-Pengembangan",
			"phase-Peluncuran",
			"phase-No phase",
		]);
	});

	it("renames a phase and shows the same 409 conflict UX on a stale version", async () => {
		mockUpdateTrackerPhase.mockResolvedValueOnce({
			...persiapan,
			name: "Persiapan awal",
			version: 2,
		});
		render(<TrackerProjectPage />);
		await waitFor(() => screen.getByTestId("phase-Persiapan"));
		fireEvent.click(
			screen.getByRole("button", { name: /rename phase persiapan/i }),
		);
		fireEvent.change(screen.getByLabelText(/phase name/i), {
			target: { value: "Persiapan awal" },
		});
		fireEvent.click(screen.getByRole("button", { name: /^save$/i }));
		await waitFor(() =>
			expect(mockUpdateTrackerPhase).toHaveBeenCalledWith(7, 9, {
				name: "Persiapan awal",
				version: 1,
			}),
		);
		expect(await screen.findByTestId("phase-Persiapan awal")).toBeTruthy();

		mockUpdateTrackerPhase.mockRejectedValueOnce(
			new ApiError("conflict", 409, "version_conflict"),
		);
		fireEvent.click(
			screen.getByRole("button", { name: /rename phase persiapan awal/i }),
		);
		fireEvent.change(screen.getByLabelText(/phase name/i), {
			target: { value: "Persiapan lagi" },
		});
		fireEvent.click(screen.getByRole("button", { name: /^save$/i }));
		await waitFor(() =>
			expect(mockShowToast).toHaveBeenCalledWith(
				expect.stringMatching(/someone else updated this phase/i),
				"warning",
			),
		);
	});

	it('deletes a phase on confirmation and moves its tasks into "No phase" without a manual refresh', async () => {
		mockDeleteTrackerPhase.mockResolvedValue(undefined);
		render(<TrackerProjectPage />);
		await waitFor(() => screen.getByTestId("phase-Persiapan"));

		mockListTrackerProjects.mockResolvedValueOnce([
			{ ...project, phases: [pengembangan] },
		]);
		mockListWorkItems.mockResolvedValueOnce([
			projectItem({ id: 1, key: "CA-1", phaseId: null }),
			projectItem({ id: 2, key: "CA-2", phaseId: null }),
		]);
		fireEvent.click(
			screen.getByRole("button", { name: /delete phase persiapan/i }),
		);
		fireEvent.click(screen.getByRole("button", { name: /^delete$/i }));
		await waitFor(() =>
			expect(mockDeleteTrackerPhase).toHaveBeenCalledWith(7, 9),
		);
		await waitFor(() =>
			expect(screen.getByTestId("phase-No phase")).toBeTruthy(),
		);
		expect(screen.getByTestId("tracker-row-CA-1")).toBeTruthy();
	});

	it("sets explicit phase dates and surfaces the server's 400 for an inverted range inline", async () => {
		render(<TrackerProjectPage />);
		await waitFor(() => screen.getByTestId("phase-Persiapan"));
		fireEvent.click(
			screen.getByRole("button", { name: /rename phase persiapan/i }),
		);
		fireEvent.change(screen.getByLabelText(/start date/i), {
			target: { value: "2026-09-01" },
		});
		fireEvent.change(screen.getByLabelText(/end date/i), {
			target: { value: "2026-09-20" },
		});
		fireEvent.click(screen.getByRole("button", { name: /^save$/i }));
		await waitFor(() =>
			expect(mockUpdateTrackerPhase).toHaveBeenCalledWith(7, 9, {
				name: "Persiapan",
				startDate: "2026-09-01",
				endDate: "2026-09-20",
				version: 1,
			}),
		);

		mockUpdateTrackerPhase.mockRejectedValueOnce(
			new ApiError("End date must be on or after the start date.", 400),
		);
		fireEvent.click(
			screen.getByRole("button", { name: /rename phase persiapan/i }),
		);
		fireEvent.change(screen.getByLabelText(/start date/i), {
			target: { value: "2026-09-30" },
		});
		fireEvent.change(screen.getByLabelText(/end date/i), {
			target: { value: "2026-09-01" },
		});
		fireEvent.click(screen.getByRole("button", { name: /^save$/i }));
		expect(
			await screen.findByText("End date must be on or after the start date."),
		).toBeTruthy();
	});
});

async function pressReorder(
	handleName: RegExp,
	direction: "ArrowDown" | "ArrowUp",
) {
	const handle = screen.getByRole("button", { name: handleName });
	act(() => {
		handle.focus();
		fireEvent.keyDown(handle, { key: " ", code: "Space" });
	});
	await act(async () => {
		await new Promise((resolve) => setTimeout(resolve, 0));
	});
	act(() => {
		fireEvent.keyDown(document, { key: direction, code: direction });
	});
	await act(async () => {
		await new Promise((resolve) => setTimeout(resolve, 0));
	});
	act(() => {
		fireEvent.keyDown(document, { key: " ", code: "Space" });
	});
}

describe("TrackerProjectPage access (#473)", () => {
	const button = (name: string) => screen.queryByRole("button", { name });

	it.each([
		["an Owner or Admin", project, [true, true]],
		["the project's manager", manager, [true, false]],
		["a member", member, [false, false]],
		// Absent flags must not open anything.
		[
			"a response without flags",
			{ ...project, canManage: undefined, canAppoint: undefined },
			[false, false],
		],
	])("shows %s only the header controls they can use", async (_who, shown, [
		manages,
		appoints,
	]) => {
		mockListTrackerProjects.mockResolvedValue([shown]);
		render(<TrackerProjectPage />);
		await screen.findByRole("heading", { name: "Rilis v2" });
		expect(button("Rename project") !== null).toBe(manages);
		expect(button("Change icon") !== null).toBe(manages);
		expect(button("Delete project") !== null).toBe(appoints);
		expect(button("Project settings")).not.toBeNull();
		const header = screen.getByTestId("page-header-inline");
		expect(header.querySelector("svg.lucide-folder")).not.toBeNull();
	});

	it.each([
		["an Owner or Admin", project, true],
		["the project's manager", manager, true],
		["a member", member, false],
	])("shows %s the phase controls they can use, and always the task controls", async (_who, shown, manages) => {
		mockListTrackerProjects.mockResolvedValue([shown]);
		render(<TrackerProjectPage />);
		await screen.findByTestId("phase-Persiapan");
		for (const name of [
			"Rename phase Persiapan",
			"Delete phase Persiapan",
			"Add phase",
		]) {
			expect(button(name) !== null).toBe(manages);
		}
		expect(button("Add task to Persiapan")).not.toBeNull();
		expect(button("Add task to No phase")).not.toBeNull();
	});

	it("invites a member to an empty project only to add a task", async () => {
		mockListTrackerProjects.mockResolvedValue([{ ...member, phases: [] }]);
		mockListWorkItems.mockResolvedValue([]);
		render(<TrackerProjectPage />);
		await screen.findByRole("button", { name: "New task" });
		expect(button("Add phase")).toBeNull();
		expect(screen.queryByText(/phases/)).toBeNull();
	});

	/** Lets a live event reload the project after the role was lost. */
	async function loseRole(emit: () => void, shown = member) {
		mockListTrackerProjects.mockResolvedValue([shown]);
		await act(async () => emit());
		await waitFor(() => expect(button("Rename project")).toBeNull());
	}

	function captureTrackerEvents() {
		let handler: (event: unknown) => void = () => {};
		mockUseBoard.mockReturnValue({
			subscribeTrackerEvents: (next: typeof handler) => {
				handler = next;
				return () => {};
			},
		});
		return () => handler({ type: "tracker.project.updated" });
	}

	it.each([
		["Add phase", project, member],
		["Add phase", { ...project, phases: [] }, { ...member, phases: [] }],
		["Rename phase Persiapan", project, member],
	])("keeps an open form from %s and its text when the role is lost", async (opener, before, after) => {
		const emit = captureTrackerEvents();
		mockListTrackerProjects.mockResolvedValue([before]);
		if (before.phases.length === 0) mockListWorkItems.mockResolvedValue([]);
		render(<TrackerProjectPage />);
		fireEvent.click(await screen.findByRole("button", { name: opener }));
		fireEvent.change(screen.getByRole("textbox", { name: "Phase name" }), {
			target: { value: "Peluncuran" },
		});
		await loseRole(emit, after);
		expect(
			(
				screen.getByRole("textbox", {
					name: "Phase name",
				}) as HTMLInputElement
			).value,
		).toBe("Peluncuran");
	});

	describe("without a manager", () => {
		const unmanaged = { ...project, managers: [] };
		const ana = { userId: 5, username: "ana", displayName: "Ana" };
		const HINT =
			"This project has no manager, so only Owners and Admins can change its phases.";
		const hint = () => screen.queryByText(HINT, { exact: false });

		async function openFromHint() {
			fireEvent.click(
				await screen.findByRole("button", { name: "Appoint a manager" }),
			);
			return within(
				await screen.findByRole("dialog", { name: "Project settings" }),
			);
		}
		const closeDialog = async (dialog: ReturnType<typeof within>) => {
			fireEvent.click(dialog.getByRole("button", { name: "Close" }));
			await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
		};

		it.each([
			"list",
			"timeline",
		])("tells who can appoint one on the %s", async (view) => {
			mockListTrackerProjects.mockResolvedValue([unmanaged]);
			render(<TrackerProjectPage />, [`/tracker/p/1?view=${view}`]);
			const dialog = await openFromHint();
			expect(dialog.getByText("No managers yet.")).toBeTruthy();
			await closeDialog(dialog);
			expect(hint()).not.toBeNull();
			expect(document.activeElement).toBe(button("Project settings"));
		});

		it("goes away once a manager is appointed", async () => {
			mockListTrackerProjects.mockResolvedValue([unmanaged]);
			mockGetWorkspaceMembers.mockResolvedValue({
				members: [{ ...ana, role: "member" }],
			});
			mockAddManager.mockResolvedValue({ managers: [ana] });
			render(<TrackerProjectPage />);
			const dialog = await openFromHint();
			mockListTrackerProjects.mockResolvedValue([
				{ ...unmanaged, managers: [ana] },
			]);
			fireEvent.change(
				await dialog.findByRole("combobox", { name: "Add a manager" }),
				{
					target: { value: "5" },
				},
			);
			fireEvent.click(dialog.getByRole("button", { name: "Add" }));
			await waitFor(() => expect(hint()).toBeNull());
			await closeDialog(dialog);
			expect(document.activeElement).toBe(button("Project settings"));
		});

		it("leaves focus on the page when the header is being renamed", async () => {
			mockListTrackerProjects.mockResolvedValue([unmanaged]);
			render(
				<main id="main-content" tabIndex={-1}>
					<TrackerProjectPage />
				</main>,
			);
			fireEvent.click(
				await screen.findByRole("button", { name: "Rename project" }),
			);
			await closeDialog(await openFromHint());
			expect(document.activeElement).toBe(screen.getByRole("main"));
		});

		it.each([
			["a member", { ...member, managers: [] }],
			["an Owner when there is a manager", { ...project, managers: [ana] }],
			["the manager", { ...manager, managers: [ana] }],
			["an Owner when managers are not in the response", project],
		])("says nothing to %s", async (_who, shown) => {
			mockListTrackerProjects.mockResolvedValue([shown]);
			render(<TrackerProjectPage />);
			await screen.findByTestId("phase-Persiapan");
			expect(hint()).toBeNull();
			expect(button("Appoint a manager")).toBeNull();
		});
	});

	describe("when the role was lost while the page is open", () => {
		const REASON = "Only the people named here can do this.";
		const press = (name: string) =>
			fireEvent.click(screen.getByRole("button", { name }));

		/** The page loaded with every right; the next load has none. */
		async function open(path = "/tracker/p/1?view=list") {
			render(<TrackerProjectPage />, [path]);
			await screen.findByRole("button", { name: "Rename project" });
			mockListTrackerProjects.mockResolvedValue([member]);
		}
		const refuse = (mock: ReturnType<typeof vi.fn>) =>
			mock.mockRejectedValueOnce(new ApiError(REASON, 403));
		async function expectControlsGone() {
			await waitFor(() => expect(button("Rename project")).toBeNull());
			for (const name of [
				"Delete project",
				"Change icon",
				"Add phase",
				"Rename phase Persiapan",
			]) {
				expect(button(name)).toBeNull();
			}
			expect(mockListTrackerProjects).toHaveBeenCalledTimes(2);
		}
		const expectToast = () =>
			expect(mockShowToast.mock.calls).toEqual([[REASON, "error"]]);

		it("says why a rename was refused", async () => {
			refuse(mockUpdateTrackerProject);
			await open();
			press("Rename project");
			fireEvent.change(screen.getByRole("textbox", { name: "Project name" }), {
				target: { value: "Rilis v3" },
			});
			press("Save");
			await expectControlsGone();
			expectToast();
			expect(
				screen.queryByRole("textbox", { name: "Project name" }),
			).toBeNull();
		});

		it("says why an icon change was refused", async () => {
			refuse(mockUpdateTrackerProject);
			await open();
			press("Change icon");
			const dialog = await screen.findByRole("dialog");
			fireEvent.click(
				await within(dialog).findByRole("button", { name: "rocket" }),
			);
			await expectControlsGone();
			expectToast();
			expect(screen.queryByRole("dialog")).toBeNull();
		});

		it.each([
			["project", "Delete project", mockDeleteTrackerProject],
			["phase", "Delete phase Persiapan", mockDeleteTrackerPhase],
		])("says why deleting the %s was refused", async (what, opener, mock) => {
			refuse(mock);
			await open();
			press(opener);
			const dialog = screen.getByRole("dialog", {
				name: `Confirm delete ${what}`,
			});
			await pressDelete(dialog);
			await expectControlsGone();
			expectToast();
			expect(screen.queryByRole("dialog")).toBeNull();
			expect(mockNavigate).not.toHaveBeenCalled();
		});

		it("says that a running sprint keeps the project from being deleted", async () => {
			const reason = "End the running sprint before deleting this project.";
			mockDeleteTrackerProject.mockRejectedValueOnce(
				new ApiError(reason, 409, "sprint_running"),
			);
			await open();
			press("Delete project");
			await pressDelete(
				screen.getByRole("dialog", { name: "Confirm delete project" }),
			);
			await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
			expect(mockShowToast.mock.calls).toEqual([[reason, "error"]]);
			expect(mockNavigate).not.toHaveBeenCalled();
		});

		it.each([
			["a new phase", "Add phase", "Create", mockCreateTrackerPhase],
			[
				"a changed phase",
				"Rename phase Persiapan",
				"Save",
				mockUpdateTrackerPhase,
			],
		])("keeps the form of %s and says why it was refused", async (_what, opener, save, mock) => {
			refuse(mock);
			await open();
			press(opener);
			const name = () =>
				screen.getByRole("textbox", { name: "Phase name" }) as HTMLInputElement;
			const start = () => screen.getByLabelText(/start/i) as HTMLInputElement;
			fireEvent.change(name(), { target: { value: "Peluncuran" } });
			fireEvent.change(start(), { target: { value: "2026-12-01" } });
			press(save);
			await expectControlsGone();
			expect(screen.getByRole("alert").textContent).toBe(REASON);
			expect(name().value).toBe("Peluncuran");
			expect(start().value).toBe("2026-12-01");
			expect(mockShowToast).not.toHaveBeenCalled();
		});

		describe("on the Timeline", () => {
			beforeEach(() => {
				vi.setSystemTime(new Date("2026-12-09T12:00:00"));
			});
			afterEach(() => vi.useRealTimers());

			it("keeps the phase form and says why it was refused", async () => {
				refuse(mockCreateTrackerPhase);
				await open("/tracker/p/1?view=timeline");
				press("Add phase");
				const name = () => screen.getByLabelText("Name") as HTMLInputElement;
				fireEvent.change(name(), { target: { value: "GA" } });
				press("Add");
				expect((await screen.findByRole("alert")).textContent).toBe(REASON);
				await waitFor(() => expect(button("Rename project")).toBeNull());
				expect(mockListTrackerProjects).toHaveBeenCalledTimes(2);
				expect(name().value).toBe("GA");
				expect(screen.getByRole("alert").textContent).toBe(REASON);
				press("Cancel");
				expect(button("Add phase")).toBeNull();
			});
		});
	});
});

describe("TrackerProjectPage drag reorder", () => {
	beforeEach(() => {
		mockListWorkItems.mockResolvedValue([
			projectItem({ id: 1, key: "CA-1", phaseId: 9, position: 1024 }),
			projectItem({ id: 2, key: "CA-2", phaseId: 9, position: 2048 }),
			projectItem({ id: 3, key: "CB-1", phaseId: 10, position: 1024 }),
			projectItem({ id: 4, key: "CB-2", phaseId: 10, position: 2048 }),
		]);
		vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
			function (this: Element) {
				const rows = Array.from(
					document.querySelectorAll("[data-sortable-key]"),
				);
				const row =
					this instanceof Element && this.hasAttribute("data-sortable-key")
						? this
						: this.closest("[data-sortable-key]");
				const index =
					row instanceof Element
						? rows.findIndex((candidate) => candidate === row)
						: -1;
				const height = 36;
				const top = index >= 0 ? index * height : 0;
				return {
					width: 400,
					height,
					top,
					left: 0,
					bottom: top + height,
					right: 400,
					x: 0,
					y: top,
					toJSON: () => ({}),
				} as DOMRect;
			},
		);
	});

	afterEach(() => {
		vi.restoreAllMocks();
	});

	it("reloads saved phase order while Board rows stay static", async () => {
		const rows = [1, 2, 3, 4, 5].map((id) => ({
			...projectItem({ id, phaseId: id <= 3 ? 9 : 10, position: id * 1024 }),
			source: id === 2 ? "board" : "tracker",
		}));
		mockListWorkItems.mockImplementation(async () =>
			rows.map((row) => ({ ...row })),
		);
		mockReorderWorkItem.mockImplementationOnce(async (_, key, body) => {
			const moved = rows.find((row) => row.key === key)!;
			const neighbor = rows.find((row) => row.key === body.beforeKey)!;
			moved.position = neighbor.position! + 512;
			return { ...moved };
		});
		const view = render(<TrackerProjectPage />);
		expect(
			(await screen.findByRole("link", { name: /CA-2/ })).getAttribute("href"),
		).toBe("/?task=CA-2");
		expect(screen.queryByRole("button", { name: "Reorder CA-2" })).toBeNull();
		await pressReorder(/reorder ca-1/i, "ArrowDown");
		await waitFor(() =>
			expect(mockReorderWorkItem).toHaveBeenCalledWith(7, "CA-1", {
				beforeKey: "CA-3",
			}),
		);
		view.unmount();
		render(<TrackerProjectPage />);
		await screen.findByTestId("tracker-row-CA-1");
		expect(
			screen.getAllByTestId(/^tracker-row-CA-/).map((el) => el.dataset.testid),
		).toEqual([2, 3, 1, 4, 5].map((id) => `tracker-row-CA-${id}`));
	});

	it("calls reorderTrackerItem with the drop target when a task moves within its phase", async () => {
		mockReorderWorkItem.mockResolvedValue(
			projectItem({ id: 1, key: "CA-1", phaseId: 9, position: 3072 }),
		);
		render(<TrackerProjectPage />);
		await waitFor(() => screen.getByTestId("tracker-row-CA-1"));
		await pressReorder(/reorder ca-1/i, "ArrowDown");
		await waitFor(() =>
			expect(mockReorderWorkItem).toHaveBeenCalledWith(7, "CA-1", {
				beforeKey: "CA-2",
			}),
		);
	});

	it("calls reorderTrackerItem with afterKey when a task moves to the top of its phase", async () => {
		mockReorderWorkItem.mockResolvedValue(
			projectItem({ id: 2, key: "CA-2", phaseId: 9, position: 512 }),
		);
		render(<TrackerProjectPage />);
		await waitFor(() => screen.getByTestId("tracker-row-CA-2"));
		await pressReorder(/reorder ca-2/i, "ArrowUp");
		await waitFor(() =>
			expect(mockReorderWorkItem).toHaveBeenCalledWith(7, "CA-2", {
				afterKey: "CA-1",
			}),
		);
	});

	it("shows the new order optimistically before the request resolves", async () => {
		let resolveReorder: (value: TrackerItem) => void = () => {};
		mockReorderWorkItem.mockImplementation(
			() =>
				new Promise((resolve) => {
					resolveReorder = resolve;
				}),
		);
		render(<TrackerProjectPage />);
		await waitFor(() => screen.getByTestId("tracker-row-CA-1"));
		await pressReorder(/reorder ca-1/i, "ArrowDown");
		await waitFor(() => expect(mockReorderWorkItem).toHaveBeenCalled());
		const order = screen
			.getAllByTestId(/^tracker-row-CA-/)
			.map((row) => row.dataset.testid);
		expect(order).toEqual(["tracker-row-CA-2", "tracker-row-CA-1"]);
		resolveReorder(projectItem({ id: 1, key: "CA-1", phaseId: 9 }));
	});

	it("restores the previous order and shows an error toast when the reorder fails", async () => {
		mockReorderWorkItem.mockRejectedValue(new Error("network down"));
		render(<TrackerProjectPage />);
		await waitFor(() => screen.getByTestId("tracker-row-CA-1"));
		await pressReorder(/reorder ca-1/i, "ArrowDown");
		await waitFor(() => expect(mockShowToast).toHaveBeenCalled());
		expect(mockShowToast.mock.calls[0]?.[1]).toBe("error");
		const order = screen
			.getAllByTestId(/^tracker-row-CA-/)
			.map((row) => row.dataset.testid);
		expect(order).toEqual(["tracker-row-CA-1", "tracker-row-CA-2"]);
	});

	it("never lets a drag inside one phase touch another phase's order or items", async () => {
		render(<TrackerProjectPage />);
		await waitFor(() => screen.getByTestId("tracker-row-CA-1"));
		const phaseBBefore = screen
			.getAllByTestId(/^tracker-row-CB-/)
			.map((row) => row.dataset.testid);

		await pressReorder(/reorder ca-1/i, "ArrowDown");
		await waitFor(() => expect(mockReorderWorkItem).toHaveBeenCalled());

		expect(mockReorderWorkItem).toHaveBeenCalledTimes(1);
		expect(mockReorderWorkItem.mock.calls[0]?.[1]).toBe("CA-1");
		const phaseBAfter = screen
			.getAllByTestId(/^tracker-row-CB-/)
			.map((row) => row.dataset.testid);
		expect(phaseBAfter).toEqual(phaseBBefore);
	});

	it("keeps sibling positions when reordering so two sequential drags sort correctly", async () => {
		mockListWorkItems.mockResolvedValue([
			projectItem({ id: 1, key: "CA-1", phaseId: 9, position: 1024 }),
			projectItem({ id: 2, key: "CA-2", phaseId: 9, position: 2048 }),
			projectItem({ id: 3, key: "CA-3", phaseId: 9, position: 3072 }),
		]);
		mockReorderWorkItem.mockResolvedValueOnce(
			projectItem({ id: 3, key: "CA-3", phaseId: 9, position: 0 }),
		);
		render(<TrackerProjectPage />);
		await waitFor(() => screen.getByTestId("tracker-row-CA-3"));
		await pressReorder(/reorder ca-3/i, "ArrowUp");
		await pressReorder(/reorder ca-3/i, "ArrowUp");
		await waitFor(() => expect(mockReorderWorkItem).toHaveBeenCalledTimes(1));

		mockReorderWorkItem.mockResolvedValueOnce(
			projectItem({ id: 2, key: "CA-2", phaseId: 9, position: 512 }),
		);
		await pressReorder(/reorder ca-2/i, "ArrowUp");
		await waitFor(() => expect(mockReorderWorkItem).toHaveBeenCalledTimes(2));

		const order = screen
			.getAllByTestId(/^tracker-row-CA-/)
			.map((row) => row.dataset.testid);
		expect(order).toEqual([
			"tracker-row-CA-3",
			"tracker-row-CA-2",
			"tracker-row-CA-1",
		]);
	});

	it("rolls back only the failed item when an earlier request fails after a later reorder succeeds", async () => {
		mockListWorkItems.mockResolvedValue([
			projectItem({ id: 1, key: "CA-1", phaseId: 9, position: 1024 }),
			projectItem({ id: 2, key: "CA-2", phaseId: 9, position: 2048 }),
			projectItem({ id: 3, key: "CA-3", phaseId: 9, position: 3072 }),
		]);
		let rejectFirst: (reason?: unknown) => void = () => {};
		mockReorderWorkItem
			.mockImplementationOnce(
				() =>
					new Promise((_resolve, reject) => {
						rejectFirst = reject;
					}),
			)
			.mockResolvedValueOnce(
				projectItem({ id: 3, key: "CA-3", phaseId: 9, position: 2304 }),
			);
		render(<TrackerProjectPage />);
		await waitFor(() => screen.getByTestId("tracker-row-CA-1"));
		await pressReorder(/reorder ca-1/i, "ArrowDown");
		await waitFor(() => expect(mockReorderWorkItem).toHaveBeenCalledTimes(1));
		await pressReorder(/reorder ca-3/i, "ArrowUp");
		await waitFor(() => expect(mockReorderWorkItem).toHaveBeenCalledTimes(2));
		await waitFor(() =>
			expect(
				screen
					.getAllByTestId(/^tracker-row-CA-/)
					.map((row) => row.dataset.testid),
			).toEqual(["tracker-row-CA-2", "tracker-row-CA-3", "tracker-row-CA-1"]),
		);
		rejectFirst(new Error("network down"));
		await waitFor(() =>
			expect(mockShowToast).toHaveBeenCalledWith(
				"Couldn't reorder the task. Check your connection and try again.",
				"error",
			),
		);
		const order = screen
			.getAllByTestId(/^tracker-row-CA-/)
			.map((row) => row.dataset.testid);
		expect(order).toEqual([
			"tracker-row-CA-1",
			"tracker-row-CA-2",
			"tracker-row-CA-3",
		]);
	});

	it("does not roll back a later drag when a superseded response for the same item fails", async () => {
		mockListWorkItems.mockResolvedValue([
			projectItem({ id: 1, key: "CA-1", phaseId: 9, position: 1024 }),
			projectItem({ id: 2, key: "CA-2", phaseId: 9, position: 2048 }),
		]);
		let rejectFirst: (reason?: unknown) => void = () => {};
		mockReorderWorkItem
			.mockImplementationOnce(
				() =>
					new Promise((_resolve, reject) => {
						rejectFirst = reject;
					}),
			)
			.mockResolvedValueOnce(
				projectItem({ id: 1, key: "CA-1", phaseId: 9, position: 512 }),
			);
		render(<TrackerProjectPage />);
		await waitFor(() => screen.getByTestId("tracker-row-CA-1"));
		await pressReorder(/reorder ca-1/i, "ArrowDown");
		await waitFor(() => expect(mockReorderWorkItem).toHaveBeenCalledTimes(1));
		await pressReorder(/reorder ca-1/i, "ArrowUp");
		await waitFor(() => expect(mockReorderWorkItem).toHaveBeenCalledTimes(2));
		await waitFor(() =>
			expect(
				screen
					.getAllByTestId(/^tracker-row-CA-/)
					.map((row) => row.dataset.testid),
			).toEqual(["tracker-row-CA-1", "tracker-row-CA-2"]),
		);
		rejectFirst(new Error("network down"));
		await act(async () => {
			await new Promise((resolve) => setTimeout(resolve, 50));
		});
		const order = screen
			.getAllByTestId(/^tracker-row-CA-/)
			.map((row) => row.dataset.testid);
		expect(order).toEqual(["tracker-row-CA-1", "tracker-row-CA-2"]);
	});

	it("shows the reorder grip on row hover when reordering is enabled", async () => {
		render(<TrackerProjectPage />);
		await waitFor(() => screen.getByTestId("tracker-row-CA-1"));
		const grip = screen.getByRole("button", { name: /reorder ca-1/i });
		expect(grip).toBeTruthy();
		expect(grip.getAttribute("aria-label")).toBe("Reorder CA-1");
	});
});

describe("TrackerProjectPage timeline view (#237)", () => {
	beforeEach(() => {
		vi.setSystemTime(new Date("2026-12-09T12:00:00"));
		mockListWorkItems.mockResolvedValue([
			projectItem({
				id: 1,
				key: "CA-1",
				title: "Survey",
				phaseId: 9,
				startDate: "2026-12-08",
				endDate: "2026-12-10",
				status: inProgress,
			}),
		]);
	});
	afterEach(() => vi.useRealTimers());

	it("uses the same phase colors in List and Timeline, including the bar fill", async () => {
		const phases = [
			{
				id: 9,
				name: "Persiapan",
				title: "Survey",
				surface: "bg-cat-mint-100",
				ink: "text-cat-mint-700",
				roadmap: "[--roadmap-accent:var(--color-cat-mint-500)]",
			},
			{
				id: 10,
				name: "Pengembangan",
				title: "Build",
				surface: "bg-cat-peach-100",
				ink: "text-cat-peach-700",
				roadmap: "[--roadmap-accent:var(--color-cat-peach-500)]",
			},
			{
				id: null,
				name: "No phase",
				title: "Publish",
				surface: "bg-neutral-100",
				ink: "text-neutral-700",
				roadmap: "[--roadmap-accent:var(--color-neutral-500)]",
			},
		];
		mockListWorkItems.mockResolvedValueOnce(
			phases.map(({ id, title }, index) =>
				projectItem({
					id: index + 1,
					key: `CA-${index + 1}`,
					title,
					phaseId: id,
					startDate: "2026-12-08",
					endDate: "2026-12-10",
					status: done,
				}),
			),
		);
		render(<TrackerProjectPage />);
		await screen.findByTestId("phase-Persiapan");

		for (const { name, surface, ink } of phases) {
			const section = screen.getByTestId(`phase-${name}`);
			expect(section.classList.contains(surface)).toBe(true);
			const progress = within(section).getByRole("progressbar");
			expect(progress.firstElementChild?.classList.contains(ink)).toBe(true);
		}

		fireEvent.click(screen.getByRole("button", { name: "Timeline" }));
		for (const { name, title, surface, ink, roadmap } of phases) {
			const [sidebar, timeline] = await screen.findAllByRole("group", {
				name,
			});
			const dot = within(sidebar).getByTestId("gantt-phase-dot");
			expect(dot.classList.contains(surface.replace("-100", "-500"))).toBe(
				true,
			);
			const bar = within(timeline).getByRole("button", {
				name: new RegExp(`${title}: .*100% done`),
			});
			expect(bar.classList.contains(roadmap)).toBe(true);
			expect(bar.classList.contains(ink)).toBe(true);
			expect((bar.firstElementChild as HTMLElement | null)?.style.width).toBe(
				"100%",
			);
		}
	});

	it("opens an item from its timeline bar", async () => {
		render(<TrackerProjectPage />, ["/projects/1?view=timeline"]);
		fireEvent.click(
			await screen.findByRole("button", { name: /CA-1 Survey: Dec 8/ }),
		);
		expect(mockNavigate).toHaveBeenCalledWith(
			"/projects/1?view=timeline&task=CA-1",
			{ replace: false, state: { taskOverPage: true } },
		);
	});

	const dragSurveyTwoDays = async (from = /CA-1 Survey: Dec 8 to Dec 10/) => {
		const bar = await screen.findByRole("button", { name: from });
		fireEvent.mouseDown(bar, { button: 0, clientX: 100, clientY: 10 });
		fireEvent.mouseMove(document, { clientX: 148, clientY: 10 });
		fireEvent.mouseMove(document, { clientX: 196, clientY: 10 });
		fireEvent.mouseUp(document, { clientX: 196, clientY: 10 });
	};

	it("moves a dragged bar at once, then shows the other person's dates after a conflict", async () => {
		let reject: (err: unknown) => void = () => {};
		mockUpdateWorkItem.mockReturnValueOnce(
			new Promise((_, r) => {
				reject = r;
			}),
		);
		render(<TrackerProjectPage />, ["/projects/1?view=timeline"]);
		await dragSurveyTwoDays();
		await waitFor(() =>
			expect(mockUpdateWorkItem).toHaveBeenCalledWith(7, "CA-1", {
				startDate: "2026-12-10",
				endDate: "2026-12-12",
				version: 1,
			}),
		);
		expect(
			await screen.findByRole("button", {
				name: /CA-1 Survey: Dec 10 to Dec 12/,
			}),
		).toBeTruthy();

		mockListWorkItems.mockResolvedValue([
			projectItem({
				id: 1,
				key: "CA-1",
				title: "Survey",
				phaseId: 9,
				startDate: "2026-12-09",
				endDate: "2026-12-11",
				status: inProgress,
				version: 2,
			}),
		]);
		reject(new ApiError("conflict", 409, "version_conflict"));
		await waitFor(() =>
			expect(mockShowToast).toHaveBeenCalledWith(
				"Someone else updated this item first — refreshed.",
				"warning",
			),
		);
		expect(
			await screen.findByRole("button", {
				name: /CA-1 Survey: Dec 9 to Dec 11/,
			}),
		).toBeTruthy();
		// The drag library swallows clicks for 50 ms after a drop.
		await new Promise((resolve) => setTimeout(resolve, 60));
	});

	const survey = (startDate: string, endDate: string, version: number) =>
		projectItem({
			id: 1,
			key: "CA-1",
			title: "Survey",
			phaseId: 9,
			startDate,
			endDate,
			status: inProgress,
			version,
		});

	it("saves a second drag after the first, with the first save's version", async () => {
		let resolveFirst: (item: unknown) => void = () => {};
		mockUpdateWorkItem
			.mockReturnValueOnce(
				new Promise((resolve) => {
					resolveFirst = resolve;
				}),
			)
			.mockResolvedValueOnce(survey("2026-12-12", "2026-12-14", 3));
		render(<TrackerProjectPage />, ["/projects/1?view=timeline"]);
		await dragSurveyTwoDays();
		await new Promise((resolve) => setTimeout(resolve, 60));
		await dragSurveyTwoDays(/CA-1 Survey: Dec 10 to Dec 12/);
		await new Promise((resolve) => setTimeout(resolve, 20));
		expect(mockUpdateWorkItem).toHaveBeenCalledTimes(1);

		resolveFirst(survey("2026-12-10", "2026-12-12", 2));
		await waitFor(() => expect(mockUpdateWorkItem).toHaveBeenCalledTimes(2));
		expect(mockUpdateWorkItem).toHaveBeenLastCalledWith(7, "CA-1", {
			startDate: "2026-12-12",
			endDate: "2026-12-14",
			version: 2,
		});
		expect(
			await screen.findByRole("button", {
				name: /CA-1 Survey: Dec 12 to Dec 14/,
			}),
		).toBeTruthy();
		expect(mockShowToast).not.toHaveBeenCalled();
		await new Promise((resolve) => setTimeout(resolve, 60));
	});

	it("keeps a dragged bar's new dates when a reload lands before its save", async () => {
		let reload: ((e: { type: string }) => void) | undefined;
		mockUseBoard.mockReturnValue({
			subscribeTrackerEvents: (cb: (e: { type: string }) => void) => {
				reload = cb;
				return () => {};
			},
		});
		let resolveSave: (item: unknown) => void = () => {};
		mockUpdateWorkItem.mockReturnValueOnce(
			new Promise((resolve) => {
				resolveSave = resolve;
			}),
		);
		render(<TrackerProjectPage />, ["/projects/1?view=timeline"]);
		await dragSurveyTwoDays();
		await screen.findByRole("button", {
			name: /CA-1 Survey: Dec 10 to Dec 12/,
		});

		reload?.({ type: "card.updated" });
		await waitFor(() => expect(mockListWorkItems).toHaveBeenCalledTimes(2));
		await new Promise((resolve) => setTimeout(resolve, 20));
		expect(
			screen.getByRole("button", { name: /CA-1 Survey: Dec 10 to Dec 12/ }),
		).toBeTruthy();

		resolveSave(survey("2026-12-10", "2026-12-12", 2));
		await new Promise((resolve) => setTimeout(resolve, 60));
	});

	it("puts a dragged bar back and shows an error when saving fails", async () => {
		mockUpdateWorkItem.mockRejectedValueOnce(new TypeError("offline"));
		render(<TrackerProjectPage />, ["/projects/1?view=timeline"]);
		await dragSurveyTwoDays();
		await waitFor(() =>
			expect(mockShowToast).toHaveBeenCalledWith(
				"Couldn't change the dates. Check your connection and try again.",
				"error",
			),
		);
		expect(
			await screen.findByRole("button", {
				name: /CA-1 Survey: Dec 8 to Dec 10/,
			}),
		).toBeTruthy();
		await new Promise((resolve) => setTimeout(resolve, 60));
	});

	it("switches between list and timeline", async () => {
		render(<TrackerProjectPage />);
		await screen.findByTestId("phase-Persiapan");
		const view = screen.getByRole("group", { name: "View" });
		expect(
			within(view)
				.getByRole("button", { name: "Planning" })
				.getAttribute("aria-pressed"),
		).toBe("true");
		const timeline = within(view).getByRole("button", { name: "Timeline" });
		timeline.focus();
		fireEvent.click(timeline);
		expect(
			await screen.findByRole("button", {
				name: /CA-1 Survey: Dec 8 to Dec 10/,
			}),
		).toBeTruthy();
		expect(document.activeElement).toBe(timeline);
		fireEvent.click(within(view).getByRole("button", { name: "Planning" }));
		expect(screen.queryByRole("button", { name: /CA-1 Survey: Dec/ })).toBe(
			null,
		);
	});

	it("opens the timeline from ?view=timeline and moves through weeks", async () => {
		render(<TrackerProjectPage />, ["/projects/1?view=timeline"]);
		await screen.findByRole("button", { name: /CA-1 Survey/ });
		const navigation = within(
			screen.getByRole("group", { name: "Calendar navigation" }),
		);
		expect(navigation.getByText("Dec 7 to Dec 20")).toBeTruthy();
		expect(navigation.getByText(/today is Dec 9/)).toBeTruthy();
		expect(screen.getAllByTestId("timeline-today").length).toBeGreaterThan(0);

		fireEvent.click(navigation.getByRole("button", { name: "Next" }));
		expect(navigation.getByText("Dec 21 to Jan 3")).toBeTruthy();
		expect(navigation.queryByText(/today is/)).toBe(null);
		expect(screen.getAllByTestId("gantt-week")[0].textContent).toBe(
			"Dec 21 – Dec 27",
		);
		expect(screen.queryAllByTestId("timeline-today")).toHaveLength(0);
		fireEvent.click(navigation.getByRole("button", { name: "Previous" }));
		fireEvent.click(navigation.getByRole("button", { name: "Previous" }));
		expect(navigation.getByText("Nov 23 to Dec 6")).toBeTruthy();
		fireEvent.click(navigation.getByRole("button", { name: "Today" }));
		expect(navigation.getByText("Dec 7 to Dec 20")).toBeTruthy();

		const zoom = screen.getByRole("group", { name: "Zoom" });
		fireEvent.click(within(zoom).getByRole("button", { name: "4 weeks" }));
		expect(navigation.getByText("Dec 7 to Jan 3")).toBeTruthy();
		fireEvent.click(navigation.getByRole("button", { name: "Next" }));
		expect(navigation.getByText("Jan 4 to Jan 31")).toBeTruthy();
	});
});

describe("TrackerProjectPage Board view (#480)", () => {
	const boardCard = {
		id: 41,
		key: "CA-41",
		columnId: 1,
		title: "Survey",
		description: "",
		position: 1,
		version: 1,
		createdAt: "2026-08-01T00:00:00Z",
		updatedAt: "2026-08-01T00:00:00Z",
		startedAt: null,
		doneAt: null,
		dueDate: null,
		assignees: [],
		projectId: 1,
	};
	beforeEach(() => {
		mockUseBoard.mockReturnValue({
			setColumns: vi.fn(),
			loadError: false,
			refresh: vi.fn(async () => {}),
			cancelScheduledRefresh: vi.fn(),
			saveCard: vi.fn(async () => "saved"),
			deleteCard: vi.fn(async () => {}),
			subscribeTrackerEvents: vi.fn(() => () => {}),
			subscribeCardEvents: vi.fn(() => () => {}),
			columns: [
				{
					id: 1,
					title: "Ready",
					position: 1,
					wipLimit: null,
					policy: "",
					isDone: false,
					statusRole: "backlog",
					isSignable: false,
					signableAssigneeId: null,
					color: null,
					cards: [boardCard, { ...boardCard, id: 42, projectId: 2 }],
				},
			],
		});
	});
	const viewButtons = () =>
		within(screen.getByRole("group", { name: "View" })).getAllByRole("button");
	const pressed = () =>
		viewButtons()
			.filter((button) => button.getAttribute("aria-pressed") === "true")
			.map((button) => button.textContent);

	it("offers Planning, Board, List, Timeline, Overview and Reports, and an old link still opens List", async () => {
		render(<TrackerProjectPage />, ["/projects/1"]);
		await screen.findByTestId("phase-Persiapan");
		expect(viewButtons().map((button) => button.textContent)).toEqual([
			"Planning",
			"Board",
			"Timeline",
			"Overview",
			"Reports",
		]);
		expect(pressed()).toEqual(["Planning"]);
		expect(screen.queryByRole("region", { name: "Ready" })).toBeNull();
	});

	it("opens the project report from its URL", async () => {
		apiMock.getMetrics.mockResolvedValue({ wipCount: 2 });
		apiMock.getMetricsHistory.mockResolvedValue({ weeks: [] });
		const workload = vi
			.spyOn(workloadApi, "get")
			.mockResolvedValue({ members: [], unassigned: 0 });
		try {
			render(<TrackerProjectPage />, ["/projects/1?view=reports"]);
			const reports = await screen.findByRole("region", {
				name: "Project reports",
			});
			expect(await within(reports).findByText("2 in progress")).toBeTruthy();
		} finally {
			workload.mockRestore();
		}
	});

	it("shows Overview for ?view=overview and keeps an assignee the epic filter would hide", async () => {
		mockListTrackerProjects.mockResolvedValue([
			{ ...project, sprintsEnabled: true },
		]);
		apiMock.listTrackerSprints.mockResolvedValue({
			sprints: [makeSprint({ id: 70, name: "Parked", state: "planned" })],
		});
		apiMock.listTrackerEpics.mockResolvedValue({
			epics: [makeEpic({ id: 40, title: "Checkout" })],
		});
		mockListWorkItems.mockResolvedValue([
			projectItem({
				id: 1,
				epicId: 40,
				assignees: [{ id: 1, username: "ada", displayName: "Ada" }],
			}),
			projectItem({
				id: 2,
				epicId: null,
				assignees: [{ id: 2, username: "kept", displayName: "Kept" }],
			}),
		]);
		render(<TrackerProjectPage />, ["/projects/1?view=overview&epic=40"]);
		expect(
			await screen.findByRole("textbox", { name: "Description" }),
		).toBeTruthy();
		expect(screen.queryByText("No description yet.")).toBeNull();
		expect(screen.getByText("Kept")).toBeTruthy();
		expect(screen.getByText("Ada")).toBeTruthy();
		expect(screen.queryByTestId("phase-Persiapan")).toBeNull();
		const epicLink = await screen.findByRole("link", { name: /Checkout/ });
		expect(epicLink.getAttribute("href") ?? "").toMatch(/\?view=list&epic=40$/);
		expect(screen.getByRole("region", { name: "Phases" })).toBeTruthy();
		const sprintLink = await screen.findByRole("link", { name: "Parked" });
		expect(sprintLink.getAttribute("href") ?? "").toMatch(/\?view=planning$/);
	});

	it("shows Overview for ?view=overview to a member without an editor", async () => {
		mockListTrackerProjects.mockResolvedValue([member]);
		render(<TrackerProjectPage />, ["/projects/1?view=overview"]);
		expect(await screen.findByText("No description yet.")).toBeTruthy();
		expect(screen.queryByRole("textbox", { name: "Description" })).toBeNull();
	});

	it("opens this project's Board from ?view=board, without the phase list", async () => {
		render(<TrackerProjectPage />, ["/projects/1?view=board"]);
		const column = await screen.findByRole("region", { name: "Ready" });
		expect(within(column).getAllByText("Survey")).toHaveLength(1);
		expect(pressed()).toEqual(["Board"]);
		expect(screen.queryByTestId("phase-Persiapan")).toBeNull();
	});

	it("puts only this project's tasks without a column in Unplaced", async () => {
		const item = (id: number, overrides: object) => ({
			...projectItem({ id, title: `Task ${id}` }),
			source: "tracker",
			...overrides,
		});
		mockListWorkItems.mockResolvedValue([
			item(51, {}),
			item(52, { projectId: 2 }),
			item(53, { projectId: null }),
			item(41, { source: "board", columnId: 1 }),
		]);
		render(<TrackerProjectPage />, ["/projects/1?view=board"]);
		const group = await screen.findByRole("region", { name: "Unplaced" });
		expect(
			within(group)
				.getAllByRole("link")
				.map((link) => link.getAttribute("href")),
		).toEqual(["/projects/1?view=board&task=CA-51"]);
	});

	it("falls back to List for a view it does not know", async () => {
		render(<TrackerProjectPage />, ["/projects/1?view=sprint"]);
		await screen.findByTestId("phase-Persiapan");
		expect(pressed()).toEqual(["Planning"]);
	});

	it("keeps the view in the URL and the focus on the clicked button", async () => {
		const search = () => screen.getByTestId("search").textContent;
		function Search() {
			return <output data-testid="search">{useLocation().search}</output>;
		}
		render(
			<>
				<TrackerProjectPage />
				<Search />
			</>,
			["/projects/1"],
		);
		await screen.findByTestId("phase-Persiapan");
		const [planning, board, timeline] = viewButtons();
		board.focus();
		fireEvent.click(board);
		expect(await screen.findByRole("region", { name: "Ready" })).toBeTruthy();
		expect(search()).toBe("?view=board");
		expect(document.activeElement).toBe(board);
		fireEvent.click(timeline);
		expect(search()).toBe("?view=timeline");
		fireEvent.click(planning);
		groupBy("phase");
		expect(search()).toBe("?view=list");
		expect(screen.queryByRole("region", { name: "Ready" })).toBeNull();
		expect(await screen.findByTestId("phase-Persiapan")).toBeTruthy();
	});
});

describe("TrackerProjectPage empty Timeline (#471)", () => {
	it("opens the new-task dialog from the empty state", async () => {
		mockListTrackerProjects.mockResolvedValue([{ ...project, phases: [] }]);
		mockListWorkItems.mockResolvedValue([]);
		render(<TrackerProjectPage />, ["/projects/1?view=timeline"]);
		await screen.findByRole("heading", {
			name: "Nothing on the timeline yet",
		});
		fireEvent.click(screen.getByRole("button", { name: "Add task" }));
		expect(await screen.findByRole("dialog")).toBeTruthy();
	});
});

describe("TrackerProjectPage Planning view (#475)", () => {
	const PLANNING = ["/projects/1?view=planning"];
	const pick = async (name: string) => {
		fireEvent.click(screen.getByRole("button", { name: /^Filter by epic/ }));
		const picker = within(
			await screen.findByRole("dialog", { name: "Filter by epic" }),
		);
		fireEvent.click(await picker.findByRole("button", { name }));
	};
	/** Opens the drawer of CA-40 from the filter's list. */
	const details = async () => {
		await pick("Open details of CA-40");
		return within(await screen.findByRole("dialog", { name: "CA-40" }));
	};

	it.each([
		false,
		true,
	])("creates and edits an Epic with sprint planning %s", async (sprintsEnabled) => {
		mockListTrackerProjects.mockResolvedValue([{ ...project, sprintsEnabled }]);
		const stored: ReturnType<typeof makeEpic>[] = [];
		apiMock.listTrackerEpics.mockImplementation(async () => ({
			epics: [...stored],
		}));
		apiMock.createTrackerEpic.mockImplementation(
			async (_ws, _project, body) => {
				stored.push(makeEpic({ id: 40, ...body }));
				return stored[0];
			},
		);
		apiMock.updateTrackerEpic.mockImplementation(
			async (_ws, _id, { version, ...changes }) => {
				stored[0] = { ...stored[0], ...changes, version: version + 1 };
				return stored[0];
			},
		);
		const view = render(<TrackerProjectPage />);
		await screen.findByRole("heading", { name: "Rilis v2" });
		fireEvent.click(screen.getByRole("button", { name: "Planning" }));
		await pick("New epic");
		const create = within(
			await screen.findByRole("dialog", { name: "New epic" }),
		);
		fireEvent.change(create.getByLabelText("Title"), {
			target: { value: "Checkout" },
		});
		fireEvent.change(create.getByLabelText("Description"), {
			target: { value: "Pay in one step" },
		});
		fireEvent.click(create.getByRole("button", { name: "Create epic" }));

		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
		expect(apiMock.createTrackerEpic).toHaveBeenCalledWith(7, 1, {
			title: "Checkout",
			description: "Pay in one step",
		});

		const edit = await details();
		expect(edit.getByDisplayValue("Pay in one step")).toBeTruthy();
		fireEvent.change(edit.getByLabelText("Title"), {
			target: { value: "Fast checkout" },
		});
		fireEvent.click(edit.getByRole("button", { name: "Close" }));
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
		expect(apiMock.updateTrackerEpic).toHaveBeenCalledWith(7, 40, {
			version: 1,
			title: "Fast checkout",
		});

		view.unmount();
		render(<TrackerProjectPage />, PLANNING);
		await screen.findByRole("button", { name: /^Filter by epic/ });
		expect((await details()).getByDisplayValue("Fast checkout")).toBeTruthy();
	});

	it("shows the new progress when the last task finishes, and leaves the Epic alone", async () => {
		const tasks = [
			projectItem({ id: 1, epicId: 40, status: done }),
			projectItem({ id: 2, epicId: 40, status: inProgress }),
		];
		mockListWorkItems.mockImplementation(async () => [...tasks]);
		apiMock.listTrackerEpics.mockResolvedValue({
			epics: [makeEpic({ id: 40, state: "in_progress" })],
		});
		let emit: (event: { type: string }) => void = () => {};
		mockUseBoard.mockReturnValue({
			subscribeTrackerEvents: (handler: typeof emit) => {
				emit = handler;
				return () => {};
			},
		});
		render(<TrackerProjectPage />, PLANNING);
		await screen.findByRole("region", { name: "Open tasks" });
		const epic = await details();
		expect(epic.getByText("1 of 2 tasks")).toBeTruthy();
		tasks[1] = { ...tasks[1], status: done, version: 2 };
		act(() => emit({ type: "tracker.updated" }));
		await epic.findByText("2 of 2 tasks");
		expect((epic.getByLabelText("State") as HTMLSelectElement).value).toBe(
			"in_progress",
		);
		expect(apiMock.updateTrackerEpic).not.toHaveBeenCalled();
	});

	it("shows what others changed after a project event", async () => {
		apiMock.listTrackerEpics.mockResolvedValueOnce({ epics: [] });
		mockListTrackerProjects.mockImplementation(async () => [{ ...project }]);
		let emit: (event: { type: string }) => void = () => {};
		mockUseBoard.mockReturnValue({
			subscribeTrackerEvents: (handler: typeof emit) => {
				emit = handler;
				return () => {};
			},
		});
		render(<TrackerProjectPage />, PLANNING);
		await screen.findByRole("region", { name: "Open tasks" });
		await waitFor(() => expect(apiMock.listTrackerEpics).toHaveBeenCalled());
		apiMock.listTrackerEpics.mockResolvedValue({
			epics: [makeEpic({ id: 40 })],
		});
		act(() => emit({ type: "tracker.project.updated" }));
		await details();
	});

	it("shows a sprint someone else created, and none while planning is off (#409)", async () => {
		let sprintsEnabled = false;
		mockListTrackerProjects.mockImplementation(async () => [
			{ ...project, sprintsEnabled },
		]);
		let emit: (event: { type: string }) => void = () => {};
		mockUseBoard.mockReturnValue({
			subscribeTrackerEvents: (handler: typeof emit) => {
				emit = handler;
				return () => {};
			},
		});
		render(<TrackerProjectPage />, PLANNING);
		await screen.findByRole("region", { name: "Open tasks" });
		expect(screen.queryByRole("heading", { name: /sprints/i })).toBeNull();

		sprintsEnabled = true;
		act(() => emit({ type: "tracker.project.updated" }));
		await screen.findByText(/No sprints yet/);
		expect(screen.queryByRole("region", { name: "Open tasks" })).toBeNull();
		apiMock.listTrackerSprints.mockResolvedValue({
			sprints: [makeSprint({ id: 60 })],
		});
		act(() => emit({ type: "tracker.project.updated" }));
		await screen.findByRole("region", { name: "Sprint 1" });
	});

	it("creates a task in the Epic it was added from", async () => {
		apiMock.listTrackerEpics.mockResolvedValue({
			epics: [makeEpic({ id: 40, title: "Checkout" })],
		});
		render(<TrackerProjectPage />, PLANNING);
		await screen.findByRole("region", { name: "Open tasks" });
		const epic = await details();
		fireEvent.click(epic.getByRole("button", { name: "Add task" }));
		await screen.findByRole("button", { name: "Epic: Checkout" });
		fireEvent.change(screen.getByRole("combobox", { name: "Item title" }), {
			target: { value: "Pay" },
		});
		fireEvent.click(screen.getByRole("button", { name: "Create item" }));
		await waitFor(() =>
			expect(mockCreateWorkItem.mock.lastCall?.[1]).toMatchObject({
				projectId: 1,
				epicId: 40,
			}),
		);
	});

	it("closes an open dialog when the page moves to another project", async () => {
		mockListTrackerProjects.mockResolvedValue([
			project,
			makeProject({ id: 2, name: "Support" }),
		]);
		const { rerender } = render(<TrackerProjectPage />, PLANNING);
		await screen.findByRole("region", { name: "Open tasks" });
		await pick("New epic");
		await screen.findByRole("dialog", { name: "New epic" });
		mockUseParams.mockReturnValue({ projectId: "2" });
		rerender(<TrackerProjectPage />);
		await screen.findByRole("heading", { name: "Support" });
		expect(screen.queryByRole("dialog")).toBeNull();
	});
});

describe("TrackerProjectPage Epic filter and grouping (#475)", () => {
	const board = {
		id: 41,
		key: "CA-1",
		columnId: 1,
		title: "Pay form",
		description: "",
		position: 1,
		version: 1,
		createdAt: "2026-08-01T00:00:00Z",
		updatedAt: "2026-08-01T00:00:00Z",
		startedAt: null,
		doneAt: null,
		dueDate: null,
		assignees: [],
		projectId: 1,
		epicId: 40,
	};
	/** Two phases share Checkout; Loose has no Epic. */
	const tasks = [
		{ id: 1, title: "Pay form", phaseId: 9, epicId: 40, source: "board" },
		{ id: 2, title: "Receipt", phaseId: 10, epicId: 40, source: "tracker" },
		{ id: 3, title: "Night mode", phaseId: 9, epicId: 41, source: "tracker" },
		{ id: 4, title: "Loose", phaseId: null, epicId: null, source: "tracker" },
	];
	const ALL = tasks.map((task) => task.title);
	const shownTasks = () =>
		ALL.filter((title) => screen.queryAllByText(title).length);

	function Search() {
		return <output data-testid="search">{useLocation().search}</output>;
	}
	const search = () => screen.getByTestId("search").textContent;
	const open = (url: string) =>
		render(
			<>
				<TrackerProjectPage />
				<Search />
			</>,
			[url],
		);
	const filterField = () =>
		screen.findByLabelText("Filter by Epic") as Promise<HTMLSelectElement>;
	const filterBy = async (value: string) =>
		fireEvent.change(await filterField(), { target: { value } });
	const view = (name: string) =>
		fireEvent.click(
			within(screen.getByRole("group", { name: "View" })).getByRole("button", {
				name,
			}),
		);

	beforeEach(() => {
		mockListWorkItems.mockResolvedValue(
			tasks.map((task) =>
				projectItem({ ...task, status: inProgress } as Parameters<
					typeof projectItem
				>[0]),
			),
		);
		apiMock.listTrackerEpics.mockResolvedValue({
			epics: [
				makeEpic({ id: 40, key: "CA-90", title: "Checkout" }),
				makeEpic({ id: 41, key: "CA-91", title: "Dark theme", state: "done" }),
			],
		});
		mockUseBoard.mockReturnValue({
			setColumns: vi.fn(),
			loadError: false,
			refresh: vi.fn(async () => {}),
			cancelScheduledRefresh: vi.fn(),
			saveCard: vi.fn(async () => "saved"),
			deleteCard: vi.fn(async () => {}),
			subscribeTrackerEvents: vi.fn(() => () => {}),
			subscribeCardEvents: vi.fn(() => () => {}),
			columns: [
				{
					id: 1,
					title: "Ready",
					position: 1,
					wipLimit: null,
					policy: "",
					isDone: false,
					statusRole: "backlog",
					isSignable: false,
					signableAssigneeId: null,
					color: null,
					cards: [board],
				},
			],
		});
	});

	it("opens legacy List links inside Planning and switches to flat and sprint layouts", async () => {
		open("/projects/1?view=list&group=epic");
		await screen.findByTestId("phase-CA-90 Checkout");
		expect(
			screen.getByRole("button", { name: "Planning", pressed: true }),
		).toBeTruthy();
		groupBy("none");
		expect(shownTasks()).toEqual(ALL);
		expect(screen.queryByTestId("phase-CA-90 Checkout")).toBeNull();
		groupBy("sprint");
		expect(search()).toBe("?view=planning");
	});
	it("groups Planning by phase or by Epic, with a group for tasks without one", async () => {
		open("/projects/1");
		await filterField();
		expect(screen.getByTestId("phase-Persiapan")).toBeTruthy();

		groupBy("epic");
		expect(search()).toBe("?view=list&group=epic");
		const group = (name: string) => within(screen.getByTestId(`phase-${name}`));
		expect(group("CA-90 Checkout").getByText("Pay form")).toBeTruthy();
		expect(group("CA-90 Checkout").getByText("Receipt")).toBeTruthy();
		expect(group("CA-90 Checkout").queryByText("Night mode")).toBeNull();
		expect(group("CA-91 Dark theme").getByText("Night mode")).toBeTruthy();
		expect(group("No Epic").getByText("Loose")).toBeTruthy();
		expect(screen.queryByTestId("phase-Persiapan")).toBeNull();
		groupBy("phase");
		expect(search()).toBe("?view=list");
		expect(screen.getByTestId("phase-Persiapan")).toBeTruthy();
	});

	it("filters Board, List and Timeline, and keeps the filter across views and a reload", async () => {
		const first = open("/projects/1");
		await filterBy("40");
		expect(search()).toBe("?epic=40");
		expect(shownTasks()).toEqual(["Pay form", "Receipt"]);

		view("Timeline");
		expect(shownTasks()).toEqual(["Pay form", "Receipt"]);
		view("Board");
		const column = await screen.findByRole("region", { name: "Ready" });
		expect(within(column).getByText("Pay form")).toBeTruthy();
		const unplaced = within(screen.getByRole("region", { name: "Unplaced" }));
		expect(
			unplaced.getAllByRole("link").map((link) => link.getAttribute("href")),
		).toEqual(["/projects/1?epic=40&view=board&task=CA-2"]);
		view("Planning");
		expect(screen.queryByLabelText("Filter by Epic")).toBeNull();
		view("Timeline");
		const url = `/projects/1${search()}`;
		expect(url).toContain("epic=40");

		first.unmount();
		open(url);
		expect((await filterField()).value).toBe("40");
		expect(shownTasks()).toEqual(["Pay form", "Receipt"]);
	});

	it("keeps several Epics for Planning and shows all tasks elsewhere (#602)", async () => {
		open("/projects/1?view=list&epic=40,41&status=1&assignee=none");
		expect((await filterField()).value).toBe("");
		expect(shownTasks()).toEqual(ALL);
		view("Planning");
		screen.getByRole("button", { name: "Filter by epic: 2 epics" });
	});

	it.each([
		["an open Epic", 40, false, 40],
		["a Done Epic", 41, false, undefined],
		["an Epic that did not load", 40, true, 40],
	])("adds a card on a Board filtered to %s (#602)", async (_name, epic, fails, sent) => {
		if (fails) apiMock.listTrackerEpics.mockRejectedValue(new Error("down"));
		open(`/projects/1?view=board&epic=${epic}`);
		const column = await screen.findByRole("region", { name: "Ready" });
		apiMock.createCard.mockResolvedValue(board);
		fireEvent.click(within(column).getByRole("button", { name: "Add card" }));
		const title = await within(column).findByRole("combobox");
		fireEvent.change(title, { target: { value: "Pay" } });
		fireEvent.keyDown(title, { key: "Enter" });
		await waitFor(() => expect(apiMock.createCard).toHaveBeenCalled());
		expect(apiMock.createCard.mock.lastCall?.[1].epicId).toBe(sent);
	});

	it("starts a task from Timeline outside a Done Epic (#602)", async () => {
		mockListWorkItems.mockResolvedValue([]);
		mockListTrackerProjects.mockResolvedValue([{ ...project, phases: [] }]);
		open("/projects/1?view=timeline&epic=41");
		await filterField();
		fireEvent.click(await screen.findByRole("button", { name: "Add task" }));
		fireEvent.change(
			await screen.findByRole("combobox", { name: "Item title" }),
			{ target: { value: "Pay" } },
		);
		fireEvent.click(screen.getByRole("button", { name: "Create item" }));
		await waitFor(() => expect(mockCreateWorkItem).toHaveBeenCalled());
		expect(mockCreateWorkItem.mock.lastCall?.[1].epicId ?? null).toBeNull();
	});

	it("shows the tasks without an Epic on Board, List and Timeline", async () => {
		open("/projects/1?epic=none");
		await filterField();
		expect(shownTasks()).toEqual(["Loose"]);
		view("Timeline");
		expect(shownTasks()).toEqual(["Loose"]);
		view("Board");
		const unplaced = within(
			await screen.findByRole("region", { name: "Unplaced" }),
		);
		expect(unplaced.getAllByRole("link")).toHaveLength(1);
		expect(screen.queryByText("Pay form")).toBeNull();
	});

	it("shows only the filtered group when grouped by Epic", async () => {
		open("/projects/1?group=epic&epic=40");
		await screen.findByTestId("phase-CA-90 Checkout");
		expect(screen.queryByTestId("phase-No Epic")).toBeNull();
		expect(screen.queryByTestId("phase-CA-91 Dark theme")).toBeNull();
	});

	it("never shows an Epic as a task", async () => {
		open("/projects/1");
		await filterField();
		const list = () =>
			within(
				screen.getByRole("group", { name: /Filter items by/ }).parentElement!,
			);
		expect(list().queryByText(/Checkout|CA-90/)).toBeNull();
		expect(
			list().getByRole("button", { name: /All items/ }).textContent,
		).toContain("4");
		view("Timeline");
		expect(screen.queryAllByText(/^Checkout|^CA-90$/)).toEqual([]);
		view("Board");
		const region = await screen.findByRole("region", { name: "Unplaced" });
		expect(within(region).getAllByRole("link")).toHaveLength(3);
		expect(within(region).queryByText(/Checkout/)).toBeNull();
	});

	it("ignores an Epic that is gone, but waits for the list before it does", async () => {
		open("/projects/1?epic=999");
		await waitFor(async () => expect((await filterField()).value).toBe(""));
		expect(shownTasks()).toEqual(ALL);
	});

	it("still filters, and says by what, when the Epics cannot be loaded", async () => {
		apiMock.listTrackerEpics.mockRejectedValue(new Error("offline"));
		open("/projects/1?epic=40&group=epic");
		expect((await filterField()).selectedOptions[0].textContent).toBe(
			"Selected Epic",
		);
		await screen.findByText("Couldn't load this project's Epics.");
		groupBy("phase");
		expect(shownTasks()).toEqual(["Pay form", "Receipt"]);
	});

	it("keeps grouping available without Epics", async () => {
		apiMock.listTrackerEpics.mockResolvedValue({ epics: [] });
		const first = open("/projects/1");
		await screen.findByTestId("phase-Persiapan");
		expect(screen.queryByLabelText("Filter by Epic")).toBeNull();
		expect(screen.getByRole("combobox", { name: "Group by" })).toBeTruthy();
		first.unmount();
		open("/projects/1?group=epic");
		await screen.findByRole("combobox", { name: "Group by" });
		groupBy("phase");
		expect(search()).toBe("?view=list");
	});

	it("says that nothing matches and offers a way out", async () => {
		mockListWorkItems.mockResolvedValue([
			projectItem({ id: 4, title: "Loose", epicId: null }),
		]);
		open("/projects/1?epic=40");
		await screen.findByText("No tasks match this Epic filter.");
		expect(screen.queryByText("Clean slate")).toBeNull();
		expect(screen.getByRole("button", { name: "Add task" })).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: "Show all tasks" }));
		expect(search()).toBe("");
		expect(shownTasks()).toEqual(["Loose"]);
	});

	it("allows reordering only in the full list by phase", async () => {
		open("/projects/1");
		await filterField();
		const grips = () => screen.queryAllByRole("button", { name: /^Reorder/ });
		expect(grips().length).toBe(3);
		await filterBy("40");
		expect(grips()).toEqual([]);
		await filterBy("");
		groupBy("epic");
		expect(grips()).toEqual([]);
	});

	it("starts a new task in the shown Epic, but not in a Done one", async () => {
		open("/projects/1?group=epic");
		fireEvent.click(
			await screen.findByRole("button", { name: "Add task to CA-90 Checkout" }),
		);
		await screen.findByRole("button", { name: "Epic: Checkout" });
		fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
		expect(
			screen.queryByRole("button", { name: "Add task to CA-91 Dark theme" }),
		).toBeNull();
		groupBy("phase");
		await filterBy("41");
		expect(
			screen.queryByRole("button", { name: "Add task to Persiapan" }),
		).toBeNull();
		await filterBy("40");
		fireEvent.click(
			screen.getByRole("button", { name: "Add task to Persiapan" }),
		);
		await screen.findByRole("button", { name: "Epic: Checkout" });
	});

	it("keeps what a phase and the project say about all their tasks", async () => {
		mockListTrackerProjects.mockResolvedValue([
			{
				...project,
				phases: [
					{ ...persiapan, endDate: "2000-01-01" },
					{ ...pengembangan, endDate: "2000-01-01" },
				],
			},
		]);
		mockListWorkItems.mockResolvedValue([
			projectItem({ id: 1, title: "Finished", phaseId: 9, status: done }),
			projectItem({ id: 2, title: "Late", phaseId: 10, status: inProgress }),
			projectItem({ id: 3, title: "Other", phaseId: null, epicId: 40 }),
		]);
		open("/projects/1?epic=40");
		await filterField();
		const phase = (name: string) => within(screen.getByTestId(`phase-${name}`));
		expect(phase("Persiapan").queryByText("Finished")).toBeNull();
		// Its end date has passed and it is not completed (#408).
		expect(phase("Persiapan").getByText("Overdue")).toBeTruthy();
		expect(phase("Persiapan").getByText("100%")).toBeTruthy();
		expect(phase("Pengembangan").getByText("Overdue")).toBeTruthy();
		expect(headerContent().getByText("33%")).toBeTruthy();
	});
});

describe("TrackerProjectPage sprint filter (#409)", () => {
	const card = {
		id: 41,
		key: "CA-1",
		columnId: 1,
		title: "Pay form",
		description: "",
		position: 1,
		version: 1,
		createdAt: "2026-08-01T00:00:00Z",
		updatedAt: "2026-08-01T00:00:00Z",
		startedAt: null,
		doneAt: null,
		dueDate: null,
		assignees: [],
		projectId: 1,
		epicId: 40,
		sprintId: 61,
	};
	const tasks = [
		{ id: 1, title: "Pay form", epicId: 40, sprintId: 61, source: "board" },
		{ id: 2, title: "Receipt", epicId: null, sprintId: 61, source: "tracker" },
		{ id: 3, title: "Refund", epicId: 40, sprintId: 62, source: "tracker" },
		{ id: 4, title: "Loose", epicId: null, sprintId: null, source: "tracker" },
	];
	const ALL = tasks.map((task) => task.title);
	const shownTasks = () =>
		ALL.filter((title) => screen.queryAllByText(title).length);
	const planned = { ...project, sprintsEnabled: true };
	const running = makeSprint({ id: 61, name: "Sprint 1", state: "running" });
	const next = makeSprint({ id: 62, name: "Sprint 2" });
	const ended = makeSprint({ id: 60, name: "Sprint 0", state: "ended" });
	let emit: (event: { type: string; payload?: { key: string } }) => void;

	function Search() {
		return <output data-testid="search">{useLocation().search}</output>;
	}
	const search = () => screen.getByTestId("search").textContent;
	const open = (url: string) =>
		render(
			<>
				<TrackerProjectPage />
				<Search />
			</>,
			[url],
		);
	const field = () =>
		screen.findByLabelText("Filter by sprint") as Promise<HTMLSelectElement>;
	const filterBy = async (value: string) =>
		fireEvent.change(await field(), { target: { value } });
	const view = (name: string) =>
		fireEvent.click(
			within(screen.getByRole("group", { name: "View" })).getByRole("button", {
				name,
			}),
		);

	beforeEach(() => {
		// Each answer is a new object, which is how the page sees a reload.
		mockListTrackerProjects.mockImplementation(async () => [{ ...planned }]);
		mockListWorkItems.mockResolvedValue(
			tasks.map((task) =>
				projectItem({
					...task,
					phaseId: 9,
					status: inProgress,
				} as Parameters<typeof projectItem>[0]),
			),
		);
		apiMock.listTrackerEpics.mockResolvedValue({
			epics: [makeEpic({ id: 40, key: "CA-90", title: "Checkout" })],
		});
		apiMock.listTrackerSprints.mockResolvedValue({
			sprints: [running, next, ended],
		});
		const handlers = new Set<(event: { type: string }) => void>();
		emit = (event) => {
			for (const handler of handlers) handler(event);
		};
		mockUseBoard.mockReturnValue({
			setColumns: vi.fn(),
			loadError: false,
			refresh: vi.fn(async () => {}),
			cancelScheduledRefresh: vi.fn(),
			saveCard: vi.fn(async () => "saved"),
			deleteCard: vi.fn(async () => {}),
			subscribeTrackerEvents: (handler: (event: { type: string }) => void) => {
				handlers.add(handler);
				return () => handlers.delete(handler);
			},
			subscribeCardEvents: vi.fn(() => () => {}),
			columns: [
				{
					id: 1,
					title: "Ready",
					position: 1,
					wipLimit: null,
					policy: "",
					isDone: false,
					statusRole: "backlog",
					isSignable: false,
					signableAssigneeId: null,
					color: null,
					cards: [
						card,
						{ ...card, id: 42, key: "CA-42", title: "Other", sprintId: 62 },
						{ ...card, id: 43, key: "CA-43", title: "Free", sprintId: null },
					],
				},
			],
		});
	});

	it("filters List, Timeline and Board, across views and a reload (S7.1)", async () => {
		const first = open("/projects/1");
		await waitFor(async () =>
			expect(
				[...(await field()).options].map((option) => option.textContent),
			).toEqual(["All sprints", "No sprint", "Sprint 1", "Sprint 2"]),
		);
		await filterBy("61");
		expect(search()).toBe("?sprint=61");
		expect(shownTasks()).toEqual(["Pay form", "Receipt"]);
		expect(screen.queryAllByRole("button", { name: /^Reorder/ })).toEqual([]);

		view("Timeline");
		expect(shownTasks()).toEqual(["Pay form", "Receipt"]);
		view("Board");
		const column = within(await screen.findByRole("region", { name: "Ready" }));
		expect(column.getByText("Pay form")).toBeTruthy();
		expect(column.queryByText("Other")).toBeNull();
		expect(column.queryByText("Free")).toBeNull();
		const unplaced = within(screen.getByRole("region", { name: "Unplaced" }));
		expect(
			unplaced.getAllByRole("link").map((link) => link.getAttribute("href")),
		).toEqual(["/projects/1?sprint=61&view=board&task=CA-2"]);
		view("Planning");
		expect(screen.queryByLabelText("Filter by sprint")).toBeNull();
		view("Planning");
		groupBy("phase");
		const url = `/projects/1${search()}`;
		first.unmount();
		open(url);
		await screen.findByText("Pay form");
		expect((await field()).value).toBe("61");
		expect(shownTasks()).toEqual(["Pay form", "Receipt"]);
	});

	it("shows the Tasks without a sprint", async () => {
		open("/projects/1?sprint=none");
		await screen.findByText("Loose");
		expect(shownTasks()).toEqual(["Loose"]);
		view("Board");
		const column = within(await screen.findByRole("region", { name: "Ready" }));
		expect(column.getByText("Free")).toBeTruthy();
		expect(column.queryByText("Pay form")).toBeNull();
	});

	it("combines with the Epic filter, and one button takes both off", async () => {
		open("/projects/1?sprint=62&epic=40");
		await screen.findByText("Refund");
		expect(shownTasks()).toEqual(["Refund"]);
		fireEvent.change(await screen.findByLabelText("Filter by Epic"), {
			target: { value: "none" },
		});
		await screen.findByText("No tasks match these filters.");
		expect(shownTasks()).toEqual([]);
		fireEvent.click(screen.getByRole("button", { name: "Show all tasks" }));
		expect(search()).toBe("");
		expect(shownTasks()).toEqual(ALL);
	});

	it.each([
		["ended", () => [next, { ...running, state: "ended" as const }]],
		["was deleted", () => [next]],
	])("drops the filter when its sprint %s (S7.3)", async (_name, sprints) => {
		open("/projects/1?sprint=61");
		await screen.findByText("Pay form");
		expect(shownTasks()).toEqual(["Pay form", "Receipt"]);
		apiMock.listTrackerSprints.mockResolvedValue({ sprints: sprints() });
		act(() => emit({ type: "tracker.project.updated" }));
		await waitFor(() => expect(shownTasks()).toEqual(ALL));
		expect((await field()).value).toBe("");
	});

	it("is not there while sprint planning is off (S8.2, S8.4)", async () => {
		mockListTrackerProjects.mockResolvedValue([project]);
		open("/projects/1?sprint=61");
		await screen.findByText("Loose");
		expect(shownTasks()).toEqual(ALL);
		expect(screen.queryByLabelText("Filter by sprint")).toBeNull();
	});

	it("goes with sprint planning, and comes back with its sprints (S8.2, S8.3)", async () => {
		const parked = { ...next, startDate: "2026-12-28" };
		const store = (sprintsEnabled: boolean) => {
			mockListTrackerProjects.mockImplementation(async () => [
				{ ...planned, sprintsEnabled },
			]);
			apiMock.listTrackerSprints.mockResolvedValue({
				sprints: sprintsEnabled ? [parked, ended] : [ended],
			});
		};
		const group = (name: string) => screen.queryByRole("region", { name });
		const history = () => screen.queryByRole("button", { name: /Sprint 0/ });
		store(true);
		open("/projects/1?view=planning");
		expect(
			await screen.findByRole("region", { name: "Sprint 2" }),
		).toBeTruthy();
		expect(within(group("Sprint 2")!).getByText("Refund")).toBeTruthy();
		expect(group("No sprint")).toBeTruthy();
		expect(history()).toBeTruthy();

		store(false);
		act(() => emit({ type: "tracker.project.updated" }));
		await waitFor(() => expect(group("Sprint 2")).toBeNull());
		expect(group("No sprint")).toBeNull();
		// The ended sprints are loaded anew for a project without planning.
		await waitFor(() => expect(history()).toBeTruthy());
		view("Planning");
		groupBy("phase");
		expect(shownTasks()).toEqual(ALL);
		expect(screen.queryByLabelText("Filter by sprint")).toBeNull();

		store(true);
		act(() => emit({ type: "tracker.project.updated" }));
		await field();
		view("Planning");
		await waitFor(() =>
			expect(within(group("Sprint 2")!).getByText("Refund")).toBeTruthy(),
		);
	});

	it("still filters when the sprints cannot be loaded", async () => {
		apiMock.listTrackerSprints.mockRejectedValue(new Error("offline"));
		open("/projects/1?sprint=61");
		await screen.findByText("Pay form");
		expect((await field()).selectedOptions[0].textContent).toBe(
			"Selected sprint",
		);
		expect(shownTasks()).toEqual(["Pay form", "Receipt"]);
	});

	it("starts a new Task in the sprint shown, but not from Planning", async () => {
		open("/projects/1?sprint=61");
		await screen.findByText("Pay form");
		await waitFor(async () =>
			expect((await field()).selectedOptions[0].textContent).toBe("Sprint 1"),
		);
		fireEvent.click(
			screen.getByRole("button", { name: "Add task to Persiapan" }),
		);
		await screen.findByText("Starts in Sprint 1.");
		mockCreateWorkItem.mockRejectedValueOnce(
			new ApiError("No Backlog column is configured", 409),
		);
		fireEvent.change(screen.getByRole("combobox", { name: "Item title" }), {
			target: { value: "Pay" },
		});
		fireEvent.click(screen.getByRole("button", { name: "Create item" }));
		await screen.findByText("No Backlog column is configured");
		expect(mockCreateWorkItem.mock.lastCall?.[1]).toMatchObject({
			projectId: 1,
			sprintId: 61,
		});
		fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

		view("Planning");
		fireEvent.click(
			await screen.findByRole("button", { name: /^Filter by epic/ }),
		);
		fireEvent.click(
			await screen.findByRole("button", { name: "Open details of CA-90" }),
		);
		const drawer = within(await screen.findByRole("dialog", { name: "CA-90" }));
		fireEvent.click(drawer.getByRole("button", { name: "Add task" }));
		await screen.findByRole("button", { name: "Epic: Checkout" });
		expect(screen.queryByText(/^Starts in/)).toBeNull();
	});

	describe("with a Subtask (S7.1)", () => {
		const read = (task: Record<string, unknown>) =>
			projectItem({ status: inProgress, ...task } as Parameters<
				typeof projectItem
			>[0]);
		const task = (sprintId: number | null, version = 1) =>
			read({
				id: 1,
				title: "Pay form",
				sprintId,
				sprintPosition: 1024,
				phaseId: 9,
				source: "board",
				version,
			});
		/** As the server sends it: without a phase, in its Task's sprint. */
		const subtask = read({
			id: 5,
			title: "Validate the card",
			sprintId: 61,
			phaseId: null,
			source: "board",
			parent: { id: 1, key: "CA-1", title: "Pay form" },
		});
		const both = () =>
			["Pay form", "Validate the card"].filter(
				(title) => screen.queryAllByText(title).length,
			);
		/** The List shows Subtasks under their Task once it is opened. */
		const unfold = () => {
			const toggle = screen.queryByRole("button", {
				name: /^Subtasks of CA-1/,
				expanded: false,
			});
			if (toggle) fireEvent.click(toggle);
		};

		beforeEach(() => {
			mockListWorkItems.mockResolvedValue([task(61), subtask]);
		});

		it("follows a Task that is moved on Planning", async () => {
			apiMock.moveTaskInSprint.mockResolvedValue(task(62, 2));
			open("/projects/1?view=planning");
			fireEvent.click(await screen.findByRole("button", { name: "Move CA-1" }));
			fireEvent.click(
				await screen.findByRole("menuitem", { name: "Move to Sprint 2" }),
			);
			await waitFor(() =>
				expect(
					within(screen.getByRole("region", { name: "Sprint 2" })).getByText(
						"Pay form",
					),
				).toBeTruthy(),
			);
			for (const name of ["Planning", "Timeline"]) {
				view(name);
				if (name === "Planning") groupBy("phase");
				await filterBy("62");
				unfold();
				expect(both(), name).toEqual(["Pay form", "Validate the card"]);
				await filterBy("61");
				expect(both(), name).toEqual([]);
			}
		});

		it("follows a Task that someone else moves", async () => {
			apiMock.getWorkItem.mockResolvedValue(task(62, 2));
			open("/projects/1?sprint=61");
			await screen.findByText("Pay form");
			unfold();
			expect(both()).toEqual(["Pay form", "Validate the card"]);
			act(() => emit({ type: "card.updated", payload: { key: "CA-1" } }));
			await waitFor(() => expect(both()).toEqual([]));
			expect(mockListWorkItems).toHaveBeenCalledTimes(1);
		});
	});
});

describe("TrackerProjectPage live Planning (#409, S10.1)", () => {
	type Event = {
		type: string;
		cardId?: number;
		trackerItemId?: number;
		payload?: { key?: string; rebalanced?: boolean };
	};
	type Sent = [registry: "card" | "tracker", event: Event];
	const canceled = {
		...done,
		id: 4,
		name: "Canceled",
		category: "canceled" as const,
	};
	/** What the server has; tests change it before they send the event. */
	let sprints: ReturnType<typeof makeSprint>[];
	let tasks: Record<string, unknown>[];
	let send: (registry: "card" | "tracker", event: Event) => void;

	beforeEach(() => {
		sprints = [
			makeSprint({ id: 61, name: "Sprint 1", state: "running" }),
			makeSprint({ id: 62, name: "Sprint 2" }),
		];
		tasks = [
			{ id: 1, title: "Card", source: "board", sprintId: 61 },
			{ id: 2, title: "Item", source: "tracker", sprintId: 61 },
			{ id: 3, title: "Loose card", source: "board", sprintId: null },
			{ id: 4, title: "Loose item", source: "tracker", sprintId: null },
		].map((task) => ({
			phaseId: 9,
			status: inProgress,
			sprintPosition: task.id * 1024,
			...task,
		}));
		const read = (task: Record<string, unknown>) =>
			projectItem({ ...task } as Parameters<typeof projectItem>[0]);
		mockListTrackerProjects.mockImplementation(async () => [
			{ ...project, sprintsEnabled: true },
		]);
		mockListWorkItems.mockImplementation(async () => tasks.map(read));
		apiMock.getWorkItem.mockImplementation(async (_ws, key: string) => {
			const task = tasks.find(({ id }) => `CA-${id}` === key);
			if (!task) throw new ApiError("Not found", 404);
			return read(task);
		});
		apiMock.listTrackerSprints.mockImplementation(async () => ({
			sprints: [...sprints],
		}));
		// As the board stream does: two registries, each with all its listeners.
		const handlers = {
			card: new Set<(event: Event) => void>(),
			tracker: new Set<(event: Event) => void>(),
		};
		const join =
			(registry: "card" | "tracker") => (handler: (event: Event) => void) => {
				handlers[registry].add(handler);
				return () => handlers[registry].delete(handler);
			};
		const [subscribeCardEvents, subscribeTrackerEvents] = [
			join("card"),
			join("tracker"),
		];
		send = (registry, event) => {
			for (const handler of [...handlers[registry]]) handler(event);
		};
		mockUseBoard.mockReturnValue({
			subscribeCardEvents,
			subscribeTrackerEvents,
		});
	});

	/** The groups on Planning, each with the titles of its Tasks. */
	const shown = () =>
		Object.fromEntries(
			["Sprint 1", "Payments", "Sprint 2", "Sprint 3", "No sprint"].flatMap(
				(name) => {
					const group = screen.queryByRole("region", { name });
					if (!group) return [];
					const titles = within(group)
						.queryAllByRole("link")
						.map(
							(link) => link.querySelector("[data-task-title]")?.textContent,
						);
					return [[name, titles]];
				},
			),
		);
	const START = {
		"Sprint 1": ["Card", "Item"],
		"Sprint 2": [],
		"No sprint": ["Loose card", "Loose item"],
	};
	async function open() {
		render(<TrackerProjectPage />, ["/projects/1?view=planning"]);
		await waitFor(() => expect(shown()).toEqual(START));
	}
	const edit = (id: number, changes: object) => {
		tasks = tasks.map((task) =>
			task.id === id ? { ...task, version: 2, ...changes } : task,
		);
	};
	const change = (id: number, changes: object) => {
		sprints = sprints.map((sprint) =>
			sprint.id === id ? { ...sprint, version: 2, ...changes } : sprint,
		);
	};

	it.each([
		{
			name: "created",
			act: () => sprints.push(makeSprint({ id: 63, name: "Sprint 3" })),
			after: { ...START, "Sprint 3": [] },
		},
		{
			name: "edited",
			act: () => change(62, { name: "Payments" }),
			after: {
				"Sprint 1": START["Sprint 1"],
				Payments: [],
				"No sprint": START["No sprint"],
			},
		},
		{
			name: "deleted",
			act: () => sprints.pop(),
			after: {
				"Sprint 1": START["Sprint 1"],
				"No sprint": START["No sprint"],
			},
		},
		{
			name: "ended",
			act: () => {
				change(61, { state: "ended", endedAt: "2026-12-24T09:00:00Z" });
				edit(1, { sprintId: 62 });
				edit(2, { sprintId: null });
			},
			after: {
				"Sprint 2": ["Card"],
				"No sprint": ["Item", "Loose card", "Loose item"],
			},
		},
	])("shows a sprint that someone $name", async ({ act: write, after }) => {
		await open();
		write();
		act(() => send("tracker", { type: "tracker.project.updated" }));
		await waitFor(() => expect(shown()).toEqual(after));
	});

	it("shows a sprint that someone started", async () => {
		change(61, { state: "planned" });
		await open();
		expect(screen.getByRole("button", { name: "Start Sprint 1" })).toBeTruthy();
		const running = () =>
			within(screen.getByRole("region", { name: "Sprint 1" })).queryByText(
				"Running",
			);
		expect(running()).toBeNull();
		change(61, { state: "running" });
		act(() => send("tracker", { type: "tracker.project.updated" }));
		await waitFor(() => expect(running()).toBeTruthy());
	});

	/** How the server names a Board card and an unplaced Task. */
	const card = (type: string, id: number): Sent => [
		"card",
		{ type, cardId: id, payload: { key: `CA-${id}` } },
	];
	const item = (type: string, id: number, key?: boolean): Sent => [
		"tracker",
		{
			type,
			trackerItemId: id,
			...(key && { payload: { key: `CA-${id}` } }),
		},
	];
	const [first, loose] = [START["Sprint 1"], START["No sprint"]];

	it("shows a Task that someone made in a sprint", async () => {
		await open();
		tasks.push({
			id: 5,
			title: "New",
			source: "board",
			phaseId: 9,
			status: inProgress,
			sprintId: 62,
			sprintPosition: 1,
		});
		act(() => send(...card("card.created", 5)));
		await waitFor(() =>
			expect(shown()).toEqual({ ...START, "Sprint 2": ["New"] }),
		);
	});

	it.each([
		{
			kind: "Board card",
			ids: { planned: 1, free: 3 },
			// Assigning and ordering name the key, and so does every card event.
			plan: (id: number) => card("card.updated", id),
			field: (id: number) => card("card.updated", id),
			status: (id: number) => card("card.moved", id),
			gone: (id: number) => card("card.deleted", id),
		},
		{
			kind: "unplaced Task",
			ids: { planned: 2, free: 4 },
			plan: (id: number) => item("tracker.updated", id, true),
			field: (id: number) => item("tracker.updated", id),
			status: (id: number) => item("tracker.updated", id),
			gone: (id: number) => item("tracker.deleted", id),
		},
	])("follows what others do with a $kind", async ({
		ids: { planned, free },
		plan,
		field,
		status,
		gone,
	}) => {
		const [mine, other] = planned === 1 ? ["Card", "Item"] : ["Item", "Card"];
		const [joiner, stays] =
			free === 3 ? ["Loose card", "Loose item"] : ["Loose item", "Loose card"];
		await open();
		const follow = async (event: Sent, after: Record<string, string[]>) => {
			act(() => send(...event));
			await waitFor(() =>
				expect(shown()).toEqual({ "Sprint 2": [], ...after }),
			);
		};

		edit(free, { sprintId: 61, sprintPosition: 9000 });
		await follow(plan(free), {
			"Sprint 1": [...first, joiner],
			"No sprint": [stays],
		});
		edit(free, { sprintPosition: 1 });
		await follow(plan(free), {
			"Sprint 1": [joiner, ...first],
			"No sprint": [stays],
		});
		edit(free, { sprintId: null, sprintPosition: free * 1024 });
		await follow(plan(free), { "Sprint 1": first, "No sprint": loose });

		const row = () =>
			screen.getByText(mine, { exact: true }).closest("a")?.textContent;
		for (const now of [done, inProgress, canceled, inProgress]) {
			edit(planned, { status: now });
			act(() => send(...status(planned)));
			await waitFor(() => expect(row()).toContain(now.name));
		}
		// Finished without a sprint, it leaves "No sprint" until it is reopened.
		edit(free, { status: done });
		await follow(status(free), { "Sprint 1": first, "No sprint": [stays] });
		edit(free, { status: inProgress });
		await follow(status(free), { "Sprint 1": first, "No sprint": loose });

		edit(free, { title: "Renamed" });
		await follow(field(free), {
			"Sprint 1": first,
			"No sprint": loose.map((title) => (title === joiner ? "Renamed" : title)),
		});
		edit(free, { projectId: null, phaseId: null });
		await follow(field(free), { "Sprint 1": first, "No sprint": [stays] });
		tasks = tasks.filter(({ id }) => id !== planned);
		await follow(gone(planned), { "Sprint 1": [other], "No sprint": [stays] });
	});

	it("reloads for a card event without a key, as a column's change sends", async () => {
		await open();
		edit(3, { status: done });
		act(() => send("card", { type: "card.updated", cardId: 3 }));
		await waitFor(() =>
			expect(shown()).toEqual({ ...START, "No sprint": ["Loose item"] }),
		);
	});
});

describe("TrackerProjectPage project icon", () => {
	async function openIconDialog() {
		await screen.findByRole("heading", { name: "Rilis v2" });
		fireEvent.click(screen.getByRole("button", { name: "Change icon" }));
		return screen.findByRole("dialog", { name: "Project icon" });
	}

	it("returns focus to the icon tile each time the dialog closes", async () => {
		render(<TrackerProjectPage />);
		await screen.findByRole("heading", { name: "Rilis v2" });
		const tile = screen.getByRole("button", { name: "Change icon" });
		for (let i = 0; i < 2; i++) {
			const dialog = await openIconDialog();
			// The picker autofocuses its search field once its chunk is cached.
			await within(dialog).findByRole("button", { name: "rocket" });
			fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
			await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
			expect(document.activeElement).toBe(tile);
		}
	});

	it("shows rename, settings and delete as icon buttons with tooltips", async () => {
		render(<TrackerProjectPage />);
		await screen.findByRole("heading", { name: "Rilis v2" });
		for (const name of [
			"Rename project",
			"Project settings",
			"Delete project",
		]) {
			const button = screen.getByRole("button", { name });
			expect(button.textContent).toBe("");
			expect(button.getAttribute("title")).toBe(name);
		}
	});

	it("deletes from a visible danger icon and returns focus on Cancel", async () => {
		render(<TrackerProjectPage />);
		await screen.findByRole("heading", { name: "Rilis v2" });
		expect(screen.queryByRole("button", { name: "Project menu" })).toBeNull();
		const remove = screen.getByRole("button", { name: "Delete project" });
		expect(remove.className).toContain("hover:bg-error-100");
		expect(remove.className).not.toContain("hover:bg-subtle");
		// No manual focus: the button must focus itself (Safari does not).
		fireEvent.click(remove);
		const dialog = screen.getByRole("dialog", {
			name: "Confirm delete project",
		});
		fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
		expect(screen.queryByRole("dialog")).toBeNull();
		expect(document.activeElement).toBe(remove);
	});

	it("sets an icon with the current version and keeps the phases on screen", async () => {
		mockUpdateTrackerProject.mockResolvedValue({
			...project,
			icon: "rocket",
			version: 2,
			phases: [],
		});
		render(<TrackerProjectPage />);
		const dialog = await openIconDialog();
		expect(within(dialog).getByText("No icon")).toBeTruthy();
		expect(
			within(dialog).queryByRole("button", { name: "Remove icon" }),
		).toBeNull();
		fireEvent.click(
			await within(dialog).findByRole("button", { name: "rocket" }),
		);

		await waitFor(() =>
			expect(mockUpdateTrackerProject).toHaveBeenCalledWith(7, 1, {
				name: "Rilis v2",
				version: 1,
				icon: "rocket",
			}),
		);
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
		expect(screen.getByTestId("phase-Persiapan")).toBeTruthy();

		const reopened = await openIconDialog();
		expect(within(reopened).getByText("rocket")).toBeTruthy();
	});

	it("changes an existing icon", async () => {
		mockListTrackerProjects.mockResolvedValue([{ ...project, icon: "rocket" }]);
		mockUpdateTrackerProject.mockResolvedValue({
			...project,
			icon: "calendar-days",
			version: 2,
			phases: [],
		});
		render(<TrackerProjectPage />);
		const dialog = await openIconDialog();
		fireEvent.change(within(dialog).getByLabelText("Search icons"), {
			target: { value: "calendar days" },
		});
		fireEvent.click(
			await within(dialog).findByRole("button", { name: "calendar days" }),
		);
		await waitFor(() =>
			expect(mockUpdateTrackerProject).toHaveBeenCalledWith(7, 1, {
				name: "Rilis v2",
				version: 1,
				icon: "calendar-days",
			}),
		);
	});

	it("clears the icon with an explicit null", async () => {
		mockListTrackerProjects.mockResolvedValue([{ ...project, icon: "rocket" }]);
		mockUpdateTrackerProject.mockResolvedValue({
			...project,
			icon: null,
			version: 2,
			phases: [],
		});
		render(<TrackerProjectPage />);
		const dialog = await openIconDialog();
		fireEvent.click(
			await within(dialog).findByRole("button", { name: "Remove icon" }),
		);
		await waitFor(() =>
			expect(mockUpdateTrackerProject).toHaveBeenCalledWith(7, 1, {
				name: "Rilis v2",
				version: 1,
				icon: null,
			}),
		);
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	});

	it("shows the conflict toast and reloads when the version is stale", async () => {
		mockUpdateTrackerProject.mockRejectedValueOnce(
			new ApiError("conflict", 409, "version_conflict"),
		);
		render(<TrackerProjectPage />);
		const dialog = await openIconDialog();
		fireEvent.click(
			await within(dialog).findByRole("button", { name: "rocket" }),
		);
		await waitFor(() =>
			expect(mockShowToast).toHaveBeenCalledWith(
				"Someone else updated this project first — refreshed.",
				"warning",
			),
		);
		expect(mockListTrackerProjects).toHaveBeenCalledTimes(2);
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	});

	it("keeps the dialog open with an error toast when the save fails", async () => {
		mockUpdateTrackerProject.mockRejectedValueOnce(new Error("offline"));
		render(<TrackerProjectPage />);
		const dialog = await openIconDialog();
		fireEvent.click(
			await within(dialog).findByRole("button", { name: "rocket" }),
		);
		await waitFor(() =>
			expect(mockShowToast).toHaveBeenCalledWith(
				"Couldn't update the project icon. Check your connection and try again.",
				"error",
			),
		);
		expect(screen.getByRole("dialog", { name: "Project icon" })).toBeTruthy();
	});

	it("closes the dialog once on Escape from the icon search", async () => {
		render(<TrackerProjectPage />);
		const dialog = await openIconDialog();
		fireEvent.keyDown(await within(dialog).findByLabelText("Search icons"), {
			key: "Escape",
		});
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
		expect(mockUpdateTrackerProject).not.toHaveBeenCalled();
	});
});

describe("TrackerProjectPage project settings", () => {
	const managed = manager;

	function deferred<T>() {
		let resolve!: (value: T) => void;
		const promise = new Promise<T>((r) => {
			resolve = r;
		});
		return { promise, resolve };
	}

	async function openSettings() {
		await screen.findByRole("heading", { name: "Rilis v2" });
		fireEvent.click(screen.getByRole("button", { name: "Project settings" }));
		const dialog = await screen.findByRole("dialog", {
			name: "Project settings",
		});
		return within(dialog);
	}

	const box = (dialog: ReturnType<typeof within>, name: string) =>
		dialog.getByRole("checkbox", { name }) as HTMLInputElement;

	beforeEach(() => {
		mockListTrackerProjects.mockResolvedValue([managed]);
		mockUpdateSettings.mockReset();
	});

	it.each([
		false,
		true,
	])("keeps every view and setting available with sprint planning %s", async (sprintsEnabled) => {
		mockListTrackerProjects.mockResolvedValue([{ ...managed, sprintsEnabled }]);
		render(<TrackerProjectPage />);
		await screen.findByRole("heading", { name: "Rilis v2" });
		const views = within(screen.getByRole("group", { name: "View" }));
		for (const name of [
			"Planning",
			"Board",
			"Timeline",
			"Overview",
			"Reports",
		]) {
			expect(
				(views.getByRole("button", { name }) as HTMLButtonElement).disabled,
			).toBe(false);
		}
		const dialog = await openSettings();
		expect(box(dialog, "Sprint planning").checked).toBe(sprintsEnabled);
		expect(box(dialog, "Sprint planning").disabled).toBe(false);
		expect(box(dialog, "Time estimates").disabled).toBe(false);
	});

	it("explains what turning each planning setting off does", async () => {
		render(<TrackerProjectPage />);
		await openSettings();
		const text = screen.getByRole("dialog").textContent;
		expect(text).toContain(
			"Turning sprint planning off hides planned sprints and keeps them.",
		);
		expect(text).toContain(
			"Turning time estimates off hides them and keeps them.",
		);
		expect(text).not.toMatch(/still being built|only saves/i);
	});

	it("keeps sprint planning on while a sprint runs, and says why (S8.1)", async () => {
		const reason = "End the running sprint first.";
		mockListTrackerProjects.mockImplementation(async () => [
			{ ...managed, sprintsEnabled: true },
		]);
		mockUpdateSettings.mockRejectedValueOnce(
			new ApiError(reason, 409, "sprint_running"),
		);
		render(<TrackerProjectPage />);
		const dialog = await openSettings();
		fireEvent.click(box(dialog, "Sprint planning"));
		expect(await dialog.findByText(reason)).toBeTruthy();
		expect(box(dialog, "Sprint planning").checked).toBe(true);
	});

	it("turns sprint planning on and off with the current version", async () => {
		mockUpdateSettings
			.mockResolvedValueOnce({ ...managed, version: 2, sprintsEnabled: true })
			.mockResolvedValueOnce({ ...managed, version: 3, sprintsEnabled: false });
		render(<TrackerProjectPage />);
		const dialog = await openSettings();
		const sprints = box(dialog, "Sprint planning");
		expect(sprints.checked).toBe(false);
		expect(box(dialog, "Time estimates").checked).toBe(false);

		fireEvent.click(sprints);
		await waitFor(() => expect(sprints.checked).toBe(true));
		expect(mockUpdateSettings).toHaveBeenLastCalledWith(7, 1, {
			version: 1,
			sprintsEnabled: true,
		});
		expect(box(dialog, "Time estimates").checked).toBe(false);
		expect(screen.getByTestId("phase-Persiapan")).toBeTruthy();

		fireEvent.click(sprints);
		await waitFor(() => expect(sprints.checked).toBe(false));
		expect(mockUpdateSettings).toHaveBeenLastCalledWith(7, 1, {
			version: 2,
			sprintsEnabled: false,
		});
	});

	it("changes time estimates without touching sprint planning", async () => {
		mockListTrackerProjects.mockResolvedValue([
			{ ...managed, sprintsEnabled: true },
		]);
		mockUpdateSettings.mockResolvedValue({
			...managed,
			version: 2,
			sprintsEnabled: true,
			timeEstimatesEnabled: true,
		});
		render(<TrackerProjectPage />);
		const dialog = await openSettings();
		expect(box(dialog, "Sprint planning").checked).toBe(true);
		fireEvent.click(box(dialog, "Time estimates"));
		await waitFor(() =>
			expect(box(dialog, "Time estimates").checked).toBe(true),
		);
		expect(mockUpdateSettings).toHaveBeenCalledWith(7, 1, {
			version: 1,
			timeEstimatesEnabled: true,
		});
		expect(box(dialog, "Sprint planning").checked).toBe(true);
	});

	const viewSelect = (dialog: ReturnType<typeof within>) =>
		dialog.getByRole("combobox", { name: "Default view" }) as HTMLSelectElement;

	it("changes the shared default view with the current version (#471)", async () => {
		mockUpdateSettings.mockResolvedValue({
			...managed,
			version: 2,
			defaultView: "board",
		});
		render(<TrackerProjectPage />, ["/projects/1?view=list"]);
		const dialog = await openSettings();
		expect(viewSelect(dialog).value).toBe("planning");
		fireEvent.change(viewSelect(dialog), { target: { value: "board" } });
		await waitFor(() => expect(viewSelect(dialog).value).toBe("board"));
		expect(mockUpdateSettings).toHaveBeenCalledWith(7, 1, {
			version: 1,
			defaultView: "board",
		});
		// The manager stays where they are.
		expect(screen.getByTestId("phase-Persiapan")).toBeTruthy();
	});

	it("keeps the stored default view when the server refuses it (#471)", async () => {
		const reason = "Only Owners, Admins and managers can change this.";
		mockUpdateSettings.mockRejectedValueOnce(new ApiError(reason, 403));
		render(<TrackerProjectPage />);
		const dialog = await openSettings();
		fireEvent.change(viewSelect(dialog), { target: { value: "timeline" } });
		expect((await dialog.findByRole("alert")).textContent).toContain(reason);
		expect(viewSelect(dialog).value).toBe("planning");
	});

	it("shows the default view as text to people who cannot manage (#471)", async () => {
		mockListTrackerProjects.mockResolvedValue([
			{ ...member, defaultView: "planning" },
		]);
		render(<TrackerProjectPage />, ["/projects/1?view=list"]);
		const dialog = await openSettings();
		expect(dialog.queryByRole("combobox", { name: "Default view" })).toBeNull();
		expect(
			dialog.getByText("Default view").parentElement?.textContent,
		).toContain("Planning");
	});

	it("shows the settings without controls to people who cannot manage", async () => {
		mockListTrackerProjects.mockResolvedValue([
			{ ...member, sprintsEnabled: true },
		]);
		render(<TrackerProjectPage />);
		const dialog = await openSettings();
		expect(dialog.queryByRole("checkbox")).toBeNull();
		const rows = dialog.getAllByRole("listitem").map((row) => row.textContent);
		expect(rows[0]).toMatch(/^Sprint planning.*On$/);
		expect(rows[1]).toMatch(/^Time estimates.*Off$/);
	});

	it("reloads after a version conflict and blocks saves until it finishes", async () => {
		mockUpdateSettings.mockRejectedValueOnce(
			new ApiError("conflict", 409, "version_conflict"),
		);
		render(<TrackerProjectPage />);
		const dialog = await openSettings();
		const reload = deferred<unknown[]>();
		mockListTrackerProjects.mockReturnValueOnce(reload.promise);
		fireEvent.click(box(dialog, "Sprint planning"));
		expect((await dialog.findByRole("alert")).textContent).toContain(
			"Someone else updated this project first",
		);
		fireEvent.click(box(dialog, "Time estimates"));
		expect(mockUpdateSettings).toHaveBeenCalledTimes(1);

		await act(async () =>
			reload.resolve([{ ...managed, version: 5, sprintsEnabled: true }]),
		);
		await waitFor(() =>
			expect(box(dialog, "Sprint planning").checked).toBe(true),
		);

		mockUpdateSettings.mockResolvedValueOnce({ ...managed, version: 6 });
		fireEvent.click(box(dialog, "Sprint planning"));
		await waitFor(() => expect(dialog.queryByRole("alert")).toBeNull());
		expect(mockUpdateSettings).toHaveBeenLastCalledWith(7, 1, {
			version: 5,
			sprintsEnabled: false,
		});
		expect(mockShowToast).not.toHaveBeenCalled();
	});

	it("shows the server's reason and drops the controls after a 403", async () => {
		mockUpdateSettings.mockRejectedValueOnce(
			new ApiError("Only managers can change this.", 403),
		);
		render(<TrackerProjectPage />);
		const dialog = await openSettings();
		mockListTrackerProjects.mockResolvedValue([member]);
		fireEvent.click(box(dialog, "Sprint planning"));
		expect((await dialog.findByRole("alert")).textContent).toBe(
			"Only managers can change this.",
		);
		await waitFor(() => expect(dialog.queryByRole("checkbox")).toBeNull());
		expect(document.activeElement).toBe(
			dialog.getByRole("button", { name: "Close" }),
		);
	});

	it("shows the page's not-found state when the project is gone", async () => {
		mockUpdateSettings.mockRejectedValueOnce(new ApiError("Not found", 404));
		render(<TrackerProjectPage />);
		const dialog = await openSettings();
		mockListTrackerProjects.mockResolvedValue([]);
		fireEvent.click(box(dialog, "Sprint planning"));
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
		expect(mockListTrackerProjects).toHaveBeenCalledTimes(2);
	});

	it.each([
		[429, "Too many requests", "Too many requests"],
		[500, "internal server error", "Couldn't save this setting. Try again."],
	])("does not blame the connection for a %i", async (status, text, shown) => {
		mockUpdateSettings.mockRejectedValueOnce(new ApiError(text, status));
		render(<TrackerProjectPage />);
		const dialog = await openSettings();
		fireEvent.click(box(dialog, "Sprint planning"));
		expect((await dialog.findByRole("alert")).textContent).toBe(shown);
	});

	describe("with live reloads", () => {
		let emit: (event: unknown) => void;

		beforeEach(() => {
			mockUseBoard.mockReturnValue({
				subscribeTrackerEvents: (handler: typeof emit) => {
					emit = handler;
					return () => {};
				},
			});
		});

		/** Starts a live reload whose project list is `loaded`; finish it later. */
		function slowReload(loaded: unknown[]) {
			const items = deferred<unknown[]>();
			mockListTrackerProjects.mockResolvedValueOnce(loaded);
			mockListWorkItems.mockReturnValueOnce(items.promise);
			act(() => emit({ type: "tracker.phase.updated" }));
			return () => act(async () => items.resolve([]));
		}

		it("keeps a saved setting when an older reload answers late", async () => {
			render(<TrackerProjectPage />);
			const dialog = await openSettings();
			const finish = slowReload([managed]);
			mockUpdateSettings.mockResolvedValueOnce({
				...managed,
				version: 2,
				sprintsEnabled: true,
			});
			fireEvent.click(box(dialog, "Sprint planning"));
			await waitFor(() =>
				expect(box(dialog, "Sprint planning").checked).toBe(true),
			);
			await finish();
			expect(box(dialog, "Sprint planning").checked).toBe(true);

			mockUpdateSettings.mockResolvedValueOnce({ ...managed, version: 3 });
			fireEvent.click(box(dialog, "Sprint planning"));
			await waitFor(() =>
				expect(mockUpdateSettings).toHaveBeenLastCalledWith(7, 1, {
					version: 2,
					sprintsEnabled: false,
				}),
			);
			await waitFor(() =>
				expect(box(dialog, "Sprint planning").checked).toBe(false),
			);
		});

		it("keeps a newer project when a save answers after its reload", async () => {
			const save = deferred<unknown>();
			mockUpdateSettings.mockReturnValueOnce(save.promise);
			render(<TrackerProjectPage />);
			const dialog = await openSettings();
			fireEvent.click(box(dialog, "Sprint planning"));
			await slowReload([
				{
					...managed,
					version: 3,
					sprintsEnabled: true,
					timeEstimatesEnabled: true,
				},
			])();
			await act(async () =>
				save.resolve({ ...managed, version: 2, sprintsEnabled: true }),
			);
			expect(box(dialog, "Time estimates").checked).toBe(true);
		});

		it("keeps a new manager when an older reload answers late", async () => {
			const ana = { userId: 11, username: "ana", displayName: "Ana" };
			const base = { ...managed, canAppoint: true, managers: [] };
			mockGetWorkspaceMembers.mockResolvedValue({
				members: [{ ...ana, role: "member" }],
			});
			mockAddManager.mockReset().mockResolvedValue({ managers: [ana] });
			mockListTrackerProjects.mockResolvedValue([base]);
			render(<TrackerProjectPage />);
			const dialog = await openSettings();
			const finish = slowReload([base]);
			mockListTrackerProjects.mockResolvedValue([{ ...base, managers: [ana] }]);
			fireEvent.change(dialog.getByLabelText("Add a manager"), {
				target: { value: "11" },
			});
			fireEvent.click(dialog.getByRole("button", { name: "Add" }));
			await dialog.findByText("Ana (@ana) is now a manager.");
			await finish();
			expect(dialog.getByRole("button", { name: /^Remove Ana/ })).toBeTruthy();
		});

		it("still shows other people's changes at the same version", async () => {
			render(<TrackerProjectPage />);
			const dialog = await openSettings();
			await slowReload([
				{
					...managed,
					phases: [persiapan, makePhase({ id: 12, name: "Uji coba" })],
					managers: [{ userId: 12, username: "budi", displayName: "Budi" }],
				},
			])();
			expect(dialog.getByText("Budi")).toBeTruthy();
			expect(screen.getByTestId("phase-Uji coba")).toBeTruthy();
		});
	});

	it("keeps the old value and says so when the save fails", async () => {
		mockUpdateSettings.mockRejectedValueOnce(new Error("offline"));
		render(<TrackerProjectPage />);
		const dialog = await openSettings();
		fireEvent.click(box(dialog, "Sprint planning"));
		expect((await dialog.findByRole("alert")).textContent).toContain(
			"Couldn't save",
		);
		expect(box(dialog, "Sprint planning").checked).toBe(false);
		expect(mockListTrackerProjects).toHaveBeenCalledTimes(1);
	});

	it("ignores clicks, Close and Escape while a save runs", async () => {
		const save = deferred<unknown>();
		mockUpdateSettings.mockReturnValueOnce(save.promise);
		render(<TrackerProjectPage />);
		const dialog = await openSettings();
		fireEvent.click(box(dialog, "Sprint planning"));
		fireEvent.click(box(dialog, "Time estimates"));
		fireEvent.click(dialog.getByRole("button", { name: "Close" }));
		fireEvent.keyDown(box(dialog, "Sprint planning"), { key: "Escape" });
		expect(
			screen.getByRole("dialog", { name: "Project settings" }),
		).toBeTruthy();
		expect(mockUpdateSettings).toHaveBeenCalledTimes(1);
		await act(async () =>
			save.resolve({ ...managed, version: 2, sprintsEnabled: true }),
		);
		expect(box(dialog, "Sprint planning").checked).toBe(true);
	});

	it("closes on Close and Escape and returns focus to the Settings button", async () => {
		render(<TrackerProjectPage />);
		const settingsButton = await screen.findByRole("button", {
			name: "Project settings",
		});
		for (const close of [
			(dialog: ReturnType<typeof within>) =>
				fireEvent.click(dialog.getByRole("button", { name: "Close" })),
			(dialog: ReturnType<typeof within>) =>
				fireEvent.keyDown(box(dialog, "Sprint planning"), { key: "Escape" }),
		]) {
			close(await openSettings());
			await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
			expect(document.activeElement).toBe(settingsButton);
		}
	});

	it("closes when the page moves to another project", async () => {
		mockListTrackerProjects.mockResolvedValue([
			managed,
			makeProject({ id: 2, name: "Support", canManage: true }),
		]);
		const { rerender } = render(<TrackerProjectPage />);
		await openSettings();
		mockUseParams.mockReturnValue({ projectId: "2" });
		rerender(<TrackerProjectPage />);
		await screen.findByRole("heading", { name: "Support" });
		expect(screen.queryByRole("dialog")).toBeNull();
		mockUseParams.mockReturnValue({ projectId: "1" });
		rerender(<TrackerProjectPage />);
		await screen.findByRole("heading", { name: "Rilis v2" });
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	describe("tour", () => {
		const FIRST = "Project views";
		const popover = () => document.querySelector(".driver-popover");
		const settle = () => act(() => new Promise((done) => setTimeout(done, 30)));
		const press = (key: string) => {
			const target = document.activeElement ?? document.body;
			fireEvent.keyDown(target, { key });
			fireEvent.keyUp(target, { key });
		};
		const settingsDialog = () =>
			screen.queryByRole("dialog", { name: "Project settings" });

		async function takeTour() {
			const dialog = await openSettings();
			fireEvent.click(dialog.getByRole("button", { name: "Take the tour" }));
			expect(settingsDialog()).toBeNull();
		}
		async function runTour() {
			await takeTour();
			await screen.findByRole("dialog", { name: FIRST });
		}
		async function expectNothingOpen() {
			await settle();
			expect(popover()).toBeNull();
			expect(settingsDialog()).toBeNull();
		}

		// Without motion a step is ready for the next key at once.
		beforeEach(() => {
			vi.spyOn(window, "matchMedia").mockImplementation((query) =>
				Object.assign(new EventTarget(), {
					matches: query.includes("reduced-motion"),
					media: query,
					onchange: null,
					addListener: () => {},
					removeListener: () => {},
				}),
			);
		});

		afterEach(() => {
			vi.mocked(window.matchMedia).mockRestore();
			failTour.now = false;
		});

		it("does not start by itself", async () => {
			render(<TrackerProjectPage />);
			await screen.findByRole("heading", { name: "Rilis v2" });
			await expectNothingOpen();
		});

		it.each([
			true,
			false,
		])("runs from Project settings and writes nothing (can manage: %s)", async (canManage) => {
			mockListTrackerProjects.mockResolvedValue([{ ...managed, canManage }]);
			render(<TrackerProjectPage />);
			await runTour();
			press("ArrowRight");
			await screen.findByRole("dialog", { name: "Phases" });
			// It tells only people who can add them to do so.
			expect(popover()?.textContent).toContain(
				canManage
					? "Add phases in Planning"
					: "Owners, Admins and this project's managers add phases in Planning",
			);
			press("ArrowRight");
			await waitFor(() =>
				expect(popover()?.textContent).toContain("Step 3 of 3"),
			);
			press("Escape");
			await waitFor(() => expect(popover()).toBeNull());
			expect(document.activeElement).toBe(
				screen.getByRole("button", { name: "Project settings" }),
			);
			for (const write of [
				mockUpdateSettings,
				mockUpdateTrackerProject,
				mockAddManager,
				mockRemoveManager,
				mockDeleteTrackerProject,
				mockCreateTrackerPhase,
				mockUpdateTrackerPhase,
				mockDeleteTrackerPhase,
				mockReorderWorkItem,
				mockUpdateWorkItem,
				mockCreateWorkItem,
			]) {
				expect(write).not.toHaveBeenCalled();
			}

			// It can be taken again.
			await runTour();
		});

		it("starts when the first steps asked for it", async () => {
			render(<TrackerProjectPage />, [
				{ pathname: "/projects/1", state: { tour: true } },
			]);
			await screen.findByRole("dialog", { name: FIRST });
			press("Escape");
			await waitFor(() => expect(popover()).toBeNull());
			await expectNothingOpen();
			expect(mockUpdateSettings).not.toHaveBeenCalled();
			expect(mockUpdateTrackerProject).not.toHaveBeenCalled();
		});

		it("waits for a running save", async () => {
			const save = deferred<unknown>();
			mockUpdateSettings.mockReturnValue(save.promise);
			render(<TrackerProjectPage />);
			const dialog = await openSettings();
			fireEvent.click(box(dialog, "Sprint planning"));
			fireEvent.click(dialog.getByRole("button", { name: "Take the tour" }));
			await settle();
			expect(settingsDialog()).toBeTruthy();
			expect(popover()).toBeNull();
			await act(async () => save.resolve({ ...managed, version: 2 }));
		});

		it("says when it cannot open and can be tried again", async () => {
			failTour.now = true;
			render(<TrackerProjectPage />);
			await takeTour();
			await waitFor(() =>
				expect(mockShowToast).toHaveBeenCalledWith(
					"Couldn't open the tour. Reload the page and try again.",
					"error",
				),
			);
			failTour.now = false;
			await runTour();
		});

		it("gives way to Project settings while it loads", async () => {
			render(<TrackerProjectPage />);
			await takeTour();
			fireEvent.click(screen.getByRole("button", { name: "Project settings" }));
			await settle();
			expect(settingsDialog()).toBeTruthy();
			expect(popover()).toBeNull();
		});

		it("stays closed after moving to another project and back", async () => {
			mockListTrackerProjects.mockResolvedValue([
				managed,
				makeProject({ id: 2, name: "Support" }),
			]);
			const { rerender } = render(<TrackerProjectPage />);
			await runTour();
			mockUseParams.mockReturnValue({ projectId: "2" });
			rerender(<TrackerProjectPage />);
			await screen.findByRole("heading", { name: "Support" });
			await expectNothingOpen();
			mockUseParams.mockReturnValue({ projectId: "1" });
			rerender(<TrackerProjectPage />);
			await screen.findByRole("heading", { name: "Rilis v2" });
			await expectNothingOpen();
		});

		it.each([
			["a failed reload", () => Promise.reject(new Error("offline"))],
			["the project disappearing", () => Promise.resolve([])],
		])("stays closed after %s", async (_, answer) => {
			let live!: (event: { type: string }) => void;
			mockUseBoard.mockReturnValue({
				...mockUseBoard(),
				subscribeTrackerEvents: (cb: typeof live) => {
					live = cb;
					return () => {};
				},
			});
			render(<TrackerProjectPage />);
			await runTour();
			mockListTrackerProjects.mockImplementationOnce(answer);
			await act(async () => live({ type: "tracker.project.updated" }));
			await waitFor(() =>
				expect(screen.queryByRole("heading", { name: "Rilis v2" })).toBeNull(),
			);
			await expectNothingOpen();

			const retry = screen.queryByRole("button", { name: /try again|retry/i });
			if (retry) fireEvent.click(retry);
			else await act(async () => live({ type: "tracker.project.updated" }));
			await screen.findByRole("heading", { name: "Rilis v2" });
			await expectNothingOpen();
		});
	});

	describe("managers", () => {
		const people = [
			{ userId: 11, username: "ana", displayName: "Ana" },
			{ userId: 12, username: "budi", displayName: "Budi" },
			// Two people can share a display name.
			{ userId: 13, username: "budi.k", displayName: "Budi" },
		];
		const [ana, budi, otherBudi] = people;
		const appointable = { ...managed, canAppoint: true, managers: [ana] };

		beforeEach(() => {
			mockAddManager.mockReset().mockResolvedValue({ managers: [] });
			mockRemoveManager.mockReset().mockResolvedValue({ managers: [] });
			mockListTrackerProjects.mockResolvedValue([appointable]);
			mockGetWorkspaceMembers.mockResolvedValue({
				members: people.map((person) => ({ ...person, role: "member" })),
			});
		});

		type Dialog = ReturnType<typeof within>;
		const picker = (dialog: Dialog) =>
			dialog.getByLabelText("Add a manager") as HTMLSelectElement;
		const options = (dialog: Dialog) =>
			Array.from(picker(dialog).options).map((option) => option.textContent);
		const click = (dialog: Dialog, name: string) =>
			fireEvent.click(dialog.getByRole("button", { name }));

		it("lists managers without controls to people who cannot appoint", async () => {
			mockListTrackerProjects.mockResolvedValue([
				{ ...appointable, canAppoint: false },
			]);
			render(<TrackerProjectPage />);
			const dialog = await openSettings();
			expect(dialog.getByText("Ana")).toBeTruthy();
			expect(dialog.getByText("@ana")).toBeTruthy();
			expect(dialog.queryByLabelText("Add a manager")).toBeNull();
			expect(dialog.queryByRole("button", { name: /^Remove/ })).toBeNull();
			expect(box(dialog, "Sprint planning")).toBeTruthy();
		});

		it("names a manager who has no username yet", async () => {
			mockListTrackerProjects.mockResolvedValue([
				{ ...appointable, managers: [{ ...ana, username: null }] },
			]);
			render(<TrackerProjectPage />);
			const dialog = await openSettings();
			expect(dialog.getByRole("button", { name: "Remove Ana" })).toBeTruthy();
			expect(dialog.queryByText(/^@/)).toBeNull();
		});

		it("says what managers can do", async () => {
			render(<TrackerProjectPage />);
			const dialog = await openSettings();
			expect(
				dialog.getByText(
					"Managers can rename this project and change its icon, planning settings, phases.",
				),
			).toBeTruthy();
		});

		it("says when a project has no manager", async () => {
			mockListTrackerProjects.mockResolvedValue([{ ...managed, managers: [] }]);
			render(<TrackerProjectPage />);
			expect((await openSettings()).getByText("No managers yet.")).toBeTruthy();
		});

		it("adds a member and shows the reloaded project", async () => {
			render(<TrackerProjectPage />);
			const dialog = await openSettings();
			expect(options(dialog)).toEqual([
				"Choose a person",
				"Budi (@budi)",
				"Budi (@budi.k)",
			]);
			click(dialog, "Add");
			expect(mockAddManager).not.toHaveBeenCalled();

			mockListTrackerProjects.mockResolvedValue([
				{ ...appointable, version: 9, managers: [ana, otherBudi] },
			]);
			fireEvent.change(picker(dialog), { target: { value: "13" } });
			click(dialog, "Add");
			await waitFor(() =>
				expect(dialog.getByRole("status").textContent).toBe(
					"Budi (@budi.k) is now a manager.",
				),
			);
			expect(mockAddManager).toHaveBeenCalledWith(7, 1, 13);
			expect(
				dialog.getByRole("button", { name: "Remove Budi (@budi.k)" }),
			).toBeTruthy();
			expect(options(dialog)).toEqual(["Choose a person", "Budi (@budi)"]);
			expect(picker(dialog).value).toBe("");
			expect(document.activeElement).toBe(picker(dialog));

			// The next save uses the version the reload brought.
			mockUpdateSettings.mockResolvedValue({ ...appointable, version: 10 });
			fireEvent.click(box(dialog, "Sprint planning"));
			expect(mockUpdateSettings).toHaveBeenCalledWith(7, 1, {
				version: 9,
				sprintsEnabled: true,
			});
			expect(dialog.getByRole("status").textContent).toBe("");
			await waitFor(() =>
				expect(
					screen
						.getByRole("dialog", { name: "Project settings" })
						.getAttribute("aria-busy"),
				).toBe("false"),
			);
		});

		it("removes the right person when two share a name", async () => {
			mockListTrackerProjects.mockResolvedValue([
				{ ...appointable, managers: [budi, otherBudi] },
			]);
			render(<TrackerProjectPage />);
			const dialog = await openSettings();
			mockListTrackerProjects.mockResolvedValue([
				{ ...appointable, managers: [budi] },
			]);
			const remove = dialog.getByRole("button", {
				name: "Remove Budi (@budi.k)",
			});
			remove.focus();
			fireEvent.click(remove);
			await waitFor(() =>
				expect(dialog.getByRole("status").textContent).toBe(
					"Budi (@budi.k) is no longer a manager.",
				),
			);
			expect(mockRemoveManager).toHaveBeenCalledWith(7, 1, 13);
			expect(options(dialog)).toContain("Budi (@budi.k)");
			expect(document.activeElement).toBe(
				dialog.getByRole("button", { name: "Close" }),
			);
		});

		it("blocks every change while one is saving", async () => {
			const adding = deferred<unknown>();
			mockAddManager.mockReturnValueOnce(adding.promise);
			render(<TrackerProjectPage />);
			const dialog = await openSettings();
			fireEvent.change(picker(dialog), { target: { value: "12" } });
			click(dialog, "Add");
			click(dialog, "Add");
			click(dialog, "Remove Ana (@ana)");
			fireEvent.click(box(dialog, "Sprint planning"));
			expect(mockAddManager).toHaveBeenCalledTimes(1);
			expect(mockRemoveManager).not.toHaveBeenCalled();
			expect(mockUpdateSettings).not.toHaveBeenCalled();
			await act(async () => adding.resolve({ managers: [] }));
		});

		it("drops the controls when the server no longer allows appointing", async () => {
			mockAddManager.mockRejectedValueOnce(
				new ApiError("Only Owners and Admins can change this.", 403),
			);
			render(<TrackerProjectPage />);
			const dialog = await openSettings();
			mockListTrackerProjects.mockResolvedValue([
				{ ...appointable, canAppoint: false },
			]);
			fireEvent.change(picker(dialog), { target: { value: "12" } });
			dialog.getByRole("button", { name: "Add" }).focus();
			click(dialog, "Add");
			expect((await dialog.findByRole("alert")).textContent).toBe(
				"Only Owners and Admins can change this.",
			);
			await waitFor(() =>
				expect(dialog.queryByLabelText("Add a manager")).toBeNull(),
			);
			expect(document.activeElement).toBe(
				dialog.getByRole("button", { name: "Close" }),
			);
		});

		it("keeps the choice when adding fails", async () => {
			mockAddManager.mockRejectedValueOnce(new Error("offline"));
			render(<TrackerProjectPage />);
			const dialog = await openSettings();
			fireEvent.change(picker(dialog), { target: { value: "12" } });
			click(dialog, "Add");
			expect((await dialog.findByRole("alert")).textContent).toBe(
				"Couldn't change the managers. Check your connection and try again.",
			);
			expect(picker(dialog).value).toBe("12");
		});

		it("explains a member list that is loading or failed", async () => {
			const loading = deferred<never>();
			mockGetWorkspaceMembers.mockReturnValue(loading.promise);
			const first = render(<TrackerProjectPage />);
			expect(
				(await openSettings()).getByText("Loading workspace members…"),
			).toBeTruthy();
			first.unmount();

			mockGetWorkspaceMembers.mockRejectedValue(new Error("offline"));
			render(<TrackerProjectPage />);
			const dialog = await openSettings();
			expect(
				await dialog.findByText(
					"Couldn't load workspace members. Reload the page to add someone.",
				),
			).toBeTruthy();
			click(dialog, "Remove Ana (@ana)");
			await waitFor(() =>
				expect(mockRemoveManager).toHaveBeenCalledWith(7, 1, 11),
			);
		});
	});
});

describe("Subtasks in a project's List (#476)", () => {
	it("expands a Task into Subtasks that open their own page", async () => {
		const task = {
			...projectItem({ id: 1 }),
			subtasks: { done: 0, total: 1, canceled: 0 },
		};
		mockListWorkItems.mockResolvedValue([task, projectItem({ id: 2 })]);
		apiMock.listSubtasks.mockResolvedValue([
			projectItem({ id: 5, title: "Copy" }),
		]);
		render(<TrackerProjectPage />);
		const button = await screen.findByRole("button", {
			name: "Subtasks of CA-1: 0 of 1 done",
		});
		fireEvent.click(button);
		const link = await screen.findByRole("link", { name: /CA-5 Copy/ });
		expect(link.getAttribute("href")).toBe("/?task=CA-5");
		expect(apiMock.listSubtasks).toHaveBeenCalledWith(7, "CA-1");
		expect(screen.getAllByTestId(/^tracker-row-/)).toHaveLength(2);
		// Sorting measures this node; the open Subtasks would make it too tall.
		const measured = button.closest("[data-sortable-key]");
		expect(measured).toBeTruthy();
		expect(measured?.contains(link)).toBe(false);
		fireEvent.click(button);
		expect(screen.queryByRole("link", { name: /CA-5 Copy/ })).toBeNull();
	});
});

function groupBy(value: string) {
	fireEvent.change(screen.getByRole("combobox", { name: "Group by" }), {
		target: { value },
	});
}
