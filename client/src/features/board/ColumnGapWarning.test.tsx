import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Column } from "../../types";
import { ColumnGapWarning } from "./ColumnGapWarning";

const col = (
	id: number,
	title: string,
	statusRole: Column["statusRole"],
	isDone = false,
) => ({ id, title, statusRole, isDone }) as Column;

afterEach(cleanup);

describe("ColumnGapWarning", () => {
	it("stays away while Backlog and Done exist", () => {
		const { container } = render(
			<ColumnGapWarning
				columns={[col(1, "Inbox", "backlog"), col(2, "Done", "todo", true)]}
				onUpdateColumn={vi.fn()}
			/>,
		);
		expect(container.firstChild).toBeNull();
	});

	it("changes a column only when the member asks", () => {
		const update = vi.fn().mockResolvedValue(undefined);
		render(
			<ColumnGapWarning
				columns={[col(1, "Todo", "todo"), col(2, "Doing", "in_progress")]}
				onUpdateColumn={update}
			/>,
		);
		expect(screen.getByText(/no Backlog column/)).toBeTruthy();
		expect(screen.getByText(/no Done column/)).toBeTruthy();
		expect(update).not.toHaveBeenCalled();

		fireEvent.change(
			screen.getByRole("combobox", { name: 'Column for "Mark as Done"' }),
			{ target: { value: "2" } },
		);
		fireEvent.click(screen.getByRole("button", { name: "Mark as Done" }));
		expect(update).toHaveBeenCalledWith(2, { isDone: true });
		fireEvent.click(screen.getByRole("button", { name: "Set as Backlog" }));
		expect(update).toHaveBeenCalledWith(1, { statusRole: "backlog" });
	});

	it("asks for a column when none can fill the gap", () => {
		render(
			<ColumnGapWarning
				columns={[col(1, "Inbox", "backlog")]}
				onUpdateColumn={vi.fn()}
			/>,
		);
		expect(screen.getByText(/Add a column first/)).toBeTruthy();
		expect(screen.queryByRole("button")).toBeNull();
	});
});
