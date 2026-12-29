import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { useReducer } from "react";
import {
	createMemoryRouter,
	Link,
	Outlet,
	RouterProvider,
	useBlocker,
	useLocation,
} from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** `switchTo` is what a switch does to the layout: it renders again. */
const workspace = vi.hoisted(() => ({
	id: 7,
	switchTo: (_id: number) => {},
}));
const { board, mockBoard, focusSession, openSettings } = vi.hoisted(() => {
	const board = { emit: (_event: unknown) => {} };
	const mockBoard = {
		refreshTrackerList: () => {},
		connectionRevision: 0,
		subscribeCardEvents: () => () => {},
		subscribeTrackerEvents: (callback: (event: unknown) => void) => {
			board.emit = callback;
			return () => {};
		},
	};
	const focusSession = {
		session: null as object | null,
		focus: vi.fn(),
		switchTo: vi.fn(),
	};
	return { board, mockBoard, focusSession, openSettings: vi.fn() };
});
vi.mock("../api", async () =>
	(await import("../shared/apiMock.test-support")).apiModuleMock(),
);
vi.mock("../features/board", () => ({
	SubtaskCardSections: (props: { onCommentDraft: (has: boolean) => void }) => (
		<textarea
			aria-label="Comment"
			onChange={(event) => props.onCommentDraft(event.target.value !== "")}
		/>
	),
	useBoard: () => mockBoard,
}));
vi.mock("../features/starred", () => ({ StarButton: () => null }));
vi.mock("../features/focus/FocusSessionContext", () => ({
	useFocusSession: () => ({ ...focusSession }),
}));
vi.mock("../features/settings", () => ({
	useSettingsModal: () => ({ openSettings }),
}));
vi.mock("../features/search/useSearchResults", () => ({
	useSearchResults: () => ({ rows: [], loading: false, error: false }),
}));
vi.mock("../shared/WorkspaceContext", () => ({
	useWorkspace: () => ({
		activeWorkspaceId: workspace.id,
		activeWorkspace: { name: "Demo" },
		focusModeEnabled: true,
		user: { id: 1 },
	}),
}));
vi.mock("../shared/ToastContext", () => ({
	useShowToast: () => () => {},
	useToastState: () => ({ message: "Saved", type: "success" }),
}));

import { ApiError } from "../api";
import { GlobalSearch } from "../features/search";
import { apiMock, resetApiMock } from "../shared/apiMock.test-support";
import { makeFocusSession } from "../shared/focusFixtures.test-support";
import {
	openTaskKey,
	taskPath,
	useOpenTask,
	useTaskLink,
} from "../shared/taskLink";
import {
	makeWorkItem,
	backlogStatus as status,
} from "../shared/trackerFixtures.test-support";
import TaskDrawer from "./TaskDrawer";

const parent = { id: 9, key: "CK-9", title: "Launch" };
const PLANNING = "/projects/1?view=planning&epic=4";

/** Every `openTask` that the layout got: the memoized Board needs the same one. */
const openers = new Set<(href: string) => void>();

/** An Epic drawer below, whose blocker is older than the task's. */
function OtherBlocker() {
	useBlocker(() => false);
	return null;
}
function Page() {
	const taskLink = useTaskLink();
	return (
		<Link {...taskLink(taskPath("CK-1"))}>
			<OtherBlocker />
			Open CK-1
		</Link>
	);
}
function Layout() {
	const { pathname, search } = useLocation();
	const [, render] = useReducer((count: number) => count + 1, 0);
	workspace.switchTo = (id) => {
		workspace.id = id;
		render();
	};
	const key = openTaskKey(search);
	openers.add(useOpenTask());
	return (
		<>
			<output data-testid="at">{pathname + search}</output>
			<main>
				<Outlet />
			</main>
			<GlobalSearch />
			{key && <TaskDrawer taskKey={key} />}
		</>
	);
}
function start(entries: string[]) {
	const router = createMemoryRouter(
		[
			{
				element: <Layout />,
				children: [
					{ path: "/projects/1", element: <Page /> },
					{ path: "*", element: null },
				],
			},
		],
		{ initialEntries: entries },
	);
	render(<RouterProvider router={router} />);
	return router;
}
const at = () => screen.getByTestId("at").textContent;
const title = async (value: string) =>
	(await screen.findByDisplayValue(value)) as HTMLTextAreaElement;
