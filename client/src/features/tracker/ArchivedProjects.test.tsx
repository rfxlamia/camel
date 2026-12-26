// #564: archiving a project, finding it with the filter and bringing it back.
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const board = vi.hoisted(() => ({
	emit: (_event: { type: string }) => {},
	connectionRevision: 0,
}));
const showToast = vi.hoisted(() => vi.fn());
vi.mock("../../api", async () =>
	(await import("../../shared/apiMock.test-support")).apiModuleMock(),
);
vi.mock("../board", () => ({
	useBoard: () => ({
		subscribeTrackerEvents,
		registerRefreshTrackerList,
		connectionRevision: board.connectionRevision,
	}),
}));
vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => ({ activeWorkspaceId: 7 }),
}));
vi.mock("../../shared/ToastContext", () => ({ useShowToast: () => showToast }));

const registerRefreshTrackerList = () => {};
const subscribeTrackerEvents = (handler: typeof board.emit) => {
	board.emit = handler;
	return () => {};
};

import { ApiError } from "../../api";
import { apiMock, resetApiMock } from "../../shared/apiMock.test-support";
import { makeProject } from "../../shared/trackerFixtures.test-support";
import { ArchiveProjectButton } from "./ArchiveProjectButton";
import ProjectsPage from "./ProjectsPage";

const live = makeProject({ id: 1, name: "Launch" });
const archived = makeProject({
	id: 2,
	name: "Old site",
	archivedAt: "2026-12-01T10:00:00Z",
	canManage: false,
	canAppoint: false,
});

const Location = () => <p data-testid="location">{useLocation().pathname}</p>;
const page = (element: React.ReactNode) =>
	render(
		<MemoryRouter initialEntries={["/here"]}>
			<Routes>
				<Route path="/here" element={element} />
				<Route path="*" element={<Location />} />
			</Routes>
		</MemoryRouter>,
	);
const button = (name: string | RegExp) => screen.getByRole("button", { name });

beforeEach(() => {
	apiMock.listTrackerProjects.mockResolvedValue([live]);
	apiMock.listArchivedProjects.mockResolvedValue([archived]);
	apiMock.listWorkItems.mockResolvedValue([]);
	apiMock.listTrackerVocabularies.mockResolvedValue([]);
	apiMock.getWorkspaceMembers.mockResolvedValue({ members: [] });
});
afterEach(() => {
	cleanup();
	resetApiMock();
	vi.clearAllMocks();
});

describe("the Archived filter on Projects", () => {
	const openFilter = async () => {
		page(<ProjectsPage />);
		await screen.findByText("Launch");
		expect(apiMock.listArchivedProjects).not.toHaveBeenCalled();
		const toggle = button("Archived");
		expect(toggle.getAttribute("aria-pressed")).toBe("false");
		fireEvent.click(toggle);
		return toggle;
	};

	it("shows archived projects in place of the others, and back", async () => {
		const toggle = await openFilter();
		expect(await screen.findByText("Old site")).toBeTruthy();
		expect(toggle.getAttribute("aria-pressed")).toBe("true");
		expect(screen.queryByText("Launch")).toBeNull();
		expect(screen.getByText("Archived 1 Dec 2026")).toBeTruthy();
		fireEvent.click(toggle);
		expect(await screen.findByText("Launch")).toBeTruthy();
		expect(screen.queryByText("Old site")).toBeNull();
	});

	it("searches them by name and counts what it shows", async () => {
		await openFilter();
		await screen.findByText("Old site");
		const search = (value: string) =>
			fireEvent.change(screen.getByRole("searchbox"), { target: { value } });
		search("SITE");
		expect(screen.getByRole("status").textContent).toBe("1 matching project");
		search("launch");
		expect(
			screen.getByText("No archived projects match “launch”."),
		).toBeTruthy();
		expect(screen.getByRole("status").textContent).toBe("0 matching projects");
	});

	it("brings one back, for any member", async () => {
		await openFilter();
		await screen.findByText("Old site");
		apiMock.unarchiveTrackerProject.mockResolvedValue({
			...archived,
			archivedAt: null,
		});
		apiMock.listArchivedProjects.mockResolvedValue([]);
		fireEvent.click(button("Bring back Old site"));
		expect(await screen.findByText("No archived projects.")).toBeTruthy();
		expect(apiMock.unarchiveTrackerProject).toHaveBeenCalledExactlyOnceWith(
			7,
			2,
		);
		expect(showToast).toHaveBeenCalledWith("Old site is back.", "success");
	});

	it("keeps the row and says so when that fails", async () => {
		await openFilter();
		await screen.findByText("Old site");
		apiMock.unarchiveTrackerProject.mockRejectedValue(new Error("offline"));
		fireEvent.click(button("Bring back Old site"));
		await waitFor(() =>
			expect(showToast).toHaveBeenCalledWith(
				"Couldn't bring back the project. Check your connection and try again.",
				"error",
			),
		);
		expect(screen.getByText("Old site")).toBeTruthy();
	});

	it("follows what others archive, and can try again after a failure", async () => {
		apiMock.listArchivedProjects.mockRejectedValueOnce(new Error("offline"));
		await openFilter();
		expect((await screen.findByRole("alert")).textContent).toContain(
			"Couldn't load archived projects.",
		);
		fireEvent.click(button("Try again"));
		await screen.findByText("Old site");
		apiMock.listArchivedProjects.mockResolvedValue([
			archived,
			{ ...archived, id: 3, name: "Older site" },
		]);
		act(() => board.emit({ type: "tracker.project.archived" }));
		expect(await screen.findByText("Older site")).toBeTruthy();
	});
});

describe("archiving a project", () => {
	const open = () => {
		page(<ArchiveProjectButton workspaceId={7} project={live} />);
		fireEvent.click(button("Archive project"));
		return within(screen.getByRole("dialog", { name: "Archive Launch?" }));
	};

	it("says what happens, archives and goes to Projects", async () => {
		const dialog = open();
		expect(screen.getByRole("dialog").textContent).toContain(
			"nobody can change it until somebody brings it back",
		);
		apiMock.archiveTrackerProject.mockResolvedValue(archived);
		fireEvent.click(dialog.getByRole("button", { name: "Archive" }));
		expect((await screen.findByTestId("location")).textContent).toBe(
			"/projects",
		);
		expect(apiMock.archiveTrackerProject).toHaveBeenCalledExactlyOnceWith(7, 1);
		expect(showToast).toHaveBeenCalledWith("Launch is archived.", "success");
	});

	it("changes nothing on Cancel", () => {
		fireEvent.click(open().getByRole("button", { name: "Cancel" }));
		expect(screen.queryByRole("dialog")).toBeNull();
		expect(apiMock.archiveTrackerProject).not.toHaveBeenCalled();
	});

	it.each([
		[
			new ApiError(
				"End the running sprint before archiving this project.",
				409,
				"sprint_running",
			),
			"End the running sprint before archiving this project.",
		],
		[
			new Error("offline"),
			"Couldn't archive the project. Check your connection and try again.",
		],
	])("stays and says why it did not work (%#)", async (error, message) => {
		const dialog = open();
		apiMock.archiveTrackerProject.mockRejectedValue(error);
		fireEvent.click(dialog.getByRole("button", { name: "Archive" }));
		expect((await dialog.findByRole("alert")).textContent).toBe(message);
		expect(showToast).not.toHaveBeenCalled();
	});
});
