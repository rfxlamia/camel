// @vitest-environment node
// #472 (AC8): a guest card dropped on a workspace column.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../api";
import { askWorkItemPrompt } from "../../shared/workItemPrompts";
import type { Card, Column } from "../../types";
import type { GuestColumn } from "./boardTypes";
import { dropGuest } from "./guestDrop";

vi.mock("../../api", async (importOriginal) => ({
	...(await importOriginal<typeof import("../../api")>()),
	api: { moveCard: vi.fn() },
}));
vi.mock("../../shared/workItemPrompts", async (importOriginal) => ({
	...(await importOriginal<typeof import("../../shared/workItemPrompts")>()),
	askWorkItemPrompt: vi.fn(),
}));
vi.mock("../../shared/workItemMutations", () => ({
	followUpWorkItem: vi.fn(),
}));

const own = (id: number, over: Partial<GuestColumn> = {}): GuestColumn => ({
	id,
	title: `Own ${id}`,
	position: id,
	projectId: 9,
	isDone: false,
	statusRole: "in_progress",
	...over,
});
const columns = [
	own(1, { statusRole: "backlog" }),
	own(2),
	own(3, { isDone: true }),
	own(4, { isDone: true }),
	own(5, { projectId: 8, statusRole: "todo" }),
];
const card = { id: 20, columnId: 2, title: "Guest", version: 3 } as Card;
const target = (over: Partial<Column>) =>
	({ id: 90, isDone: false, statusRole: "in_progress", ...over }) as Column;

const showToast = vi.fn();
const refresh = vi.fn(async () => {});
const drop = (to: Partial<Column>, guests = [card]) =>
	dropGuest({
		card,
		target: target(to),
		guests,
		guestColumns: columns,
		workspaceId: 7,
		showToast,
		beforeMove: vi.fn(),
		refresh,
	});

beforeEach(() => {
	vi.clearAllMocks();
	vi.mocked(api.moveCard).mockResolvedValue({ ...card } as never);
});

describe("dropping a guest card", () => {
	it("does nothing inside its category", async () => {
		await drop({ statusRole: "in_progress" });
		expect(api.moveCard).not.toHaveBeenCalled();
		expect(showToast).not.toHaveBeenCalled();
	});

	it("moves to the one column of the category, behind its cards", async () => {
		await drop({ statusRole: "backlog" }, [
			card,
			{ id: 21, columnId: 1 } as Card,
		]);
		expect(api.moveCard).toHaveBeenCalledWith(7, 20, {
			toColumnId: 1,
			index: 1,
			version: 3,
		});
		expect(refresh).toHaveBeenCalled();
	});

	it("names the status its own workflow lacks", async () => {
		await drop({ statusRole: "todo" });
		expect(showToast).toHaveBeenCalledWith(
			'"Guest" stays: its project has no To Do column.',
			"warning",
		);
		expect(api.moveCard).not.toHaveBeenCalled();
	});

	it("asks which column when several fit, and keeps the card on a no", async () => {
		vi.mocked(askWorkItemPrompt).mockResolvedValueOnce(false);
		await drop({ isDone: true });
		expect(askWorkItemPrompt).toHaveBeenCalledWith({
			kind: "column",
			columns: [
				{ id: 3, title: "Own 3" },
				{ id: 4, title: "Own 4" },
			],
		});
		expect(api.moveCard).not.toHaveBeenCalled();

		vi.mocked(askWorkItemPrompt).mockResolvedValueOnce(4);
		await drop({ isDone: true });
		expect(vi.mocked(api.moveCard).mock.calls[0][2].toColumnId).toBe(4);
	});

	it("says why a move failed and reads the Board again", async () => {
		vi.mocked(api.moveCard).mockRejectedValue(new Error("offline"));
		await drop({ isDone: false, statusRole: "backlog" });
		expect(showToast).toHaveBeenCalledWith(
			"Couldn't move the card. Check your connection and try again.",
			"error",
		);
		expect(refresh).toHaveBeenCalled();
	});
});