/** From /team to Planning, and there into the task. */
async function openFromPlanning() {
	const router = start(["/team"]);
	await act(() => router.navigate(PLANNING));
	fireEvent.click(screen.getByRole("link", { name: "Open CK-1" }));
	await title("Task CK-1");
	return router;
}
const clickClose = () =>
	fireEvent.click(screen.getByRole("button", { name: "Close" }));
const edit = async () =>
	fireEvent.change(await title("Task CK-1"), { target: { value: "Mine" } });
const question = () =>
	screen.findByRole("dialog", { name: "Leave with unsaved changes?" });

const answer = (name: "Keep editing" | "Discard changes") =>
	fireEvent.click(screen.getByRole("button", { name }));
async function searchSettings() {
	fireEvent.keyDown(window, { key: "k", metaKey: true });
	const input = await screen.findByRole("combobox", { name: /Search tasks/ });
	fireEvent.change(input, { target: { value: "settings" } });
	await screen.findByRole("option", { name: /Settings/ });
	fireEvent.keyDown(input, { key: "Enter" });
}
const clickFocus = () =>
	act(async () =>
		fireEvent.click(screen.getByRole("button", { name: "Focus on this task" })),
	);

beforeEach(() => {
	workspace.id = 7;
	focusSession.session = null;
	focusSession.focus.mockReset().mockResolvedValue(undefined);
	focusSession.switchTo.mockReset().mockResolvedValue(undefined);
	openSettings.mockReset();
	apiMock.getWorkItem.mockImplementation(async (_ws: number, key: string) =>
		makeWorkItem({
			status,
			id: Number(key.slice(3)),
			key,
			title: `Task ${key}`,
			...(key === "CK-1" && { parent }),
		}),
	);
	apiMock.getWorkItemChangelog.mockResolvedValue({ events: [] });
	for (const list of [
		apiMock.listTrackerProjects,
		apiMock.listTrackerVocabularies,
		apiMock.listSubtasks,
		apiMock.listWorkItems,
	])
		list.mockResolvedValue([]);
	apiMock.getWorkspaceMembers.mockResolvedValue({ members: [] });
	apiMock.listTrackerDependencies.mockResolvedValue({ dependencies: [] });
	apiMock.getItemEstimate.mockResolvedValue({ source: "none" });
});
afterEach(() => {
	cleanup();
	resetApiMock();
});

it("opens over the page, loads the task once and has no Back", async () => {
	await openFromPlanning();
	expect(at()).toBe(`${PLANNING}&task=CK-1`);
	expect(screen.getByRole("dialog", { name: "CK-1" })).toBeTruthy();
	expect(screen.queryByRole("button", { name: /back/i })).toBeNull();
	expect(apiMock.getWorkItem).toHaveBeenCalledTimes(1);
});

it.each([
	["X", clickClose],
	[
		"a double click on X",
		() => {
			const button = screen.getByRole("button", { name: "Close" });
			act(() => {
				button.click();
				button.click();
			});
		},
	],
	[
		"Escape",
		() => fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" }),
	],
])("closes with %s, and Back then leaves the page", async (_name, close) => {
	const router = await openFromPlanning();
	close();
	await waitFor(() => expect(at()).toBe(PLANNING));
	expect(screen.queryByRole("dialog")).toBeNull();
	await act(() => router.navigate(-1));
	expect(at()).toBe("/team");
});

