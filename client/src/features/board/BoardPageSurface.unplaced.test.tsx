import type { DndContextProps } from "@dnd-kit/core";
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	within,
} from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../api";
import Toast from "../../shared/Toast";
import { ToastProvider, useToastState } from "../../shared/ToastContext";
import type { Card, Column, WorkItem } from "../../types";
import { BoardPageSurface } from "./BoardPageSurface";

const workspace = vi.hoisted(() => ({
	id: 7,
	viewMode: "board" as "board" | "list" | "timeline",
}));

const dragContext = vi.hoisted(() => ({
	current: null as DndContextProps | null,
}));

vi.mock("@dnd-kit/core", async (importOriginal) => {
	const actual = await importOriginal<typeof import("@dnd-kit/core")>();
	return {
		...actual,
		DndContext: (props: DndContextProps & { children?: ReactNode }) => {
			dragContext.current = props;
			return <actual.DndContext {...props} />;
		},
	};
});

/** The board's live stream, which a test drives with `send`. */
const live = vi.hoisted(() => {
	type Event = {
		type: string;
		payload?: { key: string };
		trackerItemId?: number;
	};
	const registry = () => {
		const handlers = new Set<(event: never) => void>();
		const subscribe = (handler: (event: never) => void) => {
			handlers.add(handler);
			return () => void handlers.delete(handler);
		};
		return { handlers, subscribe };
	};
	const card = registry();
	const tracker = registry();
	return {
		card,
		tracker,
		dispatch: (event: Event) => {
			const { handlers } = event.type.startsWith("card.") ? card : tracker;
			for (const handler of [...handlers]) handler(event as never);
		},
	};
});

vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => ({
		activeWorkspaceId: workspace.id,
		activeWorkspace: { id: workspace.id, timezone: "UTC" },
		boardViewMode: workspace.viewMode,
		setBoardViewMode: vi.fn(),
	}),
}));

const BACKLOG = {
	id: 1,
	kind: "status" as const,
	name: "Backlog",
	position: 1,
	colour: "",
	category: "backlog" as const,
};

function card(id: number, title: string, overrides: Partial<Card> = {}): Card {
	return {
		id,
		key: `CAM-${id}`,
		columnId: 1,
		title,
		description: "",
		position: id,
		version: 1,
		createdAt: "2026-12-01T00:00:00Z",
		updatedAt: "2026-12-01T00:00:00Z",
		startedAt: null,
		doneAt: null,
		dueDate: null,
		assignees: [],
		...overrides,
	};
}

function column(id: number, title: string, cards: Card[]): Column {
	return {
		id,
		title,
		position: id,
		wipLimit: null,
		policy: "",
		isDone: false,
		statusRole: "backlog",
		isSignable: false,
		signableAssigneeId: null,
		color: null,
		cards,
	};
}

/** A task without a column, as `GET /work-items` returns it. */
function loose(
	id: number,
	title: string,
	overrides: Partial<WorkItem> = {},
): WorkItem {
	return {
		id,
		key: `CAM-${id}`,
		source: "tracker",
		title,
		description: "",
		projectId: null,
		status: BACKLOG,
		priority: null,
		labels: [],
		assignees: [],
		version: 1,
		createdAt: "2026-12-01T00:00:00Z",
		updatedAt: "2026-12-01T00:00:00Z",
		...overrides,
	};
}

const board = [
	column(1, "Ready", [card(1, "Fix login")]),
	column(2, "Doing", [card(2, "Polish header")]),
];
/** The same cards as List rows. */
const placed = board.flatMap(({ id, cards }) =>
	cards.map(
		(row) =>
			({ ...row, source: "board", columnId: id, status: BACKLOG }) as WorkItem,
	),
);

function Page({
	columns,
	connection = 1,
	loaded = 1,
	project,
}: {
	columns: Column[] | null;
	/** Goes up when the live stream connects again. */
	connection?: number;
	/** Goes up with every loaded board. */
	loaded?: number;
	project?: Parameters<typeof BoardPageSurface>[0]["project"];
}) {
	const toast = useToastState();
	return (
		<>
			<BoardPageSurface
				project={project}
				board={{
					columns,
					setColumns: vi.fn(),
					showSubtasks: false,
					setShowSubtasks: vi.fn(),
					metrics: null,
					activity: [],
					loadError: false,
					refreshTick: loaded,
					refresh: async () => {},
					cancelScheduledRefresh: () => {},
					saveCard: async () => "saved",
					deleteCard: async () => {},
					agentEvents: [],
					connectionRevision: connection,
					clearAgentEvents: () => {},
					clearFollowUpAgentEvents: () => {},
					ticketIntakeEvents: [],
					subscribeTrackerEvents: live.tracker.subscribe,
					subscribeFocusEvents: () => () => {},
					subscribeCardEvents: live.card.subscribe,
					subscribeMembershipEvents: () => () => {},
					refreshTrackerList: () => {},
					registerRefreshTrackerList: () => {},
				}}
			/>
			<output data-testid="location">
				{useLocation().pathname + useLocation().search}
			</output>
			{toast && <Toast {...toast} />}
		</>
	);
}

