import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TrackerEpic, TrackerProject, WorkItem } from "../../types";

vi.mock("../../api", async () =>
	(await import("../../shared/apiMock.test-support")).apiModuleMock(),
);

import { ApiError } from "../../api";
import { DataRouter } from "../../shared/dataRouter.test-support";
import {
	makeEpic,
	makeProject,
	makeWorkItem,
} from "../../shared/trackerFixtures.test-support";
import { ConvertProvider } from "./convertContext";
import { EpicDrawer } from "./EpicDrawer";
import type { SaveEpic } from "./useEpicDraft";

const showToast = vi.hoisted(() => vi.fn());
vi.mock("../../shared/ToastContext", () => ({
	useShowToast: () => showToast,
}));
const trash = vi.hoisted(() => vi.fn());
vi.mock("../../shared/workItemTrash", () => ({ trashWorkItem: trash }));
const convert = vi.hoisted(() => vi.fn());
vi.mock("../../shared/workItemConvert", async (original) => ({
	...(await original<object>()),
	convertWorkItem: convert,
}));
vi.mock("../../shared/workItemPrompts", async (original) => ({
	...(await original<object>()),
	askWorkItemPrompt: async () => true,
}));

const save = vi.fn<SaveEpic>();
const reorder =
	vi.fn<(after: number | null, version: number) => Promise<void>>();
const onAddTask = vi.fn();
const onMove = vi.fn();
const projects: TrackerProject[] = [
	makeProject({ id: 1, name: "Launch" }),
	makeProject({ id: 2, name: "Release" }),
];
const task = (id: number, done = false): WorkItem =>
	makeWorkItem({
		id,
		key: `CA-${id}`,
		title: `Task ${id}`,
		status: {
			id: done ? 2 : 1,
			kind: "status",
			name: done ? "Done" : "Todo",
			position: 1,
			colour: "#888",
			category: done ? "completed" : "backlog",
		},
		epicId: 40,
	});

let stored: TrackerEpic;
let siblings: TrackerEpic[] = [];
const offline = () => new Error("offline");

function Harness({ items = [] }: { items?: WorkItem[] }) {
	const opener = useRef<HTMLButtonElement>(null);
	const [open, setOpen] = useState(false);
	const [epic, setEpic] = useState(stored);
	const { pathname, search } = useLocation();
	const navigate = useNavigate();
	return (
		<>
			<p>
				At {pathname}
				{search}
			</p>
			<button ref={opener} type="button" onClick={() => setOpen(true)}>
				Open
			</button>
			<Link to="/elsewhere">Elsewhere</Link>
			<button type="button" onClick={() => navigate(-1)}>
				Browser back
			</button>
			{open && (
				<EpicDrawer
					epic={epic}
					items={items}
					statuses={[]}
					projects={projects}
					showEstimates={false}
					onAddTask={onAddTask}
					onMove={onMove}
					siblings={siblings}
					onReorder={reorder}
					onShowInPlanning={vi.fn()}
					save={async (changes, version) => {
						try {
							return await save(changes, version);
						} finally {
							setEpic(stored);
						}
					}}
					onClose={() => setOpen(false)}
					returnFocusRef={opener}
				/>
			)}
		</>
	);
}

function open(props?: { items?: WorkItem[] }) {
	render(
		<DataRouter initialEntries={["/before", "/planning"]}>
			<ConvertProvider
				workspaceId={7}
				tasks={props?.items ?? []}
				onDone={vi.fn()}
			>
				<Harness {...props} />
			</ConvertProvider>
		</DataRouter>,
	);
	fireEvent.click(screen.getByRole("button", { name: "Open" }));
	return screen.getByRole("dialog", { name: "CA-40" });
}

const title = () => screen.getByLabelText("Title") as HTMLInputElement;
const state = () => screen.getByLabelText("State") as HTMLSelectElement;
const type = (value: string) =>
	fireEvent.change(title(), { target: { value } });
const press = (name: string) =>
	fireEvent.click(screen.getByRole("button", { name }));
const pressEscape = () => fireEvent.keyDown(title(), { key: "Escape" });
const closed = () =>
	waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
const question = () =>
	screen.findByRole("dialog", { name: "Leave with unsaved changes?" });

beforeEach(() => {
	stored = makeEpic({ id: 40, title: "Checkout", description: "Old text" });
	siblings = [
		makeEpic({ id: 39, title: "First" }),
		stored,
		makeEpic({ id: 41, title: "Third" }),
	];
	vi.clearAllMocks();
	reorder.mockReset().mockResolvedValue(undefined);
	save.mockReset();
	save.mockImplementation(async (changes, version) => {
		if (version !== stored.version)
			throw new ApiError("stale", 409, "version_conflict");
		stored = { ...stored, ...changes, version: version + 1 };
		return stored;
	});
});
afterEach(cleanup);

