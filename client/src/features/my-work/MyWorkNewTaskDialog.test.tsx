// @vitest-environment jsdom
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const {
	mockGetBoard,
	mockCreateCard,
	mockCreateWorkItem,
	mockGetMembers,
	mockListVocab,
	mockListProjects,
	mockUseWorkspace,
} = vi.hoisted(() => ({
	mockGetBoard: vi.fn(),
	mockCreateCard: vi.fn(),
	mockCreateWorkItem: vi.fn(),
	mockGetMembers: vi.fn(),
	mockListVocab: vi.fn(),
	mockListProjects: vi.fn(),
	mockUseWorkspace: vi.fn(),
}));

vi.mock("../../api", () => ({
	api: {
		getBoard: (...a: unknown[]) => mockGetBoard(...a),
		createCard: (...a: unknown[]) => mockCreateCard(...a),
		createWorkItem: (...a: unknown[]) => mockCreateWorkItem(...a),
		getWorkspaceMembers: (...a: unknown[]) => mockGetMembers(...a),
		listTrackerVocabularies: (...a: unknown[]) => mockListVocab(...a),
		listTrackerProjects: (...a: unknown[]) => mockListProjects(...a),
	},
}));

vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => mockUseWorkspace(),
}));

import MyWorkNewTaskDialog from "./MyWorkNewTaskDialog";
import { DEFAULT_MY_WORK_VIEW_STATE } from "./myWorkUtils";

function ws(id: number, name: string) {
	return { id, name, role: "member", isPersonal: false, memberCount: 2 };
}

function column(id: number, title: string, overrides = {}) {
	return {
		id,
		title,
		position: id,
		wipLimit: null,
		policy: "",
		isDone: false,
		isSignable: false,
		signableAssigneeId: null,
		color: null,
		cards: [],
		...overrides,
	};
}

function vocab(id: number, kind: string, name: string) {
	return { id, kind, name, position: id, colour: "#888" };
}

function deferred<T>() {
	let resolve!: (v: T) => void;
	let reject!: (e: unknown) => void;
	const promise = new Promise<T>((res, rej) => {
		resolve = res;
		reject = rej;
	});
	return { promise, resolve, reject };
}

const onClose = vi.fn();
const onCreated = vi.fn();
const onOpen = vi.fn();

function renderDialog(view = DEFAULT_MY_WORK_VIEW_STATE) {
	return render(
		<MyWorkNewTaskDialog
			open
			onClose={onClose}
			onCreated={onCreated}
			onOpen={onOpen}
			view={view}
		/>,
	);
}

async function typeTitle(text: string) {
	const input = await screen.findByRole("combobox", { name: /task title/i });
	fireEvent.change(input, { target: { value: text } });
}

beforeEach(() => {
	localStorage.clear();
	mockUseWorkspace.mockReturnValue({
		user: { id: 7 },
		workspaces: [ws(1, "Alpha"), ws(2, "Beta"), ws(3, "Gamma")],
		activeWorkspaceId: 1,
		reloadWorkspaces: vi.fn().mockResolvedValue([]),
	});
	mockGetBoard.mockResolvedValue({
		columns: [
			column(11, "Todo"),
			column(12, "Doing"),
			column(13, "Done", { isDone: true }),
		],
	});
	mockCreateCard.mockResolvedValue({ id: 55, key: "B-12" });
	mockCreateWorkItem.mockResolvedValue({ id: 66, key: "T-3" });
	mockGetMembers.mockResolvedValue({ members: [] });
	mockListVocab.mockImplementation(async (_id: number, kind: string) =>
		kind === "status"
			? [vocab(1, "status", "Backlog"), vocab(2, "status", "Todo")]
			: [],
	);
	mockListProjects.mockResolvedValue([]);
});

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});