type PageProps = Parameters<typeof Page>[0];

async function open(props: PageProps = { columns: board }) {
	const view = (next: PageProps) => (
		<MemoryRouter>
			<ToastProvider>
				<Page {...next} />
			</ToastProvider>
		</MemoryRouter>
	);
	let result: ReturnType<typeof render> | undefined;
	await act(async () => {
		result = render(view(props));
	});
	return (next: PageProps) => act(async () => result?.rerender(view(next)));
}

const send = (event: Parameters<typeof live.dispatch>[0]) =>
	act(async () => live.dispatch(event));
const list = () => vi.mocked(api.listWorkItems);
const group = () => screen.queryByRole("region", { name: "Unplaced" });
const tasks = () =>
	within(group()!)
		.getAllByRole("link")
		.map((link) => link.getAttribute("href"));

beforeEach(() => {
	workspace.id = 7;
	workspace.viewMode = "board";
	vi.spyOn(api, "listWorkItems").mockResolvedValue([
		...placed,
		loose(31, "Old idea"),
		loose(32, "Older idea"),
	]);
	vi.spyOn(api, "getWorkItem");
	vi.spyOn(api, "getWorkspaceMembers").mockResolvedValue({ members: [] });
	vi.spyOn(api, "listTrackerVocabularies").mockResolvedValue([]);
	vi.spyOn(api, "listTrackerProjects").mockResolvedValue([]);
	vi.spyOn(api, "listWorkspaceSprints").mockResolvedValue({ sprints: [] });
});

afterEach(() => {
	cleanup();
	vi.useRealTimers();
	vi.restoreAllMocks();
});

