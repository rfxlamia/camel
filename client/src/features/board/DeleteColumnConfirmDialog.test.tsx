import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const deleteColumn = vi.fn();
const getColumnDeletion = vi.fn();
const refresh = vi.fn().mockResolvedValue(undefined);
const showToast = vi.fn();
let refreshAttempts = 0;
vi.mock("../../api", async () => ({
	ApiError: (await import("../../shared/apiRequest")).ApiError,
	api: {
		deleteColumn: (...args: unknown[]) => deleteColumn(...args),
		getColumnDeletion: (...args: unknown[]) => getColumnDeletion(...args),
	},
}));
vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => ({ activeWorkspaceId: 7 }),
}));

import { ApiError } from "../../shared/apiRequest";
import type { Column } from "../../types";
import { ColumnDeleteSection } from "./ColumnDeleteSection";
import type { ColumnDeletionPreview } from "./columnDeletion";
import DeleteColumnConfirmDialog from "./DeleteColumnConfirmDialog";
import { useBoardPageActions } from "./useBoardPageActions";

const onClose = vi.fn();

beforeAll(() => {
	HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
		this.open = true;
	};
});

const card = (id: number, over = {}) => ({
	id,
	key: `VAN-${id}`,
	title: `Card ${id}`,
	type: "task" as const,
	canceled: false,
	holdsSubtasks: false,
	...over,
});

const previewOf = (
	cards: ColumnDeletionPreview["cards"],
	token = "first",
): ColumnDeletionPreview => ({
	token,
	column: { id: 12, title: "Review", status: "In Progress" },
	cards,
	destinations: [{ id: 13, title: "Done", status: "Done", isDone: true }],
});

function renderDialog(
	loadPreview: () => Promise<ColumnDeletionPreview>,
	onConfirm = vi.fn().mockResolvedValue(undefined),
) {
	render(
		<DeleteColumnConfirmDialog
			columnTitle="Review"
			loadPreview={loadPreview}
			onConfirm={onConfirm}
			onClose={onClose}
		/>,
	);
	return onConfirm;
}

const button = (name: string) =>
	screen.getByRole<HTMLButtonElement>("button", { name });
const checkbox = (name: RegExp) =>
	screen.getByRole<HTMLInputElement>("checkbox", { name });
const chooseDone = () =>
	fireEvent.change(screen.getByRole("combobox"), { target: { value: "13" } });
const listed = () => screen.findByRole("checkbox", { name: "Choose all" });

/** The dialog with the real `useBoardPageActions.onDeleteColumn`. */
function RealParentHarness({ failure }: { failure?: Error }) {
	const [open, setOpen] = useState(true);
	const { onDeleteColumn } = useBoardPageActions({
		activeWorkspaceId: 7,
		board: {
			cancelScheduledRefresh: () => {},
			refresh: () => {
				refreshAttempts++;
				return refresh();
			},
		} as never,
		showToast,
	});
	deleteColumn.mockImplementation(() =>
		failure ? Promise.reject(failure) : Promise.resolve(undefined),
	);
	if (!open) return null;
	return (
		<DeleteColumnConfirmDialog
			columnTitle="Review"
			loadPreview={() => Promise.resolve(previewOf([]))}
			onConfirm={(confirmation) => onDeleteColumn(12, confirmation)}
			onClose={() => {
				onClose();
				setOpen(false);
			}}
		/>
	);
}

/** The column's delete control with the real hook behind it. */
function RealSectionHarness() {
	const { onDeleteColumn } = useBoardPageActions({
		activeWorkspaceId: 7,
		board: { cancelScheduledRefresh: () => {}, refresh } as never,
		showToast,
	});
	return (
		<ColumnDeleteSection
			column={{ id: 12, title: "Review" } as Column}
			onDeleteColumn={onDeleteColumn}
		/>
	);
}

async function pressDelete() {
	await screen.findByText("This column has no cards. This cannot be undone.");
	fireEvent.click(button("Delete column"));
}

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
	refresh.mockResolvedValue(undefined);
	refreshAttempts = 0;
});