describe("MyWorkNewTaskDialog render and submit", () => {
	it("opens with workspace, destination and column defaults", async () => {
		renderDialog();
		const dialog = await screen.findByRole("dialog", { name: "New task" });
		const workspace = within(dialog).getByRole("combobox", {
			name: "Workspace",
		}) as HTMLSelectElement;
		expect(Array.from(workspace.options).map((o) => o.textContent)).toEqual([
			"Alpha",
			"Beta",
			"Gamma",
		]);
		expect(
			within(dialog)
				.getByRole("button", { name: "Board" })
				.getAttribute("aria-pressed"),
		).toBe("true");
		expect(
			within(dialog)
				.getByRole("button", { name: "Tracker" })
				.getAttribute("aria-pressed"),
		).toBe("false");
		const column = (await within(dialog).findByRole("combobox", {
			name: "Column",
		})) as HTMLSelectElement;
		await waitFor(() => expect(column.value).toBe("11"));
		expect(within(dialog).getByText("You (always assigned)")).toBeTruthy();
	});

	it("creates a board card from the typed title", async () => {
		renderDialog();
		await screen.findByRole("combobox", { name: "Column" });
		await typeTitle("Fix login");
		fireEvent.click(screen.getByRole("button", { name: "Create task" }));
		await waitFor(() => expect(mockCreateCard).toHaveBeenCalledTimes(1));
		expect(mockCreateCard.mock.calls[0][0]).toBe(1);
		expect(mockCreateCard.mock.calls[0][1]).toMatchObject({
			title: "Fix login",
			columnId: 11,
		});
	});

	it("shows tracker defaults and the status picker, hiding the column", async () => {
		renderDialog();
		await screen.findByRole("combobox", { name: "Column" });
		expect(screen.queryByRole("button", { name: /^Status/ })).toBeNull();
		fireEvent.click(screen.getByRole("button", { name: "Tracker" }));
		expect(screen.queryByRole("combobox", { name: "Column" })).toBeNull();
		expect(screen.getByText("Backlog (default)")).toBeTruthy();
		expect(await screen.findByRole("button", { name: /^Status/ })).toBeTruthy();
		await typeTitle("Plan roadmap");
		fireEvent.click(screen.getByRole("button", { name: "Create task" }));
		await waitFor(() => expect(mockCreateWorkItem).toHaveBeenCalledTimes(1));
		expect(mockCreateCard).not.toHaveBeenCalled();
	});

	it("notes a tracker task created with a completed status as hidden from Active", async () => {
		mockListVocab.mockImplementation(async (_id: number, kind: string) =>
			kind === "status"
				? [
						vocab(1, "status", "Backlog"),
						{ ...vocab(2, "status", "Shipped"), category: "completed" },
					]
				: [],
		);
		renderDialog();
		await screen.findByRole("combobox", { name: "Column" });
		fireEvent.click(screen.getByRole("button", { name: "Tracker" }));
		fireEvent.click(await screen.findByRole("button", { name: /^Status/ }));
		fireEvent.click(await screen.findByRole("option", { name: /Shipped/ }));
		await typeTitle("Already done");
		fireEvent.click(screen.getByRole("button", { name: "Create task" }));
		await waitFor(() => expect(mockCreateWorkItem).toHaveBeenCalledTimes(1));
		expect(mockCreateWorkItem.mock.calls[0][1]).toMatchObject({ statusId: 2 });
		expect(await screen.findByText("Hidden by current filters")).toBeTruthy();
	});

	it("renders no date or attachment controls", async () => {
		renderDialog();
		await screen.findByRole("combobox", { name: "Column" });
		expect(screen.queryByText(/due date|start date|end date/i)).toBeNull();
		expect(screen.queryByText(/attach/i)).toBeNull();
	});
});