describe("Unplaced on the workspace Board (#490)", () => {
	it("comes first and holds only the tasks without a column", async () => {
		await open();
		expect(
			screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent),
		).toEqual(["Unplaced", "Ready", "Doing"]);
		expect(tasks()).toEqual(["/?task=CAM-31", "/?task=CAM-32"]);
		expect(screen.getAllByText("Fix login")).toHaveLength(1);
	});

	it("is absent when every task has a column", async () => {
		list().mockResolvedValue(placed);
		await open();
		expect(list()).toHaveBeenCalled();
		expect(group()).toBeNull();
	});

	it("opens a task by its key and offers no way to drag it", async () => {
		await open();
		const link = within(group()!).getByRole("link", { name: /Old idea/ });
		expect(link.getAttribute("draggable")).toBe("false");
		expect(link.closest('[aria-roledescription="sortable"]')).toBeNull();
		fireEvent.click(link);
		expect(screen.getByTestId("location").textContent).toBe("/?task=CAM-31");
	});

	it("shows beside the templates when the workspace has no columns", async () => {
		list().mockResolvedValue([loose(31, "Old idea")]);
		await open({ columns: [] });
		expect(tasks()).toEqual(["/?task=CAM-31"]);
		expect(screen.getByText("Start blank instead")).toBeTruthy();
		expect(screen.getByRole("button", { name: /^Filters/ })).toBeTruthy();
	});

	it("follows one task by its events, without loading the list again", async () => {
		const update = await open();
		vi.mocked(api.getWorkItem).mockResolvedValueOnce(
			loose(32, "Older idea, renamed", { version: 2 }),
		);
		await send({ type: "tracker.updated", trackerItemId: 32 });
		expect(within(group()!).getByText("Older idea, renamed")).toBeTruthy();

		// It gets a column elsewhere. The board shows it first, and only once.
		await update({
			columns: [
				column(1, "Ready", [...board[0].cards, card(31, "Old idea")]),
				board[1],
			],
		});
		expect(tasks()).toEqual(["/?task=CAM-32"]);
		vi.mocked(api.getWorkItem).mockResolvedValueOnce({
			...loose(31, "Old idea", { version: 2 }),
			source: "board",
			columnId: 1,
		});
		await send({ type: "card.moved", payload: { key: "CAM-31" } });
		await update({ columns: board });
		expect(tasks()).toEqual(["/?task=CAM-32"]);

		await send({ type: "tracker.deleted", trackerItemId: 32 });
		expect(group()).toBeNull();
		expect(list()).toHaveBeenCalledOnce();
	});

	it("does not load the list again when a card moves", async () => {
		const update = await open();
		vi.mocked(api.getWorkItem).mockResolvedValueOnce({
			...placed[0],
			version: 2,
		});
		await send({ type: "card.moved", payload: { key: "CAM-1" } });
		await update({ columns: [...board], loaded: 2 });
		expect(list()).toHaveBeenCalledOnce();
	});

	it("loads again after a reconnect, and ignores an older answer", async () => {
		const replies: ((rows: WorkItem[]) => void)[] = [];
		list().mockImplementation(
			() => new Promise((resolve) => void replies.push(resolve)),
		);
		const update = await open();
		await update({ columns: board, connection: 2 });
		await act(async () => replies[1]([loose(32, "Newer")]));
		await act(async () => replies[0]([loose(31, "Older")]));
		expect(tasks()).toEqual(["/?task=CAM-32"]);
	});

	it("does not bring back a task deleted while the list loads", async () => {
		const update = await open();
		let reply: (rows: WorkItem[]) => void = () => {};
		list().mockReturnValue(
			new Promise((resolve) => {
				reply = resolve;
			}),
		);
		await update({ columns: board, connection: 2 });
		await send({ type: "tracker.deleted", trackerItemId: 31 });
		await act(async () => reply([loose(31, "Old idea"), loose(32, "Older")]));
		expect(tasks()).toEqual(["/?task=CAM-32"]);
	});

	it("never shows another workspace's tasks, not even under the same key", async () => {
		list().mockResolvedValue([loose(31, "Ours", { version: 9 })]);
		const update = await open();
		let reply: (rows: WorkItem[]) => void = () => {};
		list().mockReturnValue(
			new Promise((resolve) => {
				reply = resolve;
			}),
		);
		workspace.id = 8;
		await update({ columns: null });
		await update({ columns: [column(9, "Other", [])] });
		expect(group()).toBeNull();
		await act(async () => reply([loose(81, "Theirs", { key: "CAM-31" })]));
		expect(within(group()!).getByText("Theirs")).toBeTruthy();
		expect(screen.queryByText("Ours")).toBeNull();
	});

	it("says once that they could not load, then shows them when they do", async () => {
		vi.useFakeTimers();
		list().mockRejectedValue(new Error("Offline"));
		const update = await open();
		const message = "Couldn't load tasks without a column.";
		expect(screen.getByText(message)).toBeTruthy();
		await act(async () => vi.advanceTimersByTime(60_000));
		await update({ columns: board, connection: 2 });
		expect(screen.queryByText(message)).toBeNull();

		list().mockResolvedValue([loose(31, "Old idea")]);
		await update({ columns: board, connection: 3 });
		expect(tasks()).toEqual(["/?task=CAM-31"]);

		list().mockRejectedValue(new Error("Offline"));
		await update({ columns: board, connection: 4 });
		expect(tasks()).toEqual(["/?task=CAM-31"]);
		expect(screen.queryByText(message)).toBeNull();
	});

	it("asks for nothing on a project Board or before the columns are there", async () => {
		const update = await open({ columns: null });
		await update({
			columns: board,
			project: { id: 5, unplaced: [loose(33, "Mine")] },
		});
		expect(tasks()).toEqual(["/?task=CAM-33"]);
		expect(list()).not.toHaveBeenCalled();
	});
});

describe("Unplaced while a card is dragged (#490)", () => {
	const drag = {
		active: {
			id: "card-1",
			data: { current: { type: "card", card: board[0].cards[0] } },
			rect: { current: { initial: null, translated: null } },
		},
		activatorEvent: new Event("pointerdown"),
	};
	const over = { collisions: null, delta: { x: 0, y: 0 }, over: null };
	const start = () => act(async () => dragContext.current?.onDragStart?.(drag));

	// The columns would shift under the card, which then lands in the wrong one.
	it("comes only after the drop", async () => {
		list().mockResolvedValue(placed);
		const update = await open();
		await start();
		list().mockResolvedValue([...placed, loose(31, "Old idea")]);
		await update({ columns: board, connection: 2 });
		expect(group()).toBeNull();
		await act(async () =>
			dragContext.current?.onDragEnd?.({ ...drag, ...over }),
		);
		expect(tasks()).toEqual(["/?task=CAM-31"]);
	});

	it("goes only after a cancel", async () => {
		const update = await open();
		await start();
		list().mockResolvedValue(placed);
		await update({ columns: board, connection: 2 });
		expect(group()).toBeTruthy();
		await act(async () =>
			dragContext.current?.onDragCancel?.({ ...drag, ...over }),
		);
		expect(group()).toBeNull();
	});
});