describe("DeleteColumnConfirmDialog", () => {
	it("asks once for an empty column and sends no confirmation", async () => {
		const onConfirm = renderDialog(() => Promise.resolve(previewOf([])));

		await pressDelete();

		await waitFor(() => expect(onClose).toHaveBeenCalled());
		expect(onConfirm).toHaveBeenCalledWith(undefined);
		expect(screen.queryByRole("checkbox")).toBeNull();
	});

	it("moves the checked cards after a last confirmation that states the result", async () => {
		const onConfirm = renderDialog(() =>
			Promise.resolve(previewOf([card(1), card(2, { type: "subtask" })])),
		);
		await listed();
		expect(checkbox(/Card 1/).checked).toBe(false);
		fireEvent.click(checkbox(/Card 1/));
		expect(button("Continue").disabled).toBe(true);
		chooseDone();
		expect(screen.getByRole("dialog").textContent).toContain(
			"1 card changes status from In Progress to Done.",
		);

		fireEvent.click(button("Continue"));

		const text = screen.getByRole("dialog").textContent;
		expect(text).toContain('1 card moves to "Done".');
		expect(text).toContain("1 card is deleted, with its attachments.");
		expect(text).toContain('The column "Review" is deleted.');
		expect(text).toContain("changes status from In Progress to Done.");
		expect(onConfirm).not.toHaveBeenCalled();
		fireEvent.click(button("Delete column"));
		await waitFor(() => expect(onClose).toHaveBeenCalled());
		expect(onConfirm).toHaveBeenCalledWith({
			token: "first",
			moveCardIds: [1],
			toColumnId: 13,
		});
	});

	it("checks everything with Choose all and says why a Task must move", async () => {
		renderDialog(() =>
			Promise.resolve(previewOf([card(1, { holdsSubtasks: true }), card(2)])),
		);
		await listed();
		expect(screen.getByRole("dialog").textContent).toContain(
			"It has Subtasks, so it cannot be deleted here.",
		);
		expect(button("Continue").disabled).toBe(true);

		fireEvent.click(checkbox(/Choose all/));
		chooseDone();

		expect(checkbox(/Card 2/).checked).toBe(true);
		expect(screen.getByRole("dialog").textContent).not.toContain(
			"It has Subtasks",
		);
		expect(button("Continue").disabled).toBe(false);
	});

	it("says why a Task of an archived project must move", async () => {
		renderDialog(() =>
			Promise.resolve(previewOf([card(1, { archived: true })])),
		);
		await listed();
		expect(screen.getByRole("dialog").textContent).toContain(
			"Its project is archived, so it cannot be deleted here.",
		);
		expect(button("Continue").disabled).toBe(true);
		fireEvent.click(checkbox(/Card 1/));
		chooseDone();
		expect(button("Continue").disabled).toBe(false);
	});

	it("shows the new list when the column changed, keeping the choices", async () => {
		const load = vi
			.fn()
			.mockResolvedValueOnce(previewOf([card(1)]))
			.mockResolvedValue(previewOf([card(1), card(5)], "second"));
		const onConfirm = vi
			.fn()
			.mockRejectedValueOnce(
				new ApiError("Check the cards", 409, "column_deletion_preview"),
			)
			.mockResolvedValue(undefined);
		renderDialog(load, onConfirm);
		await listed();
		fireEvent.click(checkbox(/Card 1/));
		chooseDone();
		fireEvent.click(button("Continue"));

		fireEvent.click(button("Delete column"));

		await screen.findByRole("checkbox", { name: /Card 5/ });
		expect(screen.getByRole("alert").textContent).toContain(
			"The column changed in the meantime.",
		);
		expect(checkbox(/Card 1/).checked).toBe(true);
		expect(onClose).not.toHaveBeenCalled();
		fireEvent.click(button("Continue"));
		fireEvent.click(button("Delete column"));
		await waitFor(() => expect(onClose).toHaveBeenCalled());
		expect(onConfirm).toHaveBeenLastCalledWith({
			token: "second",
			moveCardIds: [1],
			toColumnId: 13,
		});
	});

	it("says why the server refused and stays on the confirmation", async () => {
		renderDialog(
			() => Promise.resolve(previewOf([card(1)])),
			vi
				.fn()
				.mockRejectedValue(
					new ApiError("VAN-1 has open Subtasks.", 409, "open_subtasks"),
				),
		);
		await listed();
		fireEvent.click(button("Continue"));

		fireEvent.click(button("Delete column"));

		expect((await screen.findByRole("alert")).textContent).toBe(
			"VAN-1 has open Subtasks.",
		);
		expect(button("Back")).toBeTruthy();
		expect(onClose).not.toHaveBeenCalled();
	});

	it("says that the column could not be read", async () => {
		renderDialog(() => Promise.reject(new Error("offline")));

		expect((await screen.findByRole("alert")).textContent).toContain(
			"Couldn't read the column.",
		);
		expect(button("Delete column").disabled).toBe(true);
	});

	describe("wired to the real useBoardPageActions.onDeleteColumn", () => {
		it("sends the member's choices from the column to the API", async () => {
			getColumnDeletion.mockResolvedValue(previewOf([card(1)]));
			deleteColumn.mockResolvedValue(undefined);
			render(<RealSectionHarness />);

			fireEvent.click(button("Delete column"));
			await listed();
			fireEvent.click(checkbox(/Card 1/));
			chooseDone();
			fireEvent.click(button("Continue"));
			fireEvent.click(
				within(screen.getByRole("dialog")).getByRole("button", {
					name: "Delete column",
				}),
			);

			await waitFor(() =>
				expect(deleteColumn).toHaveBeenCalledWith(7, 12, {
					token: "first",
					moveCardIds: [1],
					toColumnId: 13,
				}),
			);
		});

		it("closes after a successful deletion", async () => {
			render(<RealParentHarness />);

			await pressDelete();

			await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
			expect(deleteColumn).toHaveBeenCalledWith(7, 12, undefined);
			expect(showToast).toHaveBeenCalledWith("Column deleted", "success");
		});

		it("stays open with the reason, without a toast, and refreshes", async () => {
			render(<RealParentHarness failure={new Error("delete failed")} />);

			await pressDelete();

			expect((await screen.findByRole("alert")).textContent).toBe(
				"Couldn't delete the column. Try again.",
			);
			expect(showToast).not.toHaveBeenCalled();
			expect(refreshAttempts).toBe(1);
			expect(onClose).not.toHaveBeenCalled();
		});

		it("closes when the deletion succeeds even though the refresh failed", async () => {
			refresh.mockRejectedValueOnce(new Error("refresh"));
			render(<RealParentHarness />);

			await pressDelete();

			await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
			expect(showToast).toHaveBeenCalledWith(
				"Column deleted, but the board couldn't refresh — retrying in the background.",
				"warning",
			);
		});
	});
});
