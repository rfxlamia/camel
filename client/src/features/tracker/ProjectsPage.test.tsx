import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
	TrackerPhase,
	TrackerProject,
	TrackerVocabulary,
	WorkItem,
} from "../../types";

const {
	mockListWorkItems,
	mockListTrackerProjects,
	mockCreateTrackerProject,
	mockUpdateSettings,
	mockListTrackerVocabularies,
	mockGetWorkspaceMembers,
	mockShowToast,
	mockUseBoard,
	mockUseWorkspace,
} = vi.hoisted(() => ({
	mockListWorkItems: vi.fn(),
	mockListTrackerProjects: vi.fn(),
	mockCreateTrackerProject: vi.fn(),
	mockUpdateSettings: vi.fn(),
	mockListTrackerVocabularies: vi.fn(),
	mockGetWorkspaceMembers: vi.fn(),
	mockShowToast: vi.fn(),
	mockUseBoard: vi.fn(),
	mockUseWorkspace: vi.fn(),
}));

vi.mock("../../api", () => ({
	api: {
		listWorkItems: (...a: unknown[]) => mockListWorkItems(...a),
		listTrackerProjects: (...a: unknown[]) => mockListTrackerProjects(...a),
		createTrackerProject: (...a: unknown[]) => mockCreateTrackerProject(...a),
		updateTrackerProjectSettings: (...a: unknown[]) => mockUpdateSettings(...a),
		listTrackerVocabularies: (...a: unknown[]) =>
			mockListTrackerVocabularies(...a),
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

vi.mock("../board", () => ({
	useBoard: () => mockUseBoard(),
}));

vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => mockUseWorkspace(),
}));

vi.mock("../../shared/ToastContext", () => ({
	useShowToast: () => mockShowToast,
}));

import { ApiError } from "../../api";
import ProjectsPage from "./ProjectsPage";

const statuses: TrackerVocabulary[] = [
	{
		id: 1,
		kind: "status",
		name: "Backlog",
		position: 1000,
		colour: "oklch(0.7 0.1 200)",
		category: "backlog",
	},
	{
		id: 2,
		kind: "status",
		name: "In Progress",
		position: 3000,
		colour: "oklch(0.7 0.1 150)",
		category: "started",
	},
	{
		id: 5,
		kind: "status",
		name: "Done",
		position: 5000,
		colour: "oklch(0.7 0.1 140)",
		category: "completed",
	},
];

const canceledStatus: TrackerVocabulary = {
	...statuses[0]!,
	id: 8,
	name: "Canceled",
	category: "canceled",
};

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

const releaseProject: TrackerProject = {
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

const emptyProject: TrackerProject = {
	...releaseProject,
	id: 2,
	name: "Empty project",
	position: 2048,
	phases: [],
};

const canceledProject: TrackerProject = {
	...releaseProject,
	id: 3,
	name: "Canceled work",
	position: 3072,
	phases: [],
};

function inProjectItem(
	overrides: Partial<WorkItem> & { id: number },
): WorkItem {
	return {
		key: "CA-1",
		title: "Workspace Rename",
		description: "",
		source: "tracker",
		status: statuses[0]!,
		priority: null,
		labels: [],
		assignees: [],
		version: 1,
		createdAt: "2026-07-04T00:00:00Z",
		updatedAt: "2026-07-04T00:00:00Z",
		projectId: 1,
		phaseId: 9,
		startDate: null,
		endDate: null,
		completedAt: null,
		position: 1024,
		...overrides,
	};
}

let sseHandler: ((e: { type: string }) => void) | undefined;

function Location() {
	const { pathname, state } = useLocation();
	return (
		<p data-testid="location" data-state={JSON.stringify(state)}>
			{pathname}
		</p>
	);
}

function renderPage() {
	return render(
		<MemoryRouter initialEntries={["/projects"]}>
			<Routes>
				<Route path="/projects" element={<ProjectsPage />} />
				<Route path="/projects/:projectId" element={<Location />} />
			</Routes>
		</MemoryRouter>,
	);
}

beforeEach(() => {
	sseHandler = undefined;
	mockListTrackerProjects.mockResolvedValue([]);
	mockListWorkItems.mockResolvedValue([]);
	mockListTrackerVocabularies.mockImplementation(
		(_wsId: number, kind?: string) =>
			Promise.resolve(kind === "status" || kind === undefined ? statuses : []),
	);
	mockGetWorkspaceMembers.mockResolvedValue({ members: [] });
	mockUseWorkspace.mockReturnValue({ activeWorkspaceId: 7 });
	mockUseBoard.mockReturnValue({
		subscribeTrackerEvents: (cb: (e: { type: string }) => void) => {
			sseHandler = cb;
			return () => {};
		},
		registerRefreshTrackerList: vi.fn(),
		refreshTrackerList: vi.fn(),
	});
});

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
	vi.useRealTimers();
});