describe("EpicDrawer saving", () => {
	it("saves the title on blur and the description on Cmd or Ctrl+Enter", async () => {
		open();
		screen.getByText("All changes saved");
		type("Fast checkout");
		screen.getByText("Unsaved changes");
		fireEvent.blur(title());
		await screen.findByText("Saving…");
		await screen.findByText("All changes saved");
		const description = screen.getByLabelText("Description");
		fireEvent.change(description, { target: { value: "New" } });
		fireEvent.keyDown(description, { key: "Enter", ctrlKey: true });
		await waitFor(() =>
			expect(save.mock.calls).toEqual([
				[{ title: "Fast checkout" }, 1],
				[{ description: "New" }, 2],
			]),
		);
	});

	it("saves the state when chosen, also Done when no task is open", async () => {
		open();
		fireEvent.change(state(), { target: { value: "in_progress" } });
		await waitFor(() =>
			expect(save).toHaveBeenCalledWith({ state: "in_progress" }, 1),
		);
		fireEvent.change(state(), { target: { value: "done" } });
		await waitFor(() =>
			expect(save).toHaveBeenLastCalledWith({ state: "done" }, 2),
		);
		expect(
			screen.queryByRole("region", { name: "Complete this epic" }),
		).toBeNull();
	});

	it("keeps the text of a failed save and sends it again", async () => {
		save.mockRejectedValueOnce(offline());
		open();
		type("Mine");
		fireEvent.blur(title());
		expect((await screen.findByRole("alert")).textContent).toMatch(
			/Couldn't save your changes/,
		);
		expect(title().value).toBe("Mine");
		press("Try again");
		await screen.findByText("All changes saved");
		expect(stored.title).toBe("Mine");
	});

	it("shows their text after a conflict and waits for Try again", async () => {
		save.mockImplementationOnce(async () => {
			stored = { ...stored, description: "Theirs", version: 2 };
			throw new ApiError("stale", 409, "version_conflict");
		});
		open();
		type("Mine");
		fireEvent.blur(title());
		await screen.findByText(/Someone else changed this epic/);
		expect(
			(screen.getByLabelText("Description") as HTMLTextAreaElement).value,
		).toBe("Theirs");
		await act(async () => {
			fireEvent.blur(title());
		});
		expect(save).toHaveBeenCalledTimes(1);
		press("Try again");
		await waitFor(() =>
			expect(save).toHaveBeenLastCalledWith({ title: "Mine" }, 2),
		);
	});

	it("asks for a title", async () => {
		open();
		type(" ");
		fireEvent.blur(title());
		await screen.findByText("Enter a title for this epic.");
		expect(save).not.toHaveBeenCalled();
	});
});

const startDate = () => screen.getByLabelText("Start date") as HTMLInputElement;
const targetDate = () =>
	screen.getByLabelText("Target date") as HTMLInputElement;