it("closes with the browser's Back, also after a move to the parent", async () => {
	const router = await openFromPlanning();
	fireEvent.click(screen.getByRole("link", { name: "CK-9 Launch" }));
	await title("Task CK-9");
	expect(at()).toBe(`${PLANNING}&task=CK-9`);
	expect(screen.getAllByRole("dialog")).toHaveLength(1);
	await act(() => router.navigate(-1));
	expect(at()).toBe(PLANNING);
});

it("drops the task from a shared link", async () => {
	start([`${PLANNING}&task=CK-1#estimate`]);
	await title("Task CK-1");
	clickClose();
	await waitFor(() => expect(at()).toBe(PLANNING));
});

it("says when there is no such task, and closes", async () => {
	apiMock.getWorkItem.mockRejectedValue(new Error("404"));
	start([`${PLANNING}&task=CK-1`]);
	await screen.findByText("Task not found.");
	fireEvent.click(screen.getAllByRole("button", { name: "Close" })[1]);
	await waitFor(() => expect(at()).toBe(PLANNING));
});

it("asks before an unsaved draft goes, and keeps it", async () => {
	const router = await openFromPlanning();
	await edit();
	clickClose();
	await question();
	fireEvent.click(screen.getByRole("button", { name: "Keep editing" }));
	expect(at()).toBe(`${PLANNING}&task=CK-1`);
	await title("Mine");

	// Back and a move to another task ask too.
	await act(() => router.navigate(-1));
	await question();
	fireEvent.click(screen.getByRole("button", { name: "Keep editing" }));
	fireEvent.click(screen.getByRole("link", { name: "CK-9 Launch" }));
	await question();
	fireEvent.click(screen.getByRole("button", { name: "Keep editing" }));
	await title("Mine");

	clickClose();
	await question();
	fireEvent.click(screen.getByRole("button", { name: "Discard changes" }));
	await waitFor(() => expect(at()).toBe(PLANNING));
	expect(screen.queryByRole("dialog")).toBeNull();
});

it("can close after a save that landed while it asked", async () => {
	await openFromPlanning();
	await edit();
	let land = () => {};
	apiMock.updateWorkItem.mockImplementation(
		() =>
			new Promise((resolve) => {
				land = () =>
					resolve(
						makeWorkItem({
							status,
							id: 1,
							key: "CK-1",
							title: "Mine",
							version: 2,
						}),
					);
			}),
	);
	fireEvent.click(screen.getByRole("button", { name: "Save" }));
	await waitFor(() => expect(apiMock.updateWorkItem).toHaveBeenCalled());
	clickClose();
	await question();
	await act(async () => land());
	await waitFor(() =>
		expect(screen.queryByText("Leave with unsaved changes?")).toBeNull(),
	);
	expect(at()).toBe(`${PLANNING}&task=CK-1`);
	clickClose();
	await waitFor(() => expect(at()).toBe(PLANNING));
});

it.each([
	false,
	true,
])("closes once without asking when the task is deleted (asking: %s)", async (asking) => {
	await openFromPlanning();
	await edit();
	if (asking) {
		clickClose();
		await question();
	}
	await act(async () =>
		board.emit({ type: "tracker.deleted", payload: { key: "CK-1" } }),
	);
	await waitFor(() => expect(at()).toBe(PLANNING));
	expect(screen.queryByRole("dialog")).toBeNull();
});

it("follows a renamed key and still closes by one step back", async () => {
	apiMock.getWorkItem.mockImplementation(async (_ws: number, key: string) =>
		makeWorkItem({
			status,
			id: 1,
			key: "NEW-1",
			title: "Renamed",
			...(key === "CK-1" && { canonicalKey: "NEW-1", redirectFrom: "CK-1" }),
		}),
	);
	const router = start(["/team"]);
	await act(() => router.navigate(PLANNING));
	fireEvent.click(screen.getByRole("link", { name: "Open CK-1" }));
	await title("Renamed");
	expect(at()).toBe(`${PLANNING}&task=NEW-1`);
	clickClose();
	await waitFor(() => expect(at()).toBe(PLANNING));
	await act(() => router.navigate(-1));
	expect(at()).toBe("/team");
});

