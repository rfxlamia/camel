// #564: the page of an archived project.
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
} from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const board = vi.hoisted(() => ({ emit: (_event: { type: string }) => {} }));
const showToast = vi.hoisted(() => vi.fn());
const subscribe = vi.hoisted(() => (handler: (e: { type: string }) => void) => {
	board.emit = handler;
	return () => {};
});
vi.mock("../api", async () =>
	(await import("../shared/apiMock.test-support")).apiModuleMock(),
);
vi.mock("../features/board", () => ({
	BoardPageSurface: () => null,
	useBoard: () => ({ subscribeTrackerEvents: subscribe }),
	useProjectColumns: () => null,
	useWorkspaceToday: () => "2026-12-26",
}));
vi.mock("../shared/WorkspaceContext", () => ({
	useWorkspace: () => ({ activeWorkspaceId: 7, user: { id: 1 } }),
}));
vi.mock("../shared/ToastContext", () => ({ useShowToast: () => showToast }));

import TrackerProjectPage from "../pages/TrackerProjectPage";
import { apiMock, resetApiMock } from "../shared/apiMock.test-support";
import { makeProject } from "../shared/trackerFixtures.test-support";

const project = makeProject({ id: 1, name: "Old site" });
const archived = { ...project, archivedAt: "2026-12-01T10:00:00Z" };

const open = () =>
	render(
		<MemoryRouter initialEntries={["/projects/1"]}>
			<Routes>
				<Route path="/projects/:projectId" element={<TrackerProjectPage />} />
				<Route path="/projects" element={<p>All projects</p>} />
			</Routes>
		</MemoryRouter>,
	);

beforeEach(() => {
	apiMock.listTrackerProjects.mockResolvedValue([]);
	apiMock.listArchivedProjects.mockResolvedValue([archived]);
	apiMock.listWorkItems.mockResolvedValue([]);
	apiMock.listTrackerVocabularies.mockResolvedValue([]);
	apiMock.listTrackerEpics.mockResolvedValue({ epics: [] });
	apiMock.getWorkspaceMembers.mockResolvedValue({ members: [] });
});
afterEach(() => {
	cleanup();
	resetApiMock();
	vi.clearAllMocks();
});

it("says that the project is archived and brings it back", async () => {
	open();
	const heading = await screen.findByRole("heading", {
		name: "Old site is archived",
	});
	expect(document.activeElement).toBe(heading);
	expect(screen.queryByText("Project not found.")).toBeNull();
	expect(screen.queryByRole("button", { name: /rename|settings/i })).toBeNull();

	apiMock.unarchiveTrackerProject.mockResolvedValue(project);
	apiMock.listTrackerProjects.mockResolvedValue([project]);
	fireEvent.click(screen.getByRole("button", { name: "Bring back" }));
	expect(
		await screen.findByRole("button", { name: "Archive project" }),
	).toBeTruthy();
	expect(apiMock.unarchiveTrackerProject).toHaveBeenCalledWith(7, 1);
});

it("changes to that notice when somebody archives the open project", async () => {
	apiMock.listTrackerProjects.mockResolvedValue([project]);
	open();
	await screen.findByRole("button", { name: "Archive project" });
	expect(apiMock.listArchivedProjects).not.toHaveBeenCalled();
	apiMock.listTrackerProjects.mockResolvedValue([]);
	act(() => board.emit({ type: "tracker.project.archived" }));
	await screen.findByRole("heading", { name: "Old site is archived" });
});

it("tells a project that is gone from a list that did not load", async () => {
	apiMock.listArchivedProjects.mockResolvedValue([]);
	open();
	await screen.findByText("Project not found.");
	cleanup();
	apiMock.listArchivedProjects.mockRejectedValue(new Error("offline"));
	open();
	await screen.findByRole("button", { name: "Retry" });
	expect(screen.queryByText("Project not found.")).toBeNull();
});
