import {
	type DndContext,
	type DragOverEvent,
	type DragStartEvent,
	KeyboardSensor,
} from "@dnd-kit/core";
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { type ComponentProps, useState } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, api } from "../../api";
import Toast from "../../shared/Toast";
import { ToastProvider, useToastState } from "../../shared/ToastContext";
import type { Card, Column } from "../../types";
import { BoardPageSurface } from "./BoardPageSurface";

const dragContext = vi.hoisted(() => ({
	current: null as ComponentProps<typeof DndContext> | null,
}));

vi.mock("@dnd-kit/core", async (importOriginal) => {
	const actual = await importOriginal<typeof import("@dnd-kit/core")>();
	return {
		...actual,
		DndContext: (props: ComponentProps<typeof actual.DndContext>) => {
			dragContext.current = props;
			return <actual.DndContext {...props} />;
		},
		DragOverlay: ({ children }: ComponentProps<typeof actual.DragOverlay>) =>
			children ? <section aria-label="Drag preview">{children}</section> : null,
	};
});

vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => ({
		activeWorkspaceId: 7,
		boardViewMode: "board",
		setBoardViewMode: vi.fn(),
	}),
}));

const movingCard: Card = {
	id: 12,
	key: "WEB-12",
	columnId: 1,
	title: "Prepare design review",
	description: "",
	position: 1024,
	version: 3,
	createdAt: "2026-09-01T00:00:00.000Z",
	updatedAt: "2026-09-01T00:00:00.000Z",
	startedAt: null,
	doneAt: null,
	dueDate: "2026-09-05",
	labels: [
		{
			id: 7,
			kind: "label",
			name: "Design",
			position: 1,
			colour: "oklch(68% 0.15 290)",
		},
	],
	assignees: [
		{ id: 1, username: "ada", displayName: "Ada Lovelace" },
		{ id: 2, username: "grace", displayName: "Grace Hopper" },
		{ id: 3, username: "alan", displayName: "Alan Turing" },
		{ id: 4, username: "katherine", displayName: "Katherine Johnson" },
	],
	attachments: [
		{
			id: 2,
			thumbnailUrl: "/api/workspaces/7/cards/12/attachments/2/thumbnail",
			originalUrl: "/api/workspaces/7/cards/12/attachments/2/original",
			downloadUrl: "/api/workspaces/7/cards/12/attachments/2/download",
			mimeType: "image/png",
			createdAt: "2026-09-03T00:00:00.000Z",
		},
		{
			id: 1,
			thumbnailUrl: "/api/workspaces/7/cards/12/attachments/1/thumbnail",
			originalUrl: "/api/workspaces/7/cards/12/attachments/1/original",
			downloadUrl: "/api/workspaces/7/cards/12/attachments/1/download",
			mimeType: "image/png",
			createdAt: "2026-09-02T00:00:00.000Z",
		},
	],
};

function makeColumn(
	id: number,
	title: string,
	cards: Card[],
	wipLimit: number | null = null,
): Column {
	return {
		id,
		title,
		position: id * 1024,
		wipLimit,
		policy: "",
		isDone: false,
		statusRole: "backlog" as const,
		isSignable: false,
		signableAssigneeId: null,
		color: null,
		cards,
	};
}