describe("MyWorkNewTaskDialog unavailable and pending states", () => {
	it("disables Board with a reason when no column is open", async () => {
		mockGetBoard.mockResolvedValue({
			columns: [column(13, "Done", { isDone: true })],
		});
		renderDialog();
		expect(
			await screen.findByText("This workspace has no open board columns"),
		).toBeTruthy();
		const board = screen.getByRole("button", {
			name: "Board",
		}) as HTMLButtonElement;
		expect(board.disabled).toBe(true);
		expect(
			screen
				.getByRole("button", { name: "Tracker" })
				.getAttribute("aria-pressed"),
		).toBe("true");
	});

	it("offers an inline Retry when columns fail to load", async () => {
		mockGetBoard.mockRejectedValueOnce(new Error("boom"));
		renderDialog();
		const retry = await screen.findByRole("button", { name: "Retry" });
		fireEvent.click(retry);
		expect(
			await screen.findByRole("combobox", { name: "Column" }),
		).toBeTruthy();
		expect(mockGetBoard).toHaveBeenCalledTimes(2);
	});

	it("makes no request for a blank or over-long title", async () => {
		renderDialog();
		await screen.findByRole("combobox", { name: "Column" });
		const create = screen.getByRole("button", { name: "Create task" });
		fireEvent.click(create);
		await typeTitle("x".repeat(256));
		expect((create as HTMLButtonElement).disabled).toBe(false);
		fireEvent.click(create);
		fireEvent.submit(create.closest("form") as HTMLFormElement);
		expect(mockCreateCard).not.toHaveBeenCalled();
		expect(mockCreateWorkItem).not.toHaveBeenCalled();
	});

	it("locks the workspace select and toggle while a create is pending", async () => {
		const pending = deferred<{ id: number; key: string }>();
		mockCreateCard.mockReturnValue(pending.promise);
		renderDialog();
		await screen.findByRole("combobox", { name: "Column" });
		await typeTitle("Slow one");
		fireEvent.click(screen.getByRole("button", { name: "Create task" }));
		await waitFor(() =>
			expect(
				(
					screen.getByRole("combobox", {
						name: "Workspace",
					}) as HTMLSelectElement
				).disabled,
			).toBe(true),
		);
		expect(
			(screen.getByRole("button", { name: "Tracker" }) as HTMLButtonElement)
				.disabled,
		).toBe(true);
		expect(
			(screen.getByRole("button", { name: "Board" }) as HTMLButtonElement)
				.disabled,
		).toBe(true);
		pending.resolve({ id: 1, key: "A-1" });
	});

	it("focuses the column select and shows the WIP message on 409", async () => {
		mockCreateCard.mockRejectedValue(
			Object.assign(new Error("WIP limit reached"), { status: 409 }),
		);
		renderDialog();
		const columnSelect = await screen.findByRole("combobox", {
			name: "Column",
		});
		await typeTitle("Overflow");
		fireEvent.click(screen.getByRole("button", { name: "Create task" }));
		expect(await screen.findByText("WIP limit reached")).toBeTruthy();
		await waitFor(() => expect(document.activeElement).toBe(columnSelect));
	});
});

describe("MyWorkNewTaskDialog success panel", () => {
	async function createInBeta(view = DEFAULT_MY_WORK_VIEW_STATE) {
		renderDialog(view);
		await screen.findByRole("combobox", { name: "Column" });
		fireEvent.change(screen.getByRole("combobox", { name: "Workspace" }), {
			target: { value: "2" },
		});
		await waitFor(() => expect(mockGetBoard).toHaveBeenCalledWith(2));
		await screen.findByRole("combobox", { name: "Column" });
		await typeTitle("Ship it");
		fireEvent.click(screen.getByRole("button", { name: "Create task" }));
		return screen.findByText("Created in Beta");
	}

	it("confirms the created task with open, another and close actions", async () => {
		await createInBeta();
		expect(screen.getByRole("button", { name: "Open in Board" })).toBeTruthy();
		expect(screen.getByRole("button", { name: "Create another" })).toBeTruthy();
		expect(screen.getByRole("button", { name: "Close" })).toBeTruthy();
		expect(onCreated).toHaveBeenCalledTimes(1);
		expect(onCreated).toHaveBeenCalledWith({
			id: 55,
			key: "B-12",
			source: "board",
			workspaceId: 2,
			title: "Ship it",
			description: null,
			inDoneColumn: false,
		});
		expect(screen.queryByText("Hidden by current filters")).toBeNull();
	});

	it("notes when current filters hide the created task", async () => {
		await createInBeta({ ...DEFAULT_MY_WORK_VIEW_STATE, workspaceId: 1 });
		expect(screen.getByText("Hidden by current filters")).toBeTruthy();
	});

	it("passes the created identity to onOpen", async () => {
		await createInBeta();
		fireEvent.click(screen.getByRole("button", { name: "Open in Board" }));
		expect(onOpen).toHaveBeenCalledWith(
			expect.objectContaining({ id: 55, source: "board", workspaceId: 2 }),
		);
	});

	it("clears the title but keeps the target on Create another", async () => {
		await createInBeta();
		fireEvent.click(screen.getByRole("button", { name: "Create another" }));
		const title = (await screen.findByRole("combobox", {
			name: /task title/i,
		})) as HTMLTextAreaElement;
		expect(title.value).toBe("");
		expect(
			(screen.getByRole("combobox", { name: "Workspace" }) as HTMLSelectElement)
				.value,
		).toBe("2");
	});
});

