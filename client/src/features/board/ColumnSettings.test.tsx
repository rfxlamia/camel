import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Column } from "../../types";

vi.mock("../../api", () => ({
	api: {
		getWorkspaceMembers: vi.fn().mockResolvedValue({ members: [] }),
		getColumnDeletion: vi.fn().mockResolvedValue({
			token: "t",
			column: { id: 12, title: "In progress", status: "Todo" },
			cards: [],
			destinations: [],
		}),
	},
	ApiError: class ApiError extends Error {
		status: number;
		constructor(message: string, status: number) {
			super(message);
			this.status = status;
		}
	},
}));

vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => ({ activeWorkspaceId: 7 }),
}));

import ColumnSettings from "./ColumnSettings";

const column: Column = {
	id: 12,
	title: "In progress",
	policy: "",
	isDone: false,
	statusRole: "todo",
	isSignable: false,
	signableAssigneeId: null,
	wipLimit: null,
	color: null,
	cards: [],
} as unknown as Column;

const onUpdateColumn = vi.fn().mockResolvedValue(undefined);
const onDeleteColumn = vi.fn().mockResolvedValue(undefined);
const onClose = vi.fn().mockResolvedValue(undefined);

HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
	this.open = true;
};

function renderSettings(overrides: Partial<Column> = {}) {
	render(
		<ColumnSettings
			column={{ ...column, ...overrides }}
			onUpdateColumn={onUpdateColumn}
			onDeleteColumn={onDeleteColumn}
			onClose={onClose}
		/>,
	);
}

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});

describe("ColumnSettings delete flow", () => {
	it("deletes the column after confirmation", async () => {
		renderSettings();

		fireEvent.click(screen.getByRole("button", { name: "Delete column" }));
		const dialog = await screen.findByRole("dialog");
		await within(dialog).findByText(/This column has no cards/);
		fireEvent.click(
			within(dialog).getByRole("button", { name: "Delete column" }),
		);

		await waitFor(() => {
			expect(onDeleteColumn).toHaveBeenCalledWith(12, undefined);
		});
	});

	it("keeps the column when cancel is chosen", async () => {
		renderSettings();

		fireEvent.click(screen.getByRole("button", { name: "Delete column" }));
		const dialog = await screen.findByRole("dialog");
		fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));

		expect(onDeleteColumn).not.toHaveBeenCalled();
		await waitFor(() => {
			expect(screen.queryByRole("dialog")).toBeNull();
		});
	});

	it("still saves other settings without touching delete", async () => {
		renderSettings();

		fireEvent.click(screen.getByRole("button", { name: "Save" }));

		await waitFor(() => {
			expect(onUpdateColumn).toHaveBeenCalled();
		});
		expect(onDeleteColumn).not.toHaveBeenCalled();
	});
});

describe("ColumnSettings status role (#284)", () => {
	const statusSelect = () =>
		screen.getByRole("combobox", { name: "Status" }) as HTMLSelectElement;
	const save = () =>
		fireEvent.click(screen.getByRole("button", { name: "Save" }));

	it("shows the column's role, or Done for the Done column", () => {
		renderSettings();
		expect(statusSelect().value).toBe("todo");
		expect(
			screen.getByText(
				"Cards here show as Todo in Tracker and count as Not started in My Work.",
			),
		).toBeTruthy();
		cleanup();

		renderSettings({ isDone: true, statusRole: "in_progress" });
		expect(statusSelect().value).toBe("done");
		expect(
			screen.getByText("Cards moved here will be marked as completed"),
		).toBeTruthy();
	});

	it("saves a new role with isDone false", async () => {
		renderSettings();
		fireEvent.change(statusSelect(), { target: { value: "in_progress" } });
		expect(
			screen.getByText(
				"Cards here show as In Progress in Tracker and My Work.",
			),
		).toBeTruthy();
		save();

		await waitFor(() => {
			expect(onUpdateColumn).toHaveBeenCalledWith(
				12,
				expect.objectContaining({ isDone: false, statusRole: "in_progress" }),
			);
		});
	});

	it("saves Done without sending a role", async () => {
		renderSettings();
		fireEvent.change(statusSelect(), { target: { value: "done" } });
		save();

		await waitFor(() => expect(onUpdateColumn).toHaveBeenCalled());
		const patch = onUpdateColumn.mock.calls[0][1];
		expect(patch.isDone).toBe(true);
		expect(patch).not.toHaveProperty("statusRole");
	});

	it("moves a Done column back to Backlog", async () => {
		renderSettings({ isDone: true, statusRole: "in_progress" });
		fireEvent.change(statusSelect(), { target: { value: "backlog" } });
		save();

		await waitFor(() => {
			expect(onUpdateColumn).toHaveBeenCalledWith(
				12,
				expect.objectContaining({ isDone: false, statusRole: "backlog" }),
			);
		});
	});
});

describe("ColumnSettings of a required column (#472)", () => {
	const reason = "A workflow needs at least one Backlog column";

	it("disables the delete and the refused statuses with the reason", () => {
		render(
			<ColumnSettings
				column={{ ...column, statusRole: "backlog" }}
				lock={{ delete: reason, slots: { todo: reason, done: reason } }}
				onUpdateColumn={onUpdateColumn}
				onDeleteColumn={onDeleteColumn}
				onClose={onClose}
			/>,
		);

		expect(
			screen.getByRole("button", { name: "Delete column" }),
		).toHaveProperty("disabled", true);
		const disabled = screen
			.getAllByRole("option")
			.filter((option) => (option as HTMLOptionElement).disabled)
			.map((option) => option.textContent);
		expect(disabled).toEqual(["Todo", "Done"]);
		expect(screen.getAllByText(reason)).toHaveLength(2);
	});
});