describe("EpicDrawer schedule", () => {
	it("saves a start and a target date, and clears one", async () => {
		open();
		fireEvent.change(startDate(), { target: { value: "2027-01-10" } });
		await screen.findByText("All changes saved");
		fireEvent.change(targetDate(), { target: { value: "2027-02-01" } });
		await screen.findByText("All changes saved");
		fireEvent.change(startDate(), { target: { value: "" } });
		fireEvent.blur(startDate());
		await waitFor(() => expect(save).toHaveBeenCalledTimes(3));
		await screen.findByText("All changes saved");
		expect(save.mock.calls).toEqual([
			[{ startDate: "2027-01-10" }, 1],
			[{ targetDate: "2027-02-01" }, 2],
			[{ startDate: null }, 3],
		]);
		expect(startDate().value).toBe("");
		expect(targetDate().value).toBe("2027-02-01");
	});

	it("waits for the field to lose focus while a date is emptied, and saves other data untouched", async () => {
		open();
		fireEvent.change(startDate(), { target: { value: "2027-01-10" } });
		await screen.findByText("All changes saved");
		fireEvent.change(startDate(), { target: { value: "" } });
		expect(save).toHaveBeenCalledTimes(1);
		fireEvent.blur(startDate());
		await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
		expect(save).toHaveBeenLastCalledWith({ startDate: null }, 2);
		await screen.findByText("All changes saved");
		expect(stored).toMatchObject({
			title: "Checkout",
			description: "Old text",
		});
	});

	it("shows the server's reason for dates it refused and saves again after a fix", async () => {
		save.mockRejectedValueOnce(
			new ApiError("Start date must be on or before the target date.", 400),
		);
		open();
		fireEvent.change(startDate(), { target: { value: "2027-03-02" } });
		expect((await screen.findByRole("alert")).textContent).toMatch(
			/Start date must be on or before the target date/,
		);
		expect(startDate().value).toBe("2027-03-02");
		press("Try again");
		await screen.findByText("All changes saved");
		expect(stored.startDate).toBe("2027-03-02");
	});

	it("shows the position and moves the Epic one step earlier or later", async () => {
		open();
		screen.getByText("Position 2 of 3");
		press("Move CA-40 earlier");
		await waitFor(() => expect(reorder).toHaveBeenLastCalledWith(null, 1));
		press("Move CA-40 later");
		await waitFor(() => expect(reorder).toHaveBeenLastCalledWith(41, 1));
	});

	it("puts the Epic after the one two places up", async () => {
		siblings = [
			makeEpic({ id: 37 }),
			makeEpic({ id: 38 }),
			makeEpic({ id: 39 }),
			stored,
		];
		open();
		press("Move CA-40 earlier");
		await waitFor(() => expect(reorder).toHaveBeenLastCalledWith(38, 1));
	});

	it("cannot move past the ends, and waits while a save is unsaved", () => {
		siblings = [stored, makeEpic({ id: 41 })];
		open();
		const earlier = screen.getByRole("button", {
			name: "Move CA-40 earlier",
		}) as HTMLButtonElement;
		expect(earlier.disabled).toBe(true);
		type("Changed");
		expect(
			(
				screen.getByRole("button", {
					name: "Move CA-40 later",
				}) as HTMLButtonElement
			).disabled,
		).toBe(true);
	});

	it("shows no order for an Epic that is alone", () => {
		siblings = [stored];
		open();
		expect(screen.queryByText(/Position \d+ of/)).toBeNull();
	});
});

const panel = () =>
	screen.queryByRole("region", { name: "Complete this epic" });
const reasonBox = () => screen.getByLabelText("Reason") as HTMLTextAreaElement;
const withOpenTasks = { items: [task(1), task(2, true)] };

describe("EpicDrawer completing", () => {
	it("asks for a reason before Done when Tasks are open, and sends it with the state", async () => {
		open(withOpenTasks);
		fireEvent.change(state(), { target: { value: "done" } });
		expect(panel()).not.toBeNull();
		expect(save).not.toHaveBeenCalled();
		const confirm = screen.getByRole("button", {
			name: "Complete epic",
		}) as HTMLButtonElement;
		expect(confirm.disabled).toBe(true);
		expect(document.activeElement).toBe(reasonBox());
		fireEvent.change(reasonBox(), { target: { value: " Cut scope " } });
		fireEvent.click(confirm);
		await waitFor(() =>
			expect(save).toHaveBeenCalledWith(
				{ state: "done", reason: "Cut scope" },
				1,
			),
		);
		await waitFor(() => expect(panel()).toBeNull());
		expect(stored.state).toBe("done");
	});

	it("closes on Cancel or Escape without closing the drawer or saving", () => {
		open(withOpenTasks);
		fireEvent.change(state(), { target: { value: "done" } });
		fireEvent.change(reasonBox(), { target: { value: "Later" } });
		fireEvent.keyDown(reasonBox(), { key: "Escape" });
		expect(panel()).toBeNull();
		screen.getByRole("dialog", { name: "CA-40" });
		expect(document.activeElement).toBe(state());
		fireEvent.change(state(), { target: { value: "done" } });
		expect(reasonBox().value).toBe("");
		press("Cancel");
		expect(panel()).toBeNull();
		expect(save).not.toHaveBeenCalled();
	});

	it("keeps the panel and the typed reason when the server refuses, and Complete epic retries", async () => {
		save.mockRejectedValueOnce(
			new ApiError("Reason is not accepted today.", 400),
		);
		open(withOpenTasks);
		fireEvent.change(state(), { target: { value: "done" } });
		fireEvent.change(reasonBox(), { target: { value: "Cut scope" } });
		press("Complete epic");
		expect(
			(await screen.findAllByText(/Reason is not accepted today/)).length,
		).toBeGreaterThan(0);
		expect(panel()).not.toBeNull();
		expect(reasonBox().value).toBe("Cut scope");
		press("Complete epic");
		await waitFor(() => expect(stored.state).toBe("done"));
		expect(save).toHaveBeenLastCalledWith(
			{ state: "done", reason: "Cut scope" },
			1,
		);
	});

	it("keeps state and reason after a failed connection, and Try again sends both", async () => {
		save.mockRejectedValueOnce(offline());
		open(withOpenTasks);
		fireEvent.change(state(), { target: { value: "done" } });
		fireEvent.change(reasonBox(), { target: { value: "Cut scope" } });
		press("Complete epic");
		await screen.findByRole("alert");
		press("Try again");
		await waitFor(() => expect(stored.state).toBe("done"));
		expect(save.mock.calls).toEqual([
			[{ state: "done", reason: "Cut scope" }, 1],
			[{ state: "done", reason: "Cut scope" }, 1],
		]);
	});

	it("opens the panel when the server wants a reason the page did not expect", async () => {
		save.mockRejectedValueOnce(
			new ApiError(
				"This Epic has 1 open task. Give a reason to complete it.",
				400,
			),
		);
		open();
		fireEvent.change(state(), { target: { value: "done" } });
		await screen.findByRole("region", { name: "Complete this epic" });
		fireEvent.change(reasonBox(), { target: { value: "Cut scope" } });
		press("Complete epic");
		await waitFor(() => expect(stored.state).toBe("done"));
	});

	it("completes a canceled Epic with no tasks at once", async () => {
		stored = { ...stored, state: "canceled" };
		open();
		fireEvent.change(state(), { target: { value: "done" } });
		await waitFor(() =>
			expect(save).toHaveBeenCalledWith({ state: "done" }, 1),
		);
	});

	it("shows when and why a Done Epic was completed, and nothing for an older one", () => {
		stored = {
			...stored,
			state: "done",
			completedOn: "2026-12-01",
			completionReason: "Cut scope",
		};
		open();
		screen.getByText(/Completed on .*Reason: Cut scope/);
		cleanup();
		stored = { ...stored, completedOn: null, completionReason: null };
		open();
		expect(screen.queryByText(/Completed on/)).toBeNull();
	});

	it("asks before the drawer closes over a typed reason", async () => {
		open(withOpenTasks);
		fireEvent.change(state(), { target: { value: "done" } });
		fireEvent.change(reasonBox(), { target: { value: "Cut scope" } });
		press("Close");
		await question();
		expect(save).not.toHaveBeenCalled();
	});
});

