// #564: the page of an archived project.
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { Link, MemoryRouter, Route, Routes } from "react-router";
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
		<main tabIndex={-1}>
			<MemoryRouter initialEntries={["/projects/1"]}>
				<Link to="/projects/2">Other archived</Link>
				<Routes>
					<Route path="/projects/:projectId" element={<TrackerProjectPage />} />
					<Route path="/projects" element={<p>All projects</p>} />
				</Routes>
			</MemoryRouter>
		</main>,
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
	await waitFor(() => expect(document.activeElement).toBe(heading));
	expect(screen.queryByText("Project not found.")).toBeNull();
	expect(screen.queryByRole("button", { name: /rename|settings/i })).toBeNull();

	apiMock.unarchiveTrackerProject.mockResolvedValue(project);
	apiMock.listTrackerProjects.mockResolvedValue([project]);
	fireEvent.click(screen.getByRole("button", { name: "Bring back" }));
	expect(
		await screen.findByRole("button", { name: "Archive project" }),
	).toBeTruthy();
	expect(apiMock.unarchiveTrackerProject).toHaveBeenCalledWith(7, 1);
	await waitFor(() =>
		expect(document.activeElement).toBe(screen.getByRole("main")),
	);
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

it("lets an Owner or Admin delete it without bringing it back", async () => {
	apiMock.listArchivedProjects.mockResolvedValue([
		{ ...archived, canAppoint: false },
	]);
	open();
	await screen.findByRole("heading", { name: "Old site is archived" });
	expect(screen.queryByRole("button", { name: "Delete project" })).toBeNull();
	cleanup();

	apiMock.listArchivedProjects.mockResolvedValue([
		{ ...archived, canAppoint: true },
	]);
	apiMock.getTrackerProjectDeletion.mockResolvedValue({
		token: "t1",
		archived: true,
		counts: { epics: 0, tasks: 1, subtasks: 0 },
		losses: [],
	});
	apiMock.deleteTrackerProject.mockResolvedValue(undefined);
	open();
	fireEvent.click(
		await screen.findByRole("button", { name: "Delete project" }),
	);
	const dialog = await screen.findByRole("dialog");
	await within(dialog).findByRole("radio", { name: /^Keep/ });
	fireEvent.click(
		within(dialog).getByRole("button", { name: "Delete project" }),
	);
	await screen.findByText("All projects");
	expect(apiMock.deleteTrackerProject).toHaveBeenCalledWith(7, 1, {
		work: "keep",
		confirm: "t1",
	});
});

it("does not show one archived project on the page of another", async () => {
	const other = { ...archived, id: 2, name: "Older site" };
	apiMock.listArchivedProjects.mockResolvedValue([archived, other]);
	open();
	await screen.findByRole("heading", { name: "Old site is archived" });
	let answer = (_projects: unknown[]) => {};
	apiMock.listArchivedProjects.mockReturnValue(
		new Promise((resolve) => {
			answer = resolve;
		}),
	);
	fireEvent.click(screen.getByRole("link", { name: "Other archived" }));
	expect(screen.queryByRole("heading", { name: /is archived/ })).toBeNull();
	expect(screen.queryByText("Project not found.")).toBeNull();
	answer([archived, other]);
	const heading = await screen.findByRole("heading", {
		name: "Older site is archived",
	});
	await waitFor(() => expect(document.activeElement).toBe(heading));
});

it("leaves the next page alone when a project is back after the member left", async () => {
	const other = { ...archived, id: 2, name: "Older site" };
	apiMock.listArchivedProjects.mockResolvedValue([archived, other]);
	open();
	await screen.findByRole("heading", { name: "Old site is archived" });
	let answer = () => {};
	apiMock.unarchiveTrackerProject.mockReturnValue(
		new Promise<void>((resolve) => {
			answer = resolve;
		}),
	);
	fireEvent.click(screen.getByRole("button", { name: "Bring back" }));
	fireEvent.click(screen.getByRole("link", { name: "Other archived" }));
	await screen.findByRole("heading", { name: "Older site is archived" });
	const loads = apiMock.listTrackerProjects.mock.calls.length;
	await act(async () => answer());
	expect(apiMock.listTrackerProjects).toHaveBeenCalledTimes(loads);
	screen.getByRole("heading", { name: "Older site is archived" });
});
