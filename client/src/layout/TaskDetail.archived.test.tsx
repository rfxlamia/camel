// #564: an item of an archived project, opened by its link, can only be read.
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const board = vi.hoisted(() => ({ emit: (_event: { type: string }) => {} }));
const showToast = vi.hoisted(() => vi.fn());
const mockBoard = vi.hoisted(() => ({
	refreshTick: 0,
	refreshTrackerList: () => {},
	subscribeCardEvents: () => () => {},
	subscribeTrackerEvents: (handler: (e: { type: string }) => void) => {
		const before = board.emit;
		board.emit = (event) => {
			before(event);
			handler(event);
		};
		return () => {};
	},
}));
vi.mock("../api", async () =>
	(await import("../shared/apiMock.test-support")).apiModuleMock(),
);
vi.mock("../features/board", () => ({
	SubtaskCardSections: ({
		cardId,
		children,
	}: {
		cardId: number;
		children?: React.ReactNode;
	}) => (
		<>
			<p>Sections of {cardId}</p>
			{children}
		</>
	),
	useBoard: () => mockBoard,
}));
vi.mock("../features/starred", () => ({
	StarButton: () => <button type="button">Star</button>,
}));
vi.mock("../features/focus", () => ({
	default: () => <button type="button">Focus on this task</button>,
}));
vi.mock("../shared/WorkspaceContext", () => ({
	useWorkspace: () => ({ activeWorkspaceId: 7, user: { id: 1 } }),
}));
vi.mock("../shared/ToastContext", () => ({ useShowToast: () => showToast }));

import { apiMock, resetApiMock } from "../shared/apiMock.test-support";
import { DataRouter } from "../shared/dataRouter.test-support";
import {
	backlogStatus,
	makeEpic,
	makeProject,
	makeSprint,
	makeWorkItem,
	persiapan,
} from "../shared/trackerFixtures.test-support";
import type { WorkItem } from "../types";
import TaskDetail from "./TaskDetail";

const project = makeProject({
	id: 1,
	name: "Old site",
	phases: [persiapan],
	sprintsEnabled: true,
	timeEstimatesEnabled: true,
});
const live = makeWorkItem({
	id: 42,
	key: "CK-42",
	status: backlogStatus,
	title: "Write the copy",
	source: "board",
	columnId: 3,
	projectId: 1,
	phaseId: persiapan.id,
	epicId: 5,
	sprintId: 6,
});
const archived: WorkItem = { ...live, projectArchived: true };
const linked = makeWorkItem({
	status: backlogStatus,
	id: 43,
	key: "CK-43",
	title: "Pick a name",
});
const subtask = {
	...makeWorkItem({
		status: backlogStatus,
		id: 44,
		key: "CK-44",
		title: "First draft",
	}),
	parent: { id: 42, key: "CK-42", title: "Write the copy" },
	projectArchived: true,
};

const isOff = (field: Element) =>
	field.matches(":disabled, fieldset:disabled *");

const open = async () => {
	render(
		<DataRouter initialEntries={["/projects/1?task=CK-42"]}>
			<TaskDetail
				taskKey="CK-42"
				actionsSlot={document.body}
				onClose={() => {}}
				onStay={() => {}}
				onRenamed={() => {}}
			/>
		</DataRouter>,
	);
	return (await screen.findByLabelText("Title")) as HTMLTextAreaElement;
};

