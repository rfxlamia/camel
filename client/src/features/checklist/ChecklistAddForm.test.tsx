// #362 wave 5a: the checklist "Add an item" field renders the shared field.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChecklistAddForm } from "./ChecklistAddForm";

afterEach(cleanup);

describe("ChecklistAddForm", () => {
	it("uses a compact shared field and still adds on Enter", () => {
		const onAdd = vi.fn().mockResolvedValue(true);
		render(<ChecklistAddForm onAdd={onAdd} />);
		const field = screen.getByRole("textbox", { name: "Add an item" });
		for (const name of ["rounded-field", "h-9", "text-sm", "min-w-0"])
			expect(field.classList.contains(name), name).toBe(true);
		fireEvent.change(field, { target: { value: "Buy milk" } });
		fireEvent.keyDown(field, { key: "Enter" });
		expect(onAdd).toHaveBeenCalledWith("Buy milk");
	});
});
