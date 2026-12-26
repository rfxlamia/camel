// @vitest-environment jsdom
// #472 (R3, R4): who can change the columns on a project's Board.
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	within,
} from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ToastProvider } from "../../shared/ToastContext";
import type { Column } from "../../types";
import { BoardPageSurface } from "./BoardPageSurface";
import { columnLocks } from "./columnLocks";

vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => ({
		activeWorkspaceId: 7,
		activeWorkspace: { id: 7, timezone: "UTC" },
		boardViewMode: "board",
		setBoardViewMode: vi.fn(),
	}),
}));
vi.mock("../../api", async () =>
	(await import("../../shared/apiMock.test-support")).apiModuleMock(),
);

import { apiMock } from "../../shared/apiMock.test-support";

const column = (
	id: number,
	title: string,
	projectId: number | null,
	extra: Partial<Column> = {},
): Column => ({
	id,
	title,
	position: id,
	wipLimit: null,
	policy: "",
	isDone: false,
	isSignable: false,
	signableAssigneeId: null,
	color: null,
	statusRole: "backlog",
	projectId,
	cards: [],
	...extra,
});

const workflow = (projectId: number | null) => [
	column(1, "Inbox", projectId),
	column(2, "Shipped", projectId, { isDone: true }),
];
const gap = (projectId: number | null) => [
	column(1, "Inbox", projectId),
	column(2, "Doing", projectId, { statusRole: "in_progress" }),
];

function Location() {
	return <output data-testid="location">{useLocation().pathname}</output>;
}

const setProjectScope = vi.fn();

async function renderBoard(
	columns: Column[],
	canManage: boolean,
	refresh: () => Promise<void> = async () => {},
) {
	const view = render(
		<MemoryRouter initialEntries={["/projects/5"]}>
			<ToastProvider>
				<BoardPageSurface
					project={{ id: 5, canManage, unplaced: [] }}
					board={{
						columns,
						setProjectScope,
						setColumns: vi.fn(),
						showSubtasks: false,
						setShowSubtasks: vi.fn(),
						metrics: null,
						activity: [],
						loadError: false,
						refreshTick: 0,
						refresh,
						cancelScheduledRefresh: () => {},
						saveCard: async () => "saved",
						deleteCard: async () => {},
						agentEvents: [],
						connectionRevision: 0,
						clearAgentEvents: () => {},
						clearFollowUpAgentEvents: () => {},
						ticketIntakeEvents: [],
						subscribeTrackerEvents: () => () => {},
						subscribeFocusEvents: () => () => {},
						subscribeCardEvents: () => () => {},
						subscribeMembershipEvents: () => () => {},
						refreshTrackerList: () => {},
						registerRefreshTrackerList: () => {},
					}}
				/>
				<Location />
			</ToastProvider>
		</MemoryRouter>,
	);
	await act(async () => {});
	return view;
}

const click = (name: string) =>
	act(async () => {
		fireEvent.click(screen.getByRole("button", { name }));
	});
const button = (name: string) => screen.queryByRole("button", { name });
const warning = () => screen.queryByRole("region", { name: "Missing columns" });

beforeEach(() => {
	for (const method of [
		apiMock.listWorkspaceSprints,
		apiMock.listTrackerProjects,
		apiMock.listWorkItems,
		apiMock.getWorkspaceMembers,
		apiMock.updateColumn,
	]) {
		method.mockResolvedValue({ sprints: [], members: [] });
	}
	apiMock.listTrackerVocabularies.mockResolvedValue([]);
	apiMock.listTrackerProjects.mockResolvedValue([]);
	apiMock.createColumn.mockResolvedValue(column(3, "New", 5));
});
afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});

it("lets a manager change the project's own columns", async () => {
	const view = await renderBoard(workflow(5), true);
	await click("Edit Inbox column");
	expect(screen.getByDisplayValue("Inbox").matches(":disabled")).toBe(false);
	expect(button("Save")).not.toBeNull();
	expect(button("Delete column")).not.toBeNull();

	await click("Add column");
	fireEvent.change(screen.getByPlaceholderText("Column title"), {
		target: { value: "Review" },
	});
	await click("Add column");
	expect(apiMock.createColumn).toHaveBeenCalledWith(7, "Review", 5);
	expect(setProjectScope).toHaveBeenCalledWith(5);
	view.unmount();
	expect(setProjectScope).toHaveBeenLastCalledWith(null);
});