beforeEach(() => {
	board.emit = () => {};
	apiMock.getWorkItem.mockResolvedValue(archived);
	apiMock.getWorkItemChangelog.mockResolvedValue({ events: [] });
	apiMock.listTrackerProjects.mockResolvedValue([]);
	apiMock.listArchivedProjects.mockResolvedValue([project]);
	apiMock.listTrackerVocabularies.mockImplementation(async (_ws, kind) =>
		kind === "status" ? [backlogStatus] : [],
	);
	apiMock.getWorkspaceMembers.mockResolvedValue({ members: [] });
	apiMock.listTrackerEpics.mockResolvedValue({
		epics: [makeEpic({ id: 5, key: "CK-5", title: "Launch" })],
	});
	apiMock.listTrackerSprints.mockResolvedValue({
		sprints: [makeSprint({ id: 6, name: "Sprint 1" })],
	});
	apiMock.listSubtasks.mockResolvedValue([subtask]);
	apiMock.listWorkItems.mockImplementation(async (_ws, opts) =>
		opts?.projectId === 1 ? [archived, { ...linked, projectId: 1 }] : [],
	);
	apiMock.listTrackerDependencies.mockResolvedValue({
		dependencies: [{ predecessorId: 43, successorId: 42 }],
	});
	apiMock.getItemEstimate.mockResolvedValue({
		source: "assignees",
		minutes: 60,
		people: [{ id: 1, displayName: "Sinta", minutes: 60 }],
		subtasks: [],
		canManage: true,
		request: { dueDate: null, draft: null },
	});
});
afterEach(() => {
	cleanup();
	resetApiMock();
	vi.clearAllMocks();
});

it("shows everything of the Task and offers no change", async () => {
	const title = await open();
	await screen.findByText(/^Old site is archived/);
	fireEvent.click(await screen.findByText("Linked tasks (1)"));
	await screen.findByText("Pick a name");
	await screen.findByText("First draft");
	await screen.findByText("Sinta");
	expect(screen.getByText("Sections of 42")).toBeTruthy();
	expect(title.readOnly).toBe(true);
	expect(
		(screen.getByLabelText("Description") as HTMLTextAreaElement).readOnly,
	).toBe(true);
	for (const name of [/Old site/, /Persiapan/, /Launch/, /Sprint 1/, /Backlog/])
		expect(isOff(screen.getByRole("button", { name }))).toBe(true);
	expect(isOff(screen.getByLabelText("Start date"))).toBe(true);
	const usable = screen
		.getAllByRole("button")
		.filter((button) => !isOff(button))
		.map((button) => button.getAttribute("aria-label") ?? button.textContent);
	expect(usable).toEqual(["Bring back", "CK-43 Pick a name"]);
	expect(screen.queryByLabelText("Add a Subtask")).toBeNull();
});

it("can be changed again after its project was brought back", async () => {
	const title = await open();
	const back = await screen.findByRole("button", { name: "Bring back" });
	apiMock.unarchiveTrackerProject.mockResolvedValue(project);
	apiMock.getWorkItem.mockResolvedValue(live);
	apiMock.listTrackerProjects.mockResolvedValue([project]);
	fireEvent.click(back);
	await waitFor(() => expect(title.readOnly).toBe(false));
	expect(apiMock.unarchiveTrackerProject).toHaveBeenCalledWith(7, 1);
	expect(screen.queryByText(/is archived/)).toBeNull();
	expect(screen.getByRole("button", { name: "Star" })).toBeTruthy();
	await waitFor(() =>
		expect(document.activeElement?.contains(title)).toBe(true),
	);
	expect(document.activeElement).not.toBe(document.body);
});

it("keeps an unsaved draft to copy when the project is archived meanwhile", async () => {
	apiMock.getWorkItem.mockResolvedValue(live);
	apiMock.listTrackerProjects.mockResolvedValue([project]);
	const title = await open();
	fireEvent.change(title, { target: { value: "Write new copy" } });
	fireEvent.click(await screen.findByRole("button", { name: /Persiapan/ }));
	await screen.findByRole("listbox");

	apiMock.getWorkItem.mockResolvedValue(archived);
	apiMock.listTrackerProjects.mockResolvedValue([]);
	act(() => board.emit({ type: "tracker.project.archived" }));
	await screen.findByText(/^Old site is archived/);
	expect(title.value).toBe("Write new copy");
	expect(title.readOnly).toBe(true);
	expect(screen.queryByRole("listbox")).toBeNull();
	expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
	fireEvent.keyDown(title, { key: "Enter", ctrlKey: true });
	fireEvent.click(screen.getByRole("button", { name: "Discard" }));
	expect(title.value).toBe("Write the copy");
	expect(apiMock.updateCard).not.toHaveBeenCalled();
});
