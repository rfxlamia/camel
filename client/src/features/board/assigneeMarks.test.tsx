import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../../shared/TaskMetadataCatalogProvider", () => ({
	useTaskMetadataCatalogs: () => ({
		assignee: {
			status: "ready",
			items: [{ userId: 2, username: "budi", displayName: "Budi" }],
		},
		retry: vi.fn(),
	}),
}));
vi.mock("../workload", () => ({
	useAssignmentMarks: (target: { cardId?: number }, enabled: boolean) =>
		enabled && target.cardId === 5
			? new Map([[2, "Over capacity"]])
			: new Map(),
}));

import { AssigneePicker } from "./AssigneePicker";
import { CardAssigneePicker } from "./CardAssigneePicker";

const marked = () => screen.getByRole("option", { name: /Budi/ });

describe("assignee marks on the board", () => {
	afterEach(cleanup);

	it("marks a member on the card picker, who can still be chosen", () => {
		const onToggle = vi.fn();
		render(
			<CardAssigneePicker
				cardId={5}
				assignees={[]}
				draft={[]}
				onToggle={onToggle}
			/>,
		);
		expect(marked().textContent).toContain("Over capacity");
		fireEvent.click(marked());
		expect(onToggle).toHaveBeenCalledWith(2);
	});

	it("marks a member in the card panel, who can still be chosen", () => {
		const onChange = vi.fn();
		render(
			<AssigneePicker
				cardId={5}
				members={[
					{ userId: 2, username: "budi", displayName: "Budi", role: "member" },
				]}
				value={[]}
				onChange={onChange}
			/>,
		);
		fireEvent.focus(screen.getByRole("combobox"));
		expect(marked().textContent).toContain("Over capacity");
		fireEvent.click(marked());
		expect(onChange).toHaveBeenCalledWith([2]);
	});
});