it("asks before a started comment of a column task goes (#600)", async () => {
	apiMock.getWorkItem.mockResolvedValue(
		makeWorkItem({ status, id: 1, key: "CK-1", source: "board" }),
	);
	const router = start([PLANNING]);
	await act(() => router.navigate(`${PLANNING}&task=CK-1`));
	const comment = await screen.findByRole("textbox", { name: "Comment" });
	fireEvent.change(comment, { target: { value: "Almost" } });
	clickClose();
	await question();
	fireEvent.click(screen.getByRole("button", { name: "Keep editing" }));
	fireEvent.change(comment, { target: { value: "" } });
	clickClose();
	await waitFor(() => expect(at()).toBe(PLANNING));
});

it("opens over the page of that moment, always by the same function (#600)", async () => {
	openers.clear();
	const router = start(["/projects/1"]);
	await act(() => router.navigate("/team?tab=load"));
	expect(openers.size).toBe(1);
	const [openTask] = openers;
	act(() => openTask(taskPath("CK-1")));
	await title("Task CK-1");
	expect(at()).toBe("/team?tab=load&task=CK-1");
	await act(() => router.navigate("/focus"));
	await act(async () => openTask(taskPath("CK-1")));
	expect(at()).toBe("/board?task=CK-1");
});

it("keeps the draft when only the page below changes (#600)", async () => {
	const router = start(["/board/card/5?task=CK-1"]);
	await edit();
	await act(() => router.navigate("/board?task=CK-1", { replace: true }));
	expect(at()).toBe("/board?task=CK-1");
	expect(
		screen.queryByRole("dialog", { name: "Leave with unsaved changes?" }),
	).toBeNull();
	await title("Mine");
});

it.each([
	["its card", {}, "/board/card/1"],
	["the Board for a Subtask", { parent }, "/board"],
])("goes to %s from Open on board (#600)", async (_what, extra, path) => {
	apiMock.getWorkItem.mockResolvedValue(
		makeWorkItem({ status, id: 1, key: "CK-1", source: "board", ...extra }),
	);
	start([`${PLANNING}&task=CK-1`]);
	fireEvent.click(await screen.findByRole("button", { name: /Open on board/ }));
	await waitFor(() => expect(at()).toBe(path));
});

it("shows toasts above the page, inside the drawer", async () => {
	await openFromPlanning();
	expect(screen.getByRole("dialog").contains(screen.getByText("Saved"))).toBe(
		true,
	);
});

describe("reloading or closing the tab (#629)", () => {
	const warned = () => {
		const event = new Event("beforeunload", { cancelable: true });
		window.dispatchEvent(event);
		return event.defaultPrevented;
	};

	it("warns only while a field is unsaved, up to the save", async () => {
		await openFromPlanning();
		expect(warned()).toBe(false);
		await edit();
		expect(warned()).toBe(true);
		apiMock.updateWorkItem.mockResolvedValue(
			makeWorkItem({ status, id: 1, key: "CK-1", title: "Mine", version: 2 }),
		);
		fireEvent.click(screen.getByRole("button", { name: "Save" }));
		await waitFor(() => expect(warned()).toBe(false));
		await title("Mine");
	});

	it("stops once the draft is discarded and the drawer is closed", async () => {
		await openFromPlanning();
		await edit();
		expect(warned()).toBe(true);
		clickClose();
		await question();
		answer("Discard changes");
		await waitFor(() => expect(at()).toBe(PLANNING));
		expect(warned()).toBe(false);
	});

	it("warns while a comment is started", async () => {
		apiMock.getWorkItem.mockResolvedValue(
			makeWorkItem({ status, id: 1, key: "CK-1", source: "board" }),
		);
		start([`${PLANNING}&task=CK-1`]);
		const comment = await screen.findByRole("textbox", { name: "Comment" });
		fireEvent.change(comment, { target: { value: "Almost" } });
		expect(warned()).toBe(true);
		fireEvent.change(comment, { target: { value: "" } });
		expect(warned()).toBe(false);
	});
});

