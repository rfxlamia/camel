// #472 (AC9): cards of customized projects in the List and the Timeline.
import {
	cleanup,
	fireEvent,
	render,
	renderHook,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, expect, it, vi } from "vitest";
import { api } from "../../api";
import { ToastProvider } from "../../shared/ToastContext";
import type { Card, Column } from "../../types";
import type { WorkItem } from "../tracker";
import type { GuestColumn } from "./boardTypes";
import { realColumns, useViewColumns } from "./guestViews";
import { UnifiedBoardList } from "./UnifiedBoardList";

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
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
const card = (id: number, columnId: number) =>
	({
		id,
		columnId,
		key: `W-${id}`,
		title: `Guest ${id}`,
		position: id,
		version: 3,
		assignees: [],
	}) as unknown as Card;

const guestColumns = [
	own(51, "Sorting", { statusRole: "todo" }),
	own(50, "Working"),
	own(60, "Elsewhere", { projectId: 8 }),
];
const workspace = [
	{ id: 1, title: "Doing", position: 1, cards: [] },
] as unknown as Column[];

it("keeps the real columns in the order of the guests, after the others", () => {
	const columns = realColumns(guestColumns, [card(20, 50), card(21, 51)]);
	expect(columns.map((column) => [column.title, column.cards.length])).toEqual([
		["Working", 1],
		["Sorting", 1],
	]);
	expect(columns[0].position).toBeLessThan(columns[1].position);
	expect(columns[0].position).toBeGreaterThan(1_000_000);
});

it("draws them in the Timeline columns under their real names", () => {
	const guests = [card(20, 50)];
	const { result } = renderHook(() =>
		useViewColumns(workspace, guestColumns, guests, undefined),
	);
	expect(result.current?.map((column) => column.title)).toEqual([
		"Doing",
		"Working",
	]);
});

it("lists a guest under its real column and offers its own columns", async () => {
	const item = {
		id: 20,
		key: "W-20",
		title: "Guest 20",
		source: "board",
		columnId: 50,
		columnName: "Working",
		version: 3,
		labels: [],
		assignees: [],
		priority: null,
		status: null,
	} as unknown as WorkItem;
	vi.spyOn(api, "listWorkItems").mockResolvedValue([item]);
	const move = vi
		.spyOn(api, "moveCard")
		.mockResolvedValue(card(20, 51) as never);
	const workspaceMove = vi.fn();
	const subscribe = () => () => {};
	render(
		<MemoryRouter>
			<ToastProvider>
				<UnifiedBoardList
					workspaceId={7}
					columns={workspace}
					onColumnChange={workspaceMove}
					board={{
						connectionRevision: 0,
						subscribeCardEvents: subscribe,
						subscribeTrackerEvents: subscribe,
						guests: [card(20, 50)],
						guestColumns,
						refresh: vi.fn(async () => {}),
						cancelScheduledRefresh: vi.fn(),
					}}
				/>
			</ToastProvider>
		</MemoryRouter>,
	);
	expect(await screen.findByRole("heading", { name: "Working" })).toBeTruthy();
	fireEvent.click(
		screen.getByRole("button", { name: "More properties for W-20" }),
	);
	fireEvent.click(screen.getByRole("button", { name: /Change column for/ }));
	expect(
		within(screen.getByRole("listbox"))
			.getAllByRole("option")
			.map((option) => option.textContent?.replace(/\d+$/, "")),
	).toEqual(["Working", "Sorting"]);
	fireEvent.click(screen.getByRole("option", { name: /^Sorting/ }));
	await waitFor(() =>
		expect(move).toHaveBeenCalledWith(7, 20, {
			toColumnId: 51,
			index: 0,
			version: 3,
		}),
	);
	expect(workspaceMove).not.toHaveBeenCalled();
});
