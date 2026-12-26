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
import type { TrackerEpic } from "../../types";

vi.mock("../../api", async () =>
	(await import("../../shared/apiMock.test-support")).apiModuleMock(),
);

import { ApiError } from "../../api";
import { DataRouter } from "../../shared/dataRouter.test-support";
import { makeEpic } from "../../shared/trackerFixtures.test-support";
import { EpicDrawer } from "./EpicDrawer";
import type { SaveEpic } from "./useEpicDraft";

const save = vi.fn<SaveEpic>();
let stored: TrackerEpic;
const offline = () => new Error("offline");

function Harness({ canFinish = false }: { canFinish?: boolean }) {
	const opener = useRef<HTMLButtonElement>(null);
	const [open, setOpen] = useState(false);
	const [epic, setEpic] = useState(stored);
	const { pathname } = useLocation();
	const navigate = useNavigate();
	return (
		<>
			<p>At {pathname}</p>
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
					progress={
						canFinish
							? { kind: "percent", completed: 1, total: 1, ratio: 1 }
							: { kind: "no-tasks" }
					}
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

function open(props?: { canFinish?: boolean }) {
	render(
		<DataRouter initialEntries={["/before", "/planning"]}>
			<Harness {...props} />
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

	it("saves the state when chosen, and offers Done only with a completed task", async () => {
		open();
		const done = () =>
			screen.getByRole("option", { name: "Done" }) as HTMLOptionElement;
		expect(done().disabled).toBe(true);
		fireEvent.change(state(), { target: { value: "in_progress" } });
		await waitFor(() =>
			expect(save).toHaveBeenCalledWith({ state: "in_progress" }, 1),
		);
		cleanup();
		open({ canFinish: true });
		expect(done().disabled).toBe(false);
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
		open({ canFinish: true });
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
