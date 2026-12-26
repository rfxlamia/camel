import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetCardVersions } from "../../shared/cardVersionRegistry";
import type { ChecklistItem } from "./checklistTypes";

vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => ({ activeWorkspaceId: 7 }),
}));

const listChecklistItems = vi.fn();
const addChecklistItem = vi.fn();
const updateChecklistItem = vi.fn();
const removeChecklistItem = vi.fn();
vi.mock("../../api", () => ({
	api: {
		listChecklistItems: (...a: unknown[]) => listChecklistItems(...a),
		addChecklistItem: (...a: unknown[]) => addChecklistItem(...a),
		updateChecklistItem: (...a: unknown[]) => updateChecklistItem(...a),
		removeChecklistItem: (...a: unknown[]) => removeChecklistItem(...a),
	},
}));

import { ApiError } from "../../shared/apiRequest";
import { ChecklistSection } from "./ChecklistSection";

function item(patch: Partial<ChecklistItem>): ChecklistItem {
	return {
		id: 1,
		cardId: 5,
		title: "Item",
		done: false,
		position: 1000,
		createdAt: "2026-06-11T00:00:00.000Z",
		...patch,
	};
}

const two = () => ({
	items: [
		item({ id: 1, title: "Write tests", done: true }),
		item({ id: 2, title: "Ship it", position: 2000 }),
	],
});

afterEach(cleanup);
beforeEach(() => {
	resetCardVersions();
	for (const fn of [
		listChecklistItems,
		addChecklistItem,
		updateChecklistItem,
		removeChecklistItem,
	])
		fn.mockReset();
});