describe("MyWorkNewTaskDialog catalog composition", () => {
	const bug = vocab(1, "label", "bug");
	const ui = vocab(2, "label", "ui");
	const docs = vocab(3, "label", "docs");

	async function openLabels() {
		fireEvent.click(await screen.findByRole("button", { name: /^Labels/ }));
		return screen.findByRole("listbox", { name: "Labels" });
	}

	function optionNames(list: HTMLElement) {
		return within(list)
			.getAllByRole("option")
			.map((o) => o.textContent?.replace(/\d+$/, "").trim());
	}

	it("discards the old workspace's late labels after a target switch", async () => {
		const alphaLabels = deferred<ReturnType<typeof vocab>[]>();
		mockListVocab.mockImplementation(async (id: number, kind: string) => {
			if (kind !== "label") return [];
			return id === 1 ? alphaLabels.promise : [ui];
		});
		renderDialog();
		await screen.findByRole("combobox", { name: "Column" });
		fireEvent.change(screen.getByRole("combobox", { name: "Workspace" }), {
			target: { value: "3" },
		});
		const list = await openLabels();
		expect(optionNames(list)).toEqual(["ui"]);
		alphaLabels.resolve([bug]);
		await new Promise((r) => setTimeout(r, 20));
		expect(
			optionNames(screen.getByRole("listbox", { name: "Labels" })),
		).toEqual(["ui"]);
		expect(screen.queryByText("bug")).toBeNull();
	});

	it("prunes selections missing from a refreshed catalog and keeps the title", async () => {
		let labelCalls = 0;
		mockListVocab.mockImplementation(async (_id: number, kind: string) => {
			if (kind !== "label") return [];
			labelCalls += 1;
			return labelCalls === 1 ? [bug, ui, docs] : [ui, docs];
		});
		mockCreateCard.mockRejectedValueOnce(
			Object.assign(new Error("Invalid"), {
				status: 400,
				fieldErrors: { labelIds: "Label no longer exists" },
			}),
		);
		renderDialog();
		await screen.findByRole("combobox", { name: "Column" });
		await typeTitle("Keep my title");
		let list = await openLabels();
		fireEvent.click(within(list).getByRole("option", { name: /bug/ }));
		fireEvent.click(within(list).getByRole("option", { name: /ui/ }));
		fireEvent.click(screen.getByRole("button", { name: "Create task" }));
		expect(await screen.findByText("Label no longer exists")).toBeTruthy();
		await waitFor(() => expect(labelCalls).toBe(2));
		list = await screen.findByRole("listbox", { name: "Labels" });
		await waitFor(() => {
			const selected = (n: RegExp) =>
				within(list)
					.getByRole("option", { name: n })
					.getAttribute("aria-selected");
			expect(selected(/ui/)).toBe("true");
			expect(within(list).queryByRole("option", { name: /bug/ })).toBeNull();
		});
		expect(
			(
				screen.getByRole("combobox", {
					name: /task title/i,
				}) as HTMLTextAreaElement
			).value,
		).toBe("Keep my title");
		fireEvent.click(screen.getByRole("button", { name: "Create task" }));
		await waitFor(() => expect(mockCreateCard).toHaveBeenCalledTimes(2));
		expect(mockCreateCard.mock.calls[1][1].labelIds).toEqual([2]);
	});
});

describe("MyWorkNewTaskDialog accessibility", () => {
	it("focuses the title editor when opened", async () => {
		renderDialog();
		const title = await screen.findByRole("combobox", { name: /task title/i });
		await waitFor(() => expect(document.activeElement).toBe(title));
	});

	it("closes on Escape unless a create is pending", async () => {
		const pending = deferred<{ id: number; key: string }>();
		mockCreateCard.mockReturnValue(pending.promise);
		renderDialog();
		await screen.findByRole("combobox", { name: "Column" });
		fireEvent.keyDown(document.activeElement ?? document.body, {
			key: "Escape",
		});
		expect(onClose).toHaveBeenCalledTimes(1);
		await typeTitle("Hold on");
		fireEvent.click(screen.getByRole("button", { name: "Create task" }));
		await waitFor(() =>
			expect(
				(
					screen.getByRole("combobox", {
						name: "Workspace",
					}) as HTMLSelectElement
				).disabled,
			).toBe(true),
		);
		fireEvent.keyDown(document.activeElement ?? document.body, {
			key: "Escape",
		});
		expect(onClose).toHaveBeenCalledTimes(1);
		pending.resolve({ id: 1, key: "A-1" });
	});

	it("wraps Tab from the last focusable element to the first", async () => {
		renderDialog();
		await screen.findByRole("combobox", { name: "Column" });
		const dialog = screen.getByRole("dialog", { name: "New task" });
		const focusable = Array.from(
			dialog.querySelectorAll<HTMLElement>(
				"button:not([disabled]), select:not([disabled]), textarea:not([disabled]), input:not([disabled])",
			),
		);
		const first = focusable[0];
		const last = focusable[focusable.length - 1];
		last.focus();
		fireEvent.keyDown(last, { key: "Tab" });
		expect(document.activeElement).toBe(first);
		fireEvent.keyDown(first, { key: "Tab", shiftKey: true });
		expect(document.activeElement).toBe(last);
	});
});