describe("another workspace under the open drawer (#628)", () => {
	const switchWorkspace = () => act(async () => workspace.switchTo(8));

	it.each([
		["a clean task", async () => {}],
		["an unsaved draft, without asking", edit],
		[
			"a draft whose question is open",
			async () => {
				await edit();
				clickClose();
				await question();
			},
		],
	])("closes by one step back with %s", async (_what, prepare) => {
		const router = await openFromPlanning();
		await prepare();
		await switchWorkspace();
		await waitFor(() => expect(at()).toBe(PLANNING));
		expect(screen.queryByRole("dialog")).toBeNull();
		expect(screen.queryByDisplayValue(/Task CK-1|Mine/)).toBeNull();
		// The key means nothing there, or another task.
		expect(apiMock.getWorkItem).not.toHaveBeenCalledWith(8, "CK-1");
		await act(() => router.navigate(-1));
		expect(at()).toBe("/team");
	});

	it.each([
		["the workspace switches", "a reload", switchWorkspace],
		["it closes", "a reload", async () => clickClose()],
		["the workspace switches", "a refused save", switchWorkspace],
		[
			"it closes",
			"a refused save",
			async () => {
				clickClose();
				await question();
				answer("Discard changes");
			},
		],
	])("stays closed when %s while %s finds a new key", async (_when, what, leave) => {
		await openFromPlanning();
		apiMock.getWorkItem.mockResolvedValue(
			makeWorkItem({
				status,
				id: 1,
				key: "NEW-1",
				canonicalKey: "NEW-1",
				redirectFrom: "CK-1",
			}),
		);
		// Held back until the drawer is gone.
		let land = () => {};
		const held = new Promise<void>((resolve) => {
			land = resolve;
		});
		if (what === "a reload") {
			apiMock.getWorkItemChangelog.mockReturnValue(
				held.then(() => ({ events: [] })),
			);
			await act(async () =>
				board.emit({ type: "tracker.updated", payload: { key: "CK-1" } }),
			);
		} else {
			apiMock.updateWorkItem.mockReturnValue(
				held.then(() => {
					throw new ApiError("Changed.", 409, "version_conflict");
				}),
			);
			await edit();
			fireEvent.click(screen.getByRole("button", { name: "Save" }));
			await waitFor(() => expect(apiMock.updateWorkItem).toHaveBeenCalled());
		}
		await leave();
		await waitFor(() => expect(at()).toBe(PLANNING));
		await act(async () => land());
		await waitFor(() => expect(apiMock.getWorkItem).toHaveBeenCalledTimes(2));
		await act(async () => {});
		expect(at()).toBe(PLANNING);
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	it("keeps the task when a reload fails in the same workspace", async () => {
		await openFromPlanning();
		apiMock.getWorkItem.mockRejectedValue(new Error("offline"));
		await act(async () =>
			board.emit({ type: "tracker.updated", payload: { key: "CK-1" } }),
		);
		expect(apiMock.getWorkItem).toHaveBeenCalledTimes(2);
		await title("Task CK-1");
	});
});

describe("Settings from search over the drawer (#600)", () => {
	it("opens once the drawer is gone", async () => {
		await openFromPlanning();
		const openedAt: unknown[] = [];
		openSettings.mockImplementation(() => openedAt.push(at()));
		await searchSettings();
		await waitFor(() => expect(openedAt).toEqual([PLANNING]));
		expect(screen.queryByRole("dialog")).toBeNull();
		// The link in the page gets focus back, unless it is gone by then.
		const [, options] = openSettings.mock.calls[0];
		expect(options.returnFocusTo.isConnected).toBe(true);
	});

	it("asks first: staying never opens it, discarding does", async () => {
		await openFromPlanning();
		await edit();
		await searchSettings();
		await question();
		expect(openSettings).not.toHaveBeenCalled();
		answer("Keep editing");
		await title("Mine");
		clickClose();
		await question();
		answer("Discard changes");
		await waitFor(() => expect(at()).toBe(PLANNING));
		expect(openSettings).not.toHaveBeenCalled();

		fireEvent.click(screen.getByRole("link", { name: "Open CK-1" }));
		await edit();
		await searchSettings();
		await question();
		answer("Discard changes");
		await waitFor(() => expect(openSettings).toHaveBeenCalledTimes(1));
		expect(at()).toBe(PLANNING);
	});

	it("forgets it when the page below moves while it asks", async () => {
		const router = start(["/board/card/5?task=CK-1"]);
		await edit();
		await searchSettings();
		await question();
		await act(() => router.navigate("/board?task=CK-1", { replace: true }));
		clickClose();
		await question();
		answer("Discard changes");
		await waitFor(() => expect(at()).toBe("/board"));
		expect(openSettings).not.toHaveBeenCalled();
	});
});

describe("Focus on this task from the drawer (#600)", () => {
	const active = () =>
		new ApiError(
			"Another task is in focus.",
			409,
			"session_active",
			undefined,
			undefined,
			makeFocusSession(),
		);

	it("starts at once without a draft", async () => {
		await openFromPlanning();
		await clickFocus();
		expect(focusSession.focus).toHaveBeenCalledWith({
			source: "tracker",
			taskId: 1,
		});
		await waitFor(() => expect(at()).toBe("/focus"));
	});

	it("asks before it starts, and starts nothing when the member stays", async () => {
		await openFromPlanning();
		await edit();
		await clickFocus();
		await question();
		expect(focusSession.focus).not.toHaveBeenCalled();
		answer("Keep editing");
		await title("Mine");
		expect(focusSession.focus).not.toHaveBeenCalled();

		await clickFocus();
		await question();
		await act(async () => answer("Discard changes"));
		expect(focusSession.focus).toHaveBeenCalledTimes(1);
		await waitFor(() => expect(at()).toBe("/focus"));
	});

	it("asks too when this task is already in focus", async () => {
		focusSession.session = { source: "tracker", taskId: 1 };
		await openFromPlanning();
		await edit();
		await clickFocus();
		await question();
		await act(async () => answer("Discard changes"));
		await waitFor(() => expect(at()).toBe("/focus"));
		expect(focusSession.focus).not.toHaveBeenCalled();
	});

	it("keeps the draft and its question when the start is refused", async () => {
		focusSession.focus.mockRejectedValue(new Error("offline"));
		await openFromPlanning();
		await edit();
		await clickFocus();
		await question();
		await act(async () => answer("Discard changes"));
		await title("Mine");
		clickClose();
		await question();
		expect(at()).toBe(`${PLANNING}&task=CK-1`);
	});

	it("keeps the draft when the switch is cancelled, and asks once when not", async () => {
		focusSession.focus.mockRejectedValue(active());
		await openFromPlanning();
		await edit();
		await clickFocus();
		await question();
		await act(async () => answer("Discard changes"));
		const dialog = await screen.findByRole("dialog", { name: /Switch focus/ });
		fireEvent.click(
			within(dialog).getByRole("button", { name: /Cancel|Keep/ }),
		);
		await title("Mine");
		clickClose();
		await question();
		answer("Keep editing");

		await clickFocus();
		await question();
		await act(async () => answer("Discard changes"));
		focusSession.focus.mockResolvedValue(undefined);
		await act(async () =>
			fireEvent.click(
				within(
					await screen.findByRole("dialog", { name: /Switch focus/ }),
				).getByRole("button", { name: /^Switch/ }),
			),
		);
		await waitFor(() => expect(at()).toBe("/focus"));
	});

	it("asks for words typed while a clean start was on its way", async () => {
		let land = () => {};
		focusSession.focus.mockImplementation(
			() =>
				new Promise<void>((resolve) => {
					land = resolve;
				}),
		);
		await openFromPlanning();
		await clickFocus();
		await edit();
		await act(async () => land());
		await question();
		expect(at()).toBe(`${PLANNING}&task=CK-1`);
	});
});