describe("EpicDrawer leaving", () => {
	it("saves on Escape, closes once and gives the focus back", async () => {
		open();
		type("Fast");
		pressEscape();
		pressEscape();
		await closed();
		expect(save.mock.calls).toEqual([[{ title: "Fast" }, 1]]);
		expect(document.activeElement).toBe(
			screen.getByRole("button", { name: "Open" }),
		);
	});

	it("asks when the save fails; keeping goes on, discarding closes", async () => {
		save.mockRejectedValue(offline());
		open();
		type("Mine");
		pressEscape();
		await question();
		press("Keep editing");
		expect(title().value).toBe("Mine");
		press("Close");
		await question();
		press("Discard changes");
		await closed();
		expect(stored.title).toBe("Checkout");
	});

	it("tells why Done was refused instead of closing over it", async () => {
		save.mockRejectedValueOnce(
			new ApiError("Finish 2 tasks first.", 409, "open_tasks"),
		);
		open({ items: [task(1, true)] });
		fireEvent.change(state(), { target: { value: "done" } });
		pressEscape();
		expect((await question()).textContent).toContain("Finish 2 tasks first.");
		press("Keep editing");
		expect(state().value).toBe("planned");
	});

	it.each([
		[
			"a link",
			() => fireEvent.click(screen.getByText("Elsewhere")),
			"/elsewhere",
		],
		["the browser's Back", () => press("Browser back"), "/before"],
	])("saves before %s goes on", async (_, leave, path) => {
		open();
		type("Fast");
		leave();
		await screen.findByText(`At ${path}`);
		expect(stored.title).toBe("Fast");
	});

	it("stays on the page when asked to keep editing, and leaves on discard", async () => {
		save.mockRejectedValue(offline());
		open();
		type("Mine");
		press("Browser back");
		await question();
		press("Keep editing");
		screen.getByText("At /planning");
		expect(title().value).toBe("Mine");
		press("Browser back");
		await question();
		press("Discard changes");
		await screen.findByText("At /before");
	});

	it("lets the newest of two navigations win, during the save and after", async () => {
		let fail!: (error: unknown) => void;
		save.mockImplementationOnce(
			() => new Promise((_, reject) => (fail = reject)),
		);
		open();
		type("Mine");
		press("Browser back");
		await screen.findByText("Saving…");
		fireEvent.click(screen.getByText("Elsewhere"));
		await act(async () => fail(offline()));
		await question();
		press("Browser back");
		await act(async () => {});
		press("Discard changes");
		await screen.findByText("At /before");
	});

	it("holds a second navigation too while it tells about a refused state", async () => {
		save.mockRejectedValueOnce(
			new ApiError("Finish 2 tasks first.", 409, "open_tasks"),
		);
		open({ items: [task(1, true)] });
		fireEvent.change(state(), { target: { value: "done" } });
		press("Browser back");
		await question();
		fireEvent.click(screen.getByText("Elsewhere"));
		await act(async () => {});
		screen.getByText("At /planning");
		press("Discard changes");
		await screen.findByText("At /elsewhere");
	});

	it("closes and stays on the page when Close follows a held navigation", async () => {
		save.mockRejectedValue(offline());
		open();
		type("Mine");
		press("Browser back");
		press("Close");
		await question();
		press("Discard changes");
		await closed();
		screen.getByText("At /planning");
	});

	it("warns before the tab closes, only while something is unsaved", () => {
		open();
		const warned = () => {
			const event = new Event("beforeunload", { cancelable: true });
			window.dispatchEvent(event);
			return event.defaultPrevented;
		};
		expect(warned()).toBe(false);
		type("Mine");
		expect(warned()).toBe(true);
	});

	it("opens again with the draft when the browser forced it shut", async () => {
		save.mockRejectedValue(offline());
		const dialog = open() as HTMLDialogElement;
		type("Mine");
		await act(async () => {
			dialog.open = false;
			fireEvent(dialog, new Event("close"));
		});
		await question();
		press("Keep editing");
		expect(dialog.open).toBe(true);
		expect(title().value).toBe("Mine");
	});
});