describe("Tasks without a column on the workspace Timeline (#490)", () => {
	// The first day of the Timeline's week. In Jakarta, UTC is still on Sunday (#639).
	const monday = "2026-12-28";
	const group = () => screen.queryAllByRole("group", { name: "Unplaced" });
	const path = () => screen.getByTestId("location").textContent;

	beforeEach(() => {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(new Date(2026, 11, 28, 2, 53));
		workspace.viewMode = "timeline";
		list().mockResolvedValue([
			...placed,
			loose(31, "Old idea", { endDate: monday }),
			loose(32, "Older idea"),
		]);
	});

	it("draws the dated one on the timeline and opens it by its key", async () => {
		await open();
		const [sidebar, timeline] = group();
		expect(within(sidebar).getByText("Old idea")).toBeTruthy();
		expect(within(sidebar).queryByText("Older idea")).toBeNull();
		fireEvent.click(
			within(timeline).getByRole("button", { name: /^Old idea/ }),
		);
		expect(path()).toBe("/?task=CAM-31");
	});

	it("lists the undated one under Unscheduled and opens it by its key", async () => {
		await open();
		const names = within(screen.getByRole("region", { name: "Unscheduled" }))
			.getAllByRole("button")
			.map((button) => button.textContent);
		expect(names).toEqual(["Older idea", "Fix login", "Polish header"]);
		fireEvent.click(screen.getByRole("button", { name: "Older idea" }));
		expect(path()).toBe("/?task=CAM-32");
	});

	it("still opens a card on the Board's own page", async () => {
		await open();
		fireEvent.click(screen.getByRole("button", { name: "Fix login" }));
		expect(path()).toBe("/board/card/1");
	});

	it("has no Unplaced group when every task has a column", async () => {
		list().mockResolvedValue(placed);
		await open();
		expect(group()).toEqual([]);
	});
});

describe("Filters on tasks without a column (#490)", () => {
	const BUG = { ...BACKLOG, id: 20, kind: "label" as const, name: "Bug" };
	const ANA = { id: 4, username: "ana", displayName: "Ana" };
	const today = new Date().toISOString().slice(0, 10);

	beforeEach(() => {
		vi.mocked(api.listTrackerVocabularies).mockImplementation(
			async (_workspaceId, kind) => (kind === "label" ? [BUG] : []),
		);
		vi.mocked(api.getWorkspaceMembers).mockResolvedValue({
			members: [{ userId: ANA.id, ...ANA, role: "member" }],
		} as unknown as Awaited<ReturnType<typeof api.getWorkspaceMembers>>);
		vi.mocked(api.listTrackerProjects).mockResolvedValue([
			{ id: 5, name: "Launch", phases: [], managers: [] },
		] as unknown as Awaited<ReturnType<typeof api.listTrackerProjects>>);
		list().mockResolvedValue([
			...placed,
			loose(31, "Old idea", {
				labels: [BUG],
				assignees: [ANA],
				projectId: 5,
				endDate: today,
			}),
			loose(32, "Older idea", { endDate: "2020-01-01" }),
		]);
	});

	describe.each(["board", "list", "timeline"] as const)("in %s", (view) => {
		it.each([
			"Bug",
			"Ana",
			"Launch",
			"Due this week",
		])("%s keeps the matching one and hides the other", async (filter) => {
			workspace.viewMode = view;
			await open();
			expect(screen.queryAllByText("Older idea")).not.toHaveLength(0);
			fireEvent.click(screen.getByRole("button", { name: /^Filters/ }));
			fireEvent.click(
				within(screen.getByRole("group", { name: "Filter cards" })).getByRole(
					"button",
					{ name: filter },
				),
			);
			expect(screen.queryAllByText("Old idea")).not.toHaveLength(0);
			expect(screen.queryAllByText("Older idea")).toHaveLength(0);
			expect(screen.queryByText("No cards match these filters.")).toBeNull();
		});
	});
});