describe("MyWorkNewTaskDialog pending close guard", () => {
	it("ignores X, Cancel and backdrop while a create is pending", async () => {
		const pending = deferred<{ id: number; key: string }>();
		mockCreateCard.mockReturnValue(pending.promise);
		renderDialog();
		await screen.findByRole("combobox", { name: "Column" });
		await typeTitle("Busy");
		fireEvent.click(screen.getByRole("button", { name: "Create task" }));
		await waitFor(() =>
			expect(
				(
					screen.getByRole("combobox", {
						name: "Workspace",
					}) as HTMLSelectElement
				).disabled,
			).toBe(true),
		);
		fireEvent.click(screen.getByRole("button", { name: "Close dialog" }));
		fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
		fireEvent.mouseDown(screen.getByTestId("my-work-new-task-backdrop"));
		expect(onClose).not.toHaveBeenCalled();
		pending.resolve({ id: 1, key: "A-1" });
	});
});

describe("MyWorkNewTaskDialog escape layering and focus restore", () => {
	it("closes an open picker on Escape without closing the dialog", async () => {
		mockListVocab.mockImplementation(async (_id: number, kind: string) =>
			kind === "label" ? [vocab(1, "label", "bug")] : [],
		);
		renderDialog();
		await screen.findByRole("combobox", { name: "Column" });
		fireEvent.click(await screen.findByRole("button", { name: /^Labels/ }));
		await screen.findByRole("listbox", { name: "Labels" });
		fireEvent.keyDown(document.activeElement ?? document.body, {
			key: "Escape",
		});
		await waitFor(() =>
			expect(screen.queryByRole("listbox", { name: "Labels" })).toBeNull(),
		);
		expect(onClose).not.toHaveBeenCalled();
		fireEvent.keyDown(document.activeElement ?? document.body, {
			key: "Escape",
		});
		expect(onClose).toHaveBeenCalledTimes(1);
	});

	it("deselects a title chip on Escape without closing the dialog", async () => {
		mockListVocab.mockImplementation(async (_id: number, kind: string) =>
			kind === "label" ? [vocab(1, "label", "bug")] : [],
		);
		renderDialog();
		await screen.findByRole("combobox", { name: "Column" });
		fireEvent.click(await screen.findByRole("button", { name: /^Labels/ }));
		fireEvent.click(await screen.findByRole("option", { name: /bug/ }));
		fireEvent.keyDown(document.activeElement ?? document.body, {
			key: "Escape",
		});
		await waitFor(() =>
			expect(screen.queryByRole("listbox", { name: "Labels" })).toBeNull(),
		);
		const title = screen.getByRole("combobox", { name: /task title/i });
		title.focus();
		fireEvent.keyDown(title, { key: "Backspace" });
		const dialog = screen.getByRole("dialog", { name: "New task" });
		await waitFor(() =>
			expect(dialog.querySelector('[data-selected="true"]')).not.toBeNull(),
		);
		fireEvent.keyDown(title, { key: "Escape" });
		await waitFor(() =>
			expect(dialog.querySelector('[data-selected="true"]')).toBeNull(),
		);
		expect(onClose).not.toHaveBeenCalled();
		fireEvent.keyDown(title, { key: "Escape" });
		expect(onClose).toHaveBeenCalledTimes(1);
	});

	it("restores focus to the opener when the dialog closes", async () => {
		const opener = document.createElement("button");
		document.body.appendChild(opener);
		opener.focus();
		const props = {
			onClose,
			onCreated,
			onOpen,
			view: DEFAULT_MY_WORK_VIEW_STATE,
		};
		const { rerender } = render(<MyWorkNewTaskDialog open {...props} />);
		const title = await screen.findByRole("combobox", { name: /task title/i });
		await waitFor(() => expect(document.activeElement).toBe(title));
		rerender(<MyWorkNewTaskDialog open={false} {...props} />);
		expect(document.activeElement).toBe(opener);
		opener.remove();
	});
});