describe("EpicDrawer tasks", () => {
	it("counts the tasks and shows six of them first", () => {
		open({
			items: [1, 2, 3, 4, 5, 6, 7, 8].map((id) => task(id, id <= 3)),
		});
		screen.getByText("3 of 8 tasks");
		const links = () => screen.getAllByRole("link", { name: /CA-\d Task/ });
		expect(links()).toHaveLength(6);
		press("Show 2 more");
		expect(links()).toHaveLength(8);
		expect(screen.queryByRole("button", { name: /^Show \d+ more/ })).toBeNull();
	});

	it("says there are none yet, and takes none when Done", () => {
		open();
		screen.getByText("No tasks yet");
		screen.getByRole("button", { name: "Add task" });
		cleanup();
		stored = { ...stored, state: "done" };
		open();
		expect(screen.queryByRole("button", { name: "Add task" })).toBeNull();
	});

	it("saves before a task link is followed", async () => {
		open({ items: [task(1)] });
		type("Fast");
		fireEvent.click(screen.getByRole("link", { name: /Task 1/ }));
		await screen.findByText("At /planning?task=CA-1");
		expect(stored.title).toBe("Fast");
	});
});

describe("EpicDrawer actions", () => {
	const pick = (...names: string[]) => {
		press("More actions for CA-40");
		for (const name of names)
			fireEvent.click(screen.getByRole("menuitem", { name }));
	};
	const saved = { id: 40, title: "Fast", version: 2 };

	it("puts the menu inside the dialog; Escape closes only the menu", () => {
		const dialog = open();
		press("More actions for CA-40");
		const menu = screen.getByRole("menu");
		expect(dialog.contains(menu)).toBe(true);
		fireEvent.keyDown(menu, { key: "Escape" });
		expect(screen.queryByRole("menu")).toBeNull();
		screen.getByRole("dialog", { name: "CA-40" });
		expect(document.activeElement).toBe(
			screen.getByRole("button", { name: "More actions for CA-40" }),
		);
	});

	it.each([
		[
			"Convert",
			() => pick("Convert"),
			() => convert.mock.calls[0]?.[2].version,
		],
		["Delete", () => pick("Delete"), () => trash.mock.calls[0]?.[2]],
		[
			"Move",
			() => pick("Move to project", "Release"),
			() => onMove.mock.calls[0]?.[0].version,
		],
	])("saves the title first, then starts %s on the new version", async (_, start, version) => {
		open();
		type("Fast");
		start();
		await waitFor(() => expect(version()).toBe(saved.version));
		expect(stored).toMatchObject(saved);
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	it("asks instead of starting when the title could not be saved", async () => {
		save.mockRejectedValue(offline());
		open();
		type("Fast");
		press("Add task");
		await question();
		expect(onAddTask).not.toHaveBeenCalled();
		press("Discard changes");
		await closed();
		expect(onAddTask).toHaveBeenCalledOnce();
	});
});