function BoardFixture({ initialColumns }: { initialColumns: Column[] }) {
	const [columns, setColumns] = useState<Column[] | null>(initialColumns);
	return (
		<BoardPageSurface
			board={{
				columns,
				setColumns,
				showSubtasks: false,
				setShowSubtasks: vi.fn(),
				metrics: null,
				activity: [],
				loadError: false,
				refreshTick: 0,
				refresh: async () => {},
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
	);
}

function ToastHost() {
	const toast = useToastState();
	return toast ? <Toast {...toast} /> : null;
}

async function renderBoard(initialColumns: Column[]) {
	await act(async () => {
		render(
			<MemoryRouter>
				<ToastProvider>
					<BoardFixture initialColumns={initialColumns} />
					<ToastHost />
				</ToastProvider>
			</MemoryRouter>,
		);
	});
}

const dragStart: DragStartEvent = {
	active: {
		id: "card-12",
		data: { current: { type: "card", card: movingCard } },
		rect: { current: { initial: null, translated: null } },
	},
	activatorEvent: new Event("pointerdown"),
};

const dragOver: DragOverEvent = {
	...dragStart,
	collisions: null,
	delta: { x: 100, y: 0 },
	over: {
		id: "col-2",
		disabled: false,
		data: { current: { type: "column", columnId: 2 } },
		rect: {
			top: 0,
			right: 200,
			bottom: 150,
			left: 100,
			width: 100,
			height: 150,
		},
	},
};

describe("BoardPageSurface drag", () => {
	it("registers a keyboard drag sensor", async () => {
		await renderBoard([makeColumn(1, "Ready", [movingCard])]);
		expect(
			dragContext.current?.sensors?.some(
				({ sensor }) => sensor === KeyboardSensor,
			),
		).toBe(true);
	});

	it("moves the focused card into an empty column with the keyboard", async () => {
		const move = vi
			.spyOn(api, "moveCard")
			.mockResolvedValue({ ...movingCard, columnId: 2 });
		await renderBoard([
			makeColumn(1, "Ready", [movingCard]),
			makeColumn(2, "Review", []),
		]);
		const card = screen
			.getByText(movingCard.title)
			.closest<HTMLElement>('[role="button"]')!;
		const source = card.parentElement;
		const target = screen.getByText("Nothing here yet.").parentElement;
		vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
			function (this: HTMLElement) {
				if (this === card) return new DOMRect(10, 30, 120, 70);
				if (this === source) return new DOMRect(0, 20, 140, 100);
				if (this === target) return new DOMRect(150, 20, 140, 100);
				return new DOMRect();
			},
		);
		card.focus();
		fireEvent.keyDown(card, { code: "Space", key: " " });
		await act(async () => {
			await new Promise((resolve) => setTimeout(resolve, 0));
		});
		fireEvent.keyDown(card, { code: "ArrowRight", key: "ArrowRight" });
		fireEvent.keyDown(document, { code: "Space", key: " " });
		await waitFor(() =>
			expect(move).toHaveBeenCalledWith(7, movingCard.id, {
				toColumnId: 2,
				index: 0,
				version: movingCard.version,
			}),
		);
	});

	beforeEach(() => {
		vi.spyOn(api, "listWorkItems").mockResolvedValue([]);
		vi.spyOn(api, "getWorkspaceMembers").mockResolvedValue({ members: [] });
		vi.spyOn(api, "listTrackerVocabularies").mockResolvedValue([]);
		vi.spyOn(api, "listTrackerProjects").mockResolvedValue([]);
		vi.spyOn(api, "listWorkspaceSprints").mockResolvedValue({ sprints: [] });
	});

	afterEach(() => {
		cleanup();
		dragContext.current = null;
		vi.restoreAllMocks();
		vi.useRealTimers();
	});

	it("Scan task metadata in the live drag preview", async () => {
		vi.setSystemTime(new Date(2026, 8, 6, 12));
		await renderBoard([makeColumn(1, "Ready", [movingCard])]);

		act(() => dragContext.current?.onDragStart?.(dragStart));

		const preview = screen.getByRole("region", { name: "Drag preview" });
		const content = within(preview);
		expect(content.getByText("Design")).toBeTruthy();
		expect(content.getByText("WEB-12")).toBeTruthy();
		expect(content.getByText("Prepare design review")).toBeTruthy();
		expect(content.getByTitle("Overdue").textContent).toBe("Sep 5");
		expect(
			content
				.getAllByLabelText(/^Assigned to /)
				.map((avatar) => avatar.textContent),
		).toEqual(["AL", "GH", "AT"]);
		expect(content.getByTitle("Katherine Johnson").textContent).toBe("+1");
		expect(content.getByLabelText("1 more attachments").textContent).toBe("+1");
		expect(
			content
				.getByRole("img", {
					name: "Attachment preview for Prepare design review",
				})
				.getAttribute("src"),
		).toBe("/api/workspaces/7/cards/12/attachments/1/thumbnail");
		expect(Array.from(preview.firstElementChild?.classList ?? [])).toEqual(
			expect.arrayContaining(["rounded-lg", "bg-white", "shadow-md"]),
		);
	});

	it("Cancel a move", async () => {
		const moveCard = vi.spyOn(api, "moveCard").mockResolvedValue(movingCard);
		await renderBoard([
			makeColumn(1, "Ready", [movingCard]),
			makeColumn(2, "Review", []),
		]);
		const ready = within(screen.getByRole("region", { name: "Ready" }));
		const review = within(screen.getByRole("region", { name: "Review" }));

		act(() => dragContext.current?.onDragStart?.(dragStart));
		act(() => dragContext.current?.onDragOver?.(dragOver));
		expect(ready.getByText("0")).toBeTruthy();
		expect(review.getByText("1")).toBeTruthy();
		expect(review.getByText("Prepare design review")).toBeTruthy();

		act(() => dragContext.current?.onDragCancel?.(dragOver));

		expect(ready.getByText("1")).toBeTruthy();
		expect(review.getByText("0")).toBeTruthy();
		expect(ready.getByText("Prepare design review")).toBeTruthy();
		expect(review.queryByText("Prepare design review")).toBeNull();
		expect(screen.queryByRole("region", { name: "Drag preview" })).toBeNull();
		expect(moveCard).not.toHaveBeenCalled();
	});

	it("Recover from a rejected move", async () => {
		let rejectMove!: (error: Error) => void;
		const response = new Promise<Card>((_, reject) => {
			rejectMove = reject;
		});
		const moveCard = vi.spyOn(api, "moveCard").mockReturnValue(response);
		const existingCard = {
			...movingCard,
			id: 13,
			key: "WEB-13",
			columnId: 2,
			title: "Existing review",
			labels: [],
			assignees: [],
			attachments: [],
		};
		await renderBoard([
			makeColumn(1, "Ready", [movingCard]),
			makeColumn(2, "Review", [existingCard], 1),
		]);
		const ready = within(screen.getByRole("region", { name: "Ready" }));
		const review = within(screen.getByRole("region", { name: "Review" }));
		expect(ready.getByText("1")).toBeTruthy();
		expect(review.getByText("1 / 1")).toBeTruthy();

		act(() => dragContext.current?.onDragStart?.(dragStart));
		act(() => dragContext.current?.onDragOver?.(dragOver));
		expect(ready.getByText("0")).toBeTruthy();
		expect(review.getByText("2 / 1")).toBeTruthy();
		expect(review.getByText("Prepare design review")).toBeTruthy();

		act(() => {
			void dragContext.current?.onDragEnd?.(dragOver);
		});
		expect(moveCard).toHaveBeenCalledExactlyOnceWith(7, 12, {
			toColumnId: 2,
			index: 1,
			version: 3,
		});
		expect(review.getByText("Prepare design review")).toBeTruthy();
		expect(screen.queryByText(/finish something first/i)).toBeNull();

		await act(async () => {
			rejectMove(new ApiError("WIP limit reached for this column", 409));
		});

		expect(
			screen.getByText(/finish something first/i).getAttribute("role"),
		).toBe("status");
		expect(ready.getByText("1")).toBeTruthy();
		expect(review.getByText("1 / 1")).toBeTruthy();
		expect(ready.getByText("Prepare design review")).toBeTruthy();
		expect(review.queryByText("Prepare design review")).toBeNull();
		expect(review.getByText("Existing review")).toBeTruthy();
		expect(moveCard).toHaveBeenCalledTimes(1);
	});

	it("says that the Epic is Done, not that the column is full (#475)", async () => {
		const reason = "This task's Epic is Done. Reopen the Epic first.";
		vi.spyOn(api, "moveCard").mockRejectedValue(
			new ApiError(reason, 409, "epic_done"),
		);
		await renderBoard([
			makeColumn(1, "Ready", [movingCard]),
			makeColumn(2, "Review", []),
		]);
		act(() => dragContext.current?.onDragStart?.(dragStart));
		act(() => dragContext.current?.onDragOver?.(dragOver));
		await act(async () => {
			await dragContext.current?.onDragEnd?.(dragOver);
		});
		expect(screen.getByText(reason).getAttribute("role")).toBe("status");
		expect(screen.queryByText(/finish something first/i)).toBeNull();
		const ready = within(screen.getByRole("region", { name: "Ready" }));
		expect(ready.getByText("Prepare design review")).toBeTruthy();
	});
});
