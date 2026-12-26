// #472 (AC7): cards of customized projects on the workspace Board.
import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TaskMetadataCatalogProvider } from "../../shared/TaskMetadataCatalogProvider";
import { ToastProvider } from "../../shared/ToastContext";
import type { Card, Column } from "../../types";
import { BoardKanban } from "./BoardKanban";
import type { GuestColumn } from "./boardTypes";
import { placeGuests } from "./guestCards";

afterEach(cleanup);

const column = (
	id: number,
	title: string,
	over: Partial<Column> = {},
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
	statusRole: "in_progress",
	cards: [],
	...over,
});
const own = (
	id: number,
	title: string,
	over: Partial<GuestColumn> = {},
): GuestColumn => ({
	id,
	title,
	position: id,
	projectId: 9,
	isDone: false,
	statusRole: "in_progress",
	...over,
});
const card = (id: number, columnId: number, title = `Card ${id}`) =>
	({
		id,
		columnId,
		title,
		description: "",
		position: id,
		version: 1,
		assignees: [],
		createdAt: "2026-01-01T00:00:00Z",
		updatedAt: "2026-01-01T00:00:00Z",
		startedAt: null,
		doneAt: null,
		dueDate: null,
	}) as Card;

const columns = [
	column(2, "Later doing"),
	column(1, "Doing", { wipLimit: 1, cards: [card(10, 1, "Own card")] }),
];
const guestColumns = [
	own(50, "Working"),
	own(51, "Sorting", { statusRole: "todo" }),
];
const guests = [card(20, 50, "Guest one"), card(21, 51, "Guest two")];

describe("placing guest cards", () => {
	it("takes the first column of the category, else a group for it", () => {
		const { byColumn, groups } = placeGuests(columns, guestColumns, guests);
		expect([...byColumn.keys()]).toEqual([1]);
		expect(byColumn.get(1)).toEqual([
			{ card: guests[0], columnTitle: "Working" },
		]);
		expect(groups).toEqual([
			{
				status: "To Do",
				guests: [{ card: guests[1], columnTitle: "Sorting" }],
			},
		]);
	});
});

const kanban = (props: Partial<Parameters<typeof BoardKanban>[0]> = {}) =>
	render(
		<MemoryRouter>
			<ToastProvider>
				<TaskMetadataCatalogProvider workspaceId={null}>
					<BoardKanban
						columns={columns}
						drag={{ activeCard: null, sensors: [] } as never}
						actions={{ onAddColumn: vi.fn() } as never}
						onOpenCard={vi.fn()}
						onSaveCard={undefined as never}
						onCreateOpened={vi.fn()}
						guests={guests}
						guestColumns={guestColumns}
						{...props}
					/>
				</TaskMetadataCatalogProvider>
			</ToastProvider>
		</MemoryRouter>,
	);

describe("the workspace Board with guest cards", () => {
	it("shows them with their column, outside the counts", () => {
		kanban();
		const doing = within(screen.getByRole("region", { name: "Doing" }));
		expect(doing.getByText("In Working")).toBeTruthy();
		expect(doing.getByText("Guest one")).toBeTruthy();
		// After the column's own cards.
		expect(
			doing
				.getByText("Own card")
				.compareDocumentPosition(doing.getByText("Guest one")) &
				Node.DOCUMENT_POSITION_FOLLOWING,
		).toBeTruthy();
		expect(
			doing.getByText("WIP limit reached:", { exact: false }),
		).toBeTruthy();
		expect(doing.queryByText(/WIP limit exceeded/)).toBeNull();
		const todo = within(screen.getByRole("region", { name: "To Do" }));
		expect(todo.getByText("Guest two")).toBeTruthy();
		expect(todo.getByText("In Sorting")).toBeTruthy();
	});

	it("drops a status group when the filter keeps none of its cards", () => {
		kanban({ cardFilter: (c) => c.id !== 21 });
		expect(screen.queryByRole("region", { name: "To Do" })).toBeNull();
		cleanup();
		kanban({ scope: () => false });
		expect(screen.queryByText("Guest one")).toBeNull();
	});

	it("keeps the column setup beside the groups of a workspace without columns", () => {
		kanban({ columns: [], actions: { pickerState: "idle" } as never });
		expect(screen.getByRole("region", { name: "To Do" })).toBeTruthy();
		expect(screen.getByRole("region", { name: "In Progress" })).toBeTruthy();
		expect(screen.getByText(/blank/i)).toBeTruthy();
	});
});