describe("ChecklistSection", () => {
	it("is read only on a card of an archived project (#564)", async () => {
		listChecklistItems.mockResolvedValue({ ...two(), projectArchived: true });
		render(<ChecklistSection cardId={5} cardVersion={3} refreshTick={0} />);
		const box = await screen.findByRole("checkbox", { name: "Ship it" });
		expect((box as HTMLInputElement).disabled).toBe(true);
		expect(screen.queryByRole("button")).toBeNull();
		expect(screen.queryByRole("textbox")).toBeNull();
	});

	it("says why when the project was archived meanwhile", async () => {
		listChecklistItems.mockResolvedValueOnce(two());
		listChecklistItems.mockResolvedValue({ ...two(), projectArchived: true });
		updateChecklistItem.mockRejectedValue(
			new ApiError("This project is archived.", 409, "project_archived"),
		);
		render(<ChecklistSection cardId={5} cardVersion={3} refreshTick={0} />);
		fireEvent.click(await screen.findByRole("checkbox", { name: "Ship it" }));
		expect((await screen.findByRole("alert")).textContent).toBe(
			"This project is archived.",
		);
		await waitFor(() => expect(screen.queryByRole("textbox")).toBeNull());
	});

	it("lists items with the done/total count", async () => {
		listChecklistItems.mockResolvedValue(two());
		render(<ChecklistSection cardId={5} cardVersion={3} refreshTick={0} />);
		const done = (await screen.findByRole("checkbox", {
			name: "Write tests",
		})) as HTMLInputElement;
		expect(done.checked).toBe(true);
		expect(
			(screen.getByRole("checkbox", { name: "Ship it" }) as HTMLInputElement)
				.checked,
		).toBe(false);
		expect(screen.getByLabelText("1 of 2 done").textContent).toBe("1/2");
		expect(listChecklistItems).toHaveBeenCalledWith(7, 5);
	});

	it("checks an item and updates the count", async () => {
		listChecklistItems.mockResolvedValue(two());
		updateChecklistItem.mockResolvedValue(
			item({ id: 2, title: "Ship it", done: true }),
		);
		render(<ChecklistSection cardId={5} cardVersion={3} refreshTick={0} />);
		fireEvent.click(await screen.findByRole("checkbox", { name: "Ship it" }));
		await waitFor(() =>
			expect(screen.getByLabelText("2 of 2 done").textContent).toBe("2/2"),
		);
		expect(updateChecklistItem).toHaveBeenCalledWith(
			7,
			5,
			2,
			{ done: true },
			3,
		);
	});

	it("adds an item with Enter without refetching", async () => {
		listChecklistItems.mockResolvedValue({ items: [] });
		addChecklistItem.mockResolvedValue({
			...item({ id: 3, title: "New step" }),
			cardVersion: 4,
		});
		render(<ChecklistSection cardId={5} cardVersion={3} refreshTick={0} />);
		await waitFor(() => expect(listChecklistItems).toHaveBeenCalled());
		const input = screen.getByLabelText("Add an item") as HTMLInputElement;
		expect(
			(screen.getByRole("button", { name: "Add" }) as HTMLButtonElement)
				.disabled,
		).toBe(true);
		fireEvent.change(input, { target: { value: "  New step " } });
		fireEvent.keyDown(input, { key: "Enter" });
		expect(
			await screen.findByRole("checkbox", { name: "New step" }),
		).toBeTruthy();
		expect(addChecklistItem).toHaveBeenCalledWith(7, 5, "New step", 3);
		expect(input.value).toBe("");
		expect(listChecklistItems).toHaveBeenCalledTimes(1);
	});

	it("locks the field while an item is being added", async () => {
		listChecklistItems.mockResolvedValue({ items: [] });
		let finish: (i: ChecklistItem) => void = () => {};
		addChecklistItem.mockReturnValue(
			new Promise<ChecklistItem>((resolve) => {
				finish = resolve;
			}),
		);
		render(<ChecklistSection cardId={5} cardVersion={3} refreshTick={0} />);
		await waitFor(() => expect(listChecklistItems).toHaveBeenCalled());
		const input = screen.getByLabelText("Add an item") as HTMLInputElement;
		fireEvent.change(input, { target: { value: "Slow step" } });
		fireEvent.keyDown(input, { key: "Enter" });
		await waitFor(() => expect(input.readOnly).toBe(true));
		finish(item({ id: 4, title: "Slow step" }));
		await screen.findByRole("checkbox", { name: "Slow step" });
		expect(input.readOnly).toBe(false);
		expect(input.value).toBe("");
	});

	it("removes an item", async () => {
		listChecklistItems.mockResolvedValue(two());
		removeChecklistItem.mockResolvedValue({ cardVersion: 4 });
		render(<ChecklistSection cardId={5} cardVersion={3} refreshTick={0} />);
		fireEvent.click(
			await screen.findByRole("button", { name: "Remove Ship it" }),
		);
		await waitFor(() =>
			expect(screen.queryByRole("checkbox", { name: "Ship it" })).toBeNull(),
		);
		expect(removeChecklistItem).toHaveBeenCalledWith(7, 5, 2, 3);
	});

	it("shows an error and keeps the text when adding fails", async () => {
		listChecklistItems.mockResolvedValue({ items: [] });
		addChecklistItem.mockRejectedValue(new Error("boom"));
		render(<ChecklistSection cardId={5} cardVersion={3} refreshTick={0} />);
		await waitFor(() => expect(listChecklistItems).toHaveBeenCalled());
		const input = screen.getByLabelText("Add an item") as HTMLInputElement;
		fireEvent.change(input, { target: { value: "keep" } });
		fireEvent.click(screen.getByRole("button", { name: "Add" }));
		expect(await screen.findByRole("alert")).toBeTruthy();
		expect(input.value).toBe("keep");
	});

	it("shows an error when checking or removing fails", async () => {
		listChecklistItems.mockResolvedValue(two());
		updateChecklistItem.mockRejectedValue(new Error("boom"));
		removeChecklistItem.mockRejectedValue(new Error("boom"));
		render(<ChecklistSection cardId={5} cardVersion={3} refreshTick={0} />);
		fireEvent.click(await screen.findByRole("checkbox", { name: "Ship it" }));
		expect(await screen.findByRole("alert")).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: "Remove Ship it" }));
		await waitFor(() => expect(removeChecklistItem).toHaveBeenCalled());
		expect(screen.getByRole("checkbox", { name: "Ship it" })).toBeTruthy();
		expect(screen.getByRole("alert")).toBeTruthy();
	});

	it("refetches when the board refreshes", async () => {
		listChecklistItems.mockResolvedValue({ items: [] });
		const { rerender } = render(
			<ChecklistSection cardId={5} cardVersion={3} refreshTick={0} />,
		);
		await waitFor(() => expect(listChecklistItems).toHaveBeenCalledTimes(1));
		listChecklistItems.mockResolvedValue({
			items: [item({ id: 9, title: "From a teammate" })],
		});
		rerender(<ChecklistSection cardId={5} cardVersion={3} refreshTick={1} />);
		expect(
			await screen.findByRole("checkbox", { name: "From a teammate" }),
		).toBeTruthy();
	});

	it("explains a version conflict and reloads the list", async () => {
		const { ApiError } = await import("../../shared/apiRequest");
		listChecklistItems.mockResolvedValue(two());
		updateChecklistItem.mockRejectedValue(
			new ApiError(
				"Someone else updated this card first.",
				409,
				"version_conflict",
			),
		);
		render(<ChecklistSection cardId={5} cardVersion={3} refreshTick={0} />);
		fireEvent.click(await screen.findByRole("checkbox", { name: "Ship it" }));
		expect((await screen.findByRole("alert")).textContent).toBe(
			"Someone else changed this card. Showing the latest.",
		);
		await waitFor(() => expect(listChecklistItems).toHaveBeenCalledTimes(2));
	});

	it("uses the newer card version after a refresh", async () => {
		listChecklistItems.mockResolvedValue(two());
		updateChecklistItem.mockResolvedValue({
			...item({ id: 2, title: "Ship it", done: true }),
			cardVersion: 9,
		});
		const { rerender } = render(
			<ChecklistSection cardId={5} cardVersion={3} refreshTick={0} />,
		);
		await screen.findByRole("checkbox", { name: "Ship it" });
		rerender(<ChecklistSection cardId={5} cardVersion={8} refreshTick={1} />);
		fireEvent.click(await screen.findByRole("checkbox", { name: "Ship it" }));
		await waitFor(() =>
			expect(updateChecklistItem).toHaveBeenCalledWith(
				7,
				5,
				2,
				{ done: true },
				8,
			),
		);
	});
});