describe("ProjectsPage", () => {
	it("has no Items/Projects switcher, only its own search and create", async () => {
		renderPage();
		await screen.findByText(/no projects yet/i);
		expect(screen.queryByRole("navigation", { name: "Tracker view" })).toBe(
			null,
		);
		expect(screen.getByRole("searchbox", { name: /search projects/i }));
		expect(screen.queryByRole("button", { name: /group by/i })).toBeNull();
		expect(screen.queryByRole("button", { name: /new item/i })).toBeNull();
	});

	it("shows a create CTA when none exist", async () => {
		renderPage();
		expect(await screen.findByText(/no projects yet/i)).toBeTruthy();
		expect(
			screen.getByRole("button", { name: /create your first project/i }),
		).toBeTruthy();
	});

	it("opens the project modal, creates a project and shows the card without a manual refresh", async () => {
		mockListTrackerProjects
			.mockResolvedValueOnce([])
			.mockResolvedValueOnce([releaseProject]);
		mockCreateTrackerProject.mockResolvedValue(releaseProject);
		renderPage();
		await screen.findByText(/no projects yet/i);
		fireEvent.click(screen.getByRole("button", { name: /^new project$/i }));
		const modal = within(screen.getByRole("dialog"));
		fireEvent.change(modal.getByLabelText(/project name/i), {
			target: { value: "Rilis v2" },
		});
		fireEvent.click(modal.getByRole("button", { name: /create project/i }));
		await waitFor(() =>
			expect(mockCreateTrackerProject).toHaveBeenCalledWith(7, {
				name: "Rilis v2",
			}),
		);
		await waitFor(() => expect(screen.getByText("Rilis v2")).toBeTruthy());
	});

	it("surfaces the server's 400 inline for a blank project name", async () => {
		mockCreateTrackerProject.mockRejectedValueOnce(
			new ApiError("Name is required", 400),
		);
		renderPage();
		await screen.findByText(/no projects yet/i);
		fireEvent.click(screen.getByRole("button", { name: /^new project$/i }));
		const modal = within(screen.getByRole("dialog"));
		fireEvent.click(modal.getByRole("button", { name: /create project/i }));
		expect(await modal.findByText("Name is required")).toBeTruthy();
		expect(screen.getByRole("dialog")).toBeTruthy();
	});

	const question = () =>
		screen.findByRole("dialog", { name: "How does your team work?" });

	async function createProject() {
		renderPage();
		await screen.findByText(/no projects yet/i);
		fireEvent.click(screen.getByRole("button", { name: /^new project$/i }));
		fireEvent.change(screen.getByLabelText(/project name/i), {
			target: { value: "Rilis v2" },
		});
		fireEvent.click(screen.getByRole("button", { name: /create project/i }));
	}

	it("asks how the team works once the project exists, without waiting for the list", async () => {
		mockListTrackerProjects
			.mockResolvedValueOnce([])
			.mockReturnValueOnce(new Promise(() => {}));
		mockCreateTrackerProject.mockResolvedValue(releaseProject);
		await createProject();
		await question();
		expect(screen.getAllByRole("dialog")).toHaveLength(1);
		expect(mockListTrackerProjects).toHaveBeenCalledTimes(2);
		expect(mockUpdateSettings).not.toHaveBeenCalled();
	});

	it("still asks when the list reload fails", async () => {
		mockListTrackerProjects
			.mockResolvedValueOnce([])
			.mockRejectedValueOnce(new Error("offline"));
		mockCreateTrackerProject.mockResolvedValue(releaseProject);
		await createProject();
		await question();
	});

	it("skipping saves nothing and returns focus to New project", async () => {
		mockListTrackerProjects
			.mockResolvedValueOnce([])
			.mockResolvedValueOnce([releaseProject]);
		mockCreateTrackerProject.mockResolvedValue(releaseProject);
		await createProject();
		await question();
		fireEvent.click(screen.getByRole("button", { name: "Skip" }));
		expect(screen.queryByRole("dialog")).toBeNull();
		expect(mockUpdateSettings).not.toHaveBeenCalled();
		expect(document.activeElement).toBe(
			screen.getByRole("button", { name: /^new project$/i }),
		);
	});

	it("reloads the list after a preset is saved", async () => {
		mockListTrackerProjects.mockResolvedValue([]);
		mockCreateTrackerProject.mockResolvedValue(releaseProject);
		mockUpdateSettings.mockResolvedValue(releaseProject);
		await createProject();
		await question();
		fireEvent.click(screen.getByRole("radio", { name: /short cycles/ }));
		fireEvent.click(screen.getByRole("button", { name: "Use Scrum" }));
		await waitFor(() =>
			expect(mockListTrackerProjects).toHaveBeenCalledTimes(3),
		);
		expect(mockUpdateSettings).toHaveBeenCalledTimes(1);
	});

	it.each([
		["Open project", "/projects/1", "null"],
		["Take the tour", "/projects/1", '{"tour":true}'],
		["Done", "/projects", ""],
	])("%s leaves the first steps", async (name, path, state) => {
		mockCreateTrackerProject.mockResolvedValue(releaseProject);
		mockUpdateSettings.mockResolvedValue(releaseProject);
		await createProject();
		await question();
		fireEvent.click(screen.getByRole("radio", { name: /schedule phases/ }));
		fireEvent.click(screen.getByRole("button", { name: "Use Waterfall" }));
		fireEvent.click(await screen.findByRole("button", { name }));
		expect(screen.queryByRole("dialog")).toBeNull();
		if (path === "/projects") {
			expect(document.activeElement).toBe(
				screen.getByRole("button", { name: /^new project$/i }),
			);
		} else {
			const location = screen.getByTestId("location");
			expect(location.textContent).toBe(path);
			expect(location.dataset.state).toBe(state);
		}
	});

	it("does not ask when creating fails", async () => {
		mockCreateTrackerProject.mockRejectedValueOnce(new Error("offline"));
		await createProject();
		await screen.findByRole("alert");
		expect(screen.queryByText("How does your team work?")).toBeNull();
	});

	it("shows the project card palette and derives progress without canceled tasks", async () => {
		vi.useFakeTimers({ shouldAdvanceTime: true });
		vi.setSystemTime(new Date("2026-10-05T12:00:00"));
		const project = { ...releaseProject, id: 7 };
		mockListTrackerProjects.mockResolvedValueOnce([project]);
		mockListWorkItems.mockResolvedValueOnce([
			inProjectItem({
				id: 10,
				key: "CA-10",
				status: statuses[2]!,
				source: "board",
				projectId: project.id,
			}),
			inProjectItem({
				id: 11,
				key: "CA-11",
				status: statuses[1]!,
				endDate: "2026-09-20",
				projectId: project.id,
			}),
			inProjectItem({
				id: 12,
				key: "CA-12",
				status: canceledStatus,
				projectId: project.id,
			}),
		]);
		renderPage();
		const card = (await screen.findByRole("button", { name: "Rilis v2" }))
			.parentElement!;
		const progress = within(card).getByRole("progressbar");
		expect(card.classList.contains("rounded-lg")).toBe(true);
		expect(card.classList.contains("bg-cat-sky-100")).toBe(true);
		expect(progress.getAttribute("aria-valuenow")).toBe("50");
		expect(within(card).getByText("50%")).toBeTruthy();
		expect(within(card).getByText(/3 tasks/i)).toBeTruthy();
		expect(
			within(card).getByText("Overdue").classList.contains("bg-error-100"),
		).toBe(true);
	});

	it("distinguishes an empty project card from canceled work and zero percent", async () => {
		mockListTrackerProjects.mockResolvedValueOnce([
			releaseProject,
			emptyProject,
			canceledProject,
		]);
		mockListWorkItems.mockResolvedValueOnce([
			inProjectItem({ id: 10, key: "CA-10" }),
			inProjectItem({
				id: 11,
				key: "CA-11",
				projectId: canceledProject.id,
				status: canceledStatus,
			}),
		]);
		renderPage();

		const empty = await screen.findByRole("button", { name: "Empty project" });
		const emptyCard = within(empty.parentElement!);
		expect(emptyCard.getByText("No tasks")).toBeTruthy();
		expect(emptyCard.queryByRole("progressbar")).toBeNull();
		const canceled = screen.getByRole("button", { name: "Canceled work" });
		expect(
			within(canceled.parentElement!).getByText("No active work"),
		).toBeTruthy();
		const unfinished = screen.getByRole("button", { name: "Rilis v2" });
		expect(
			within(unfinished.parentElement!)
				.getByRole("progressbar")
				.getAttribute("aria-valuenow"),
		).toBe("0");
	});

	it("filters project cards by name and reports the count", async () => {
		mockListTrackerProjects.mockResolvedValueOnce([
			releaseProject,
			{ ...releaseProject, id: 2, name: "Migrasi JSX", phases: [] },
		]);
		renderPage();
		await screen.findByText("Rilis v2");
		fireEvent.change(
			screen.getByRole("searchbox", { name: /search projects/i }),
			{ target: { value: "migrasi" } },
		);
		await waitFor(() =>
			expect(screen.getByText("1 matching project")).toBeTruthy(),
		);
		expect(screen.queryByText("Rilis v2")).toBeNull();
	});

	it("keeps a project visible when one of its items matches the search", async () => {
		mockListTrackerProjects.mockResolvedValueOnce([releaseProject]);
		mockListWorkItems.mockResolvedValueOnce([
			inProjectItem({ id: 10, key: "CA-10", title: "Ship realtime sync" }),
		]);
		renderPage();
		await screen.findByText("Rilis v2");
		fireEvent.change(
			screen.getByRole("searchbox", { name: /search projects/i }),
			{ target: { value: "realtime" } },
		);
		await waitFor(() =>
			expect(screen.getByText("1 matching project")).toBeTruthy(),
		);
		expect(screen.getByText("Rilis v2")).toBeTruthy();
	});

	it("opens a project at /projects/:id", async () => {
		mockListTrackerProjects.mockResolvedValueOnce([releaseProject]);
		renderPage();
		fireEvent.click(await screen.findByRole("button", { name: "Rilis v2" }));
		expect(screen.getByTestId("location").textContent).toBe("/projects/1");
	});

	it("reloads and shows the card on tracker.project.created", async () => {
		renderPage();
		await screen.findByText(/no projects yet/i);
		mockListTrackerProjects.mockResolvedValueOnce([releaseProject]);
		sseHandler?.({ type: "tracker.project.created" });
		await waitFor(() => expect(screen.getByText("Rilis v2")).toBeTruthy());
	});

	it("drops the card on tracker.project.deleted", async () => {
		mockListTrackerProjects.mockResolvedValueOnce([releaseProject]);
		renderPage();
		await screen.findByText("Rilis v2");
		mockListTrackerProjects.mockResolvedValueOnce([]);
		sseHandler?.({ type: "tracker.project.deleted" });
		await waitFor(() => expect(screen.queryByText("Rilis v2")).toBeNull());
	});

	it("keeps cards mounted when items are empty during a refresh", async () => {
		mockListTrackerProjects.mockResolvedValueOnce([releaseProject]);
		renderPage();
		await waitFor(() => expect(screen.getByLabelText("Rilis v2")).toBeTruthy());

		let resolveItems: (value: WorkItem[]) => void = () => {};
		mockListWorkItems.mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					resolveItems = resolve;
				}),
		);
		mockListTrackerProjects.mockResolvedValueOnce([releaseProject]);
		sseHandler?.({ type: "tracker.project.updated" });
		expect(screen.queryByText("Loading…")).toBeNull();
		expect(screen.getByLabelText("Rilis v2")).toBeTruthy();
		resolveItems([]);
		await waitFor(() => expect(screen.getByLabelText("Rilis v2")).toBeTruthy());
	});

	it("surfaces a retry panel when the initial load fails", async () => {
		mockListWorkItems.mockRejectedValueOnce(new Error("network down"));
		renderPage();
		expect(await screen.findByText(/couldn't load projects/i)).toBeTruthy();
		expect(screen.queryByText(/no projects yet/i)).toBeNull();
		mockListTrackerProjects.mockResolvedValueOnce([releaseProject]);
		fireEvent.click(screen.getByRole("button", { name: /try again/i }));
		await waitFor(() => expect(screen.getByText("Rilis v2")).toBeTruthy());
	});
});