it("offers the workspace columns on a customized project to a manager", async () => {
	const view = await renderBoard(workflow(5), true);
	expect(button("Use workspace columns")).not.toBeNull();
	view.unmount();

	await renderBoard(workflow(5), false);
	expect(button("Use workspace columns")).toBeNull();
});

it.each([
	[
		"others on a customized project",
		5,
		false,
		"Only Owners, Admins and this project's managers can change its columns.",
	],
	[
		"anyone on an inheriting project",
		null,
		true,
		"This project uses the workspace's columns. Change them in Tasks.",
	],
])("shows the settings read-only to %s", async (_, owner, manage, reason) => {
	await renderBoard(workflow(owner), manage);
	await click("Edit Inbox column");
	expect(screen.getByText(reason)).toBeTruthy();
	// One on the Board and one in the settings, for a manager who inherits.
	expect(
		screen.queryAllByRole("button", { name: "Customize columns" }),
	).toHaveLength(owner === null && manage ? 2 : 0);
	expect(screen.getByDisplayValue("Inbox").matches(":disabled")).toBe(true);
	expect(button("Save")).toBeNull();
	expect(button("Delete column")).toBeNull();
	expect(button("Add column")).toBeNull();
	await click("Close");
	expect(screen.queryByText(reason)).toBeNull();
});

it.each([
	"bar",
	"settings",
])("reloads the Board after Customize columns in the %s", async (where) => {
	const refresh = vi.fn(async () => {});
	apiMock.customizeProjectColumns.mockResolvedValue({ columns: [] });
	await renderBoard(workflow(null), true, refresh);
	await click("Edit Inbox column");
	const inSettings = within(
		screen.getByText(
			"This project uses the workspace's columns. Change them in Tasks.",
		),
	).getByRole("button", { name: "Customize columns" });
	const inBar = screen
		.getAllByRole("button", { name: "Customize columns" })
		.find((other) => other !== inSettings) as HTMLElement;
	expect(refresh).not.toHaveBeenCalled();

	await act(async () => {
		fireEvent.click(where === "bar" ? inBar : inSettings);
	});

	expect(apiMock.customizeProjectColumns).toHaveBeenCalledWith(7, 5);
	expect(refresh).toHaveBeenCalledOnce();
});

it("reloads the Board after the confirmed return", async () => {
	const refresh = vi.fn(async () => {});
	apiMock.getProjectColumnReturn.mockResolvedValue({ token: "t" });
	apiMock.returnProjectColumns.mockResolvedValue(undefined);
	await renderBoard(workflow(5), true, refresh);
	await click("Use workspace columns");
	expect(refresh).not.toHaveBeenCalled();

	await act(async () => {
		fireEvent.click(
			within(screen.getByRole("dialog")).getByRole("button", {
				name: "Use workspace columns",
			}),
		);
	});

	expect(apiMock.returnProjectColumns).toHaveBeenCalled();
	expect(refresh).toHaveBeenCalledOnce();
});

it("offers no customization to someone who cannot manage", async () => {
	await renderBoard(workflow(null), false);
	await click("Edit Inbox column");
	expect(button("Customize columns")).toBeNull();
});

it("warns a project's manager about a gap and repairs it there", async () => {
	await renderBoard(gap(5), true);
	await click("Mark as Done");
	expect(apiMock.updateColumn).toHaveBeenCalledWith(7, 2, { isDone: true });
});

it("does not warn someone who cannot repair the project's columns", async () => {
	await renderBoard(gap(5), false);
	expect(warning()).toBeNull();
});

it("sends anyone on an inheriting project to Tasks to repair a gap", async () => {
	await renderBoard(gap(null), false);
	expect(warning()?.textContent).toContain(
		"The workspace's columns have no Done column.",
	);
	await click("Fix in Tasks");
	expect(screen.getByTestId("location").textContent).toBe("/board");
});

it("keeps the only column of a project workflow, gap or not", () => {
	const message = "A project's workflow needs at least one column";
	const only = column(1, "Doing", 5, { statusRole: "in_progress" });
	expect(columnLocks([only]).get(1)?.delete).toBe(message);
	const backlog = column(1, "Inbox", 5);
	expect(columnLocks([backlog]).get(1)?.delete).toBe(message);
	expect(columnLocks([backlog]).get(1)?.slots.done).toBeDefined();
	expect(columnLocks([{ ...only, projectId: null }]).size).toBe(0);
});
