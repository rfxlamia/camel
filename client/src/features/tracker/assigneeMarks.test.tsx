import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { TrackerItem } from "../../types";

vi.mock("../workload", () => ({
	useAssignmentMarks: (target: { cardId?: number }, enabled: boolean) =>
		enabled && target.cardId === 5 ? new Map([[2, "Unavailable"]]) : new Map(),
	withMarks: (options: { id: string }[], marks: ReadonlyMap<number, string>) =>
		options.map((o) => ({ ...o, warning: marks.get(Number(o.id)) })),
}));

import TrackerProperties from "./TrackerProperties";
import { TrackerRowMemberLabelFields } from "./TrackerRowMemberLabel";

const ITEM = {
	id: 5,
	key: "CAM-5",
	assignees: [],
	labels: [],
	priority: null,
	status: { id: 1, name: "Todo" },
} as unknown as TrackerItem;

const MEMBERS = [
	{ userId: 2, username: "budi", displayName: "Budi", role: "member" as const },
];

const marked = () => screen.getByRole("option", { name: /Budi/ });

describe("assignee marks in the tracker", () => {
	afterEach(cleanup);

	it("marks a member in the detail properties, who can still be chosen", () => {
		const onChange = vi.fn();
		render(
			<TrackerProperties
				item={ITEM}
				statuses={[]}
				priorities={[]}
				labels={[]}
				members={MEMBERS}
				onChange={onChange}
			/>,
		);
		fireEvent.click(screen.getByRole("button", { name: /Assignee/ }));
		expect(marked().textContent).toContain("Unavailable");
		fireEvent.click(marked());
		expect(onChange).toHaveBeenCalledWith({ assigneeToggle: 2 });
	});

	it("marks a member in the list row, who can still be chosen", () => {
		const onToggle = vi.fn();
		render(
			<TrackerRowMemberLabelFields
				item={ITEM}
				members={MEMBERS}
				onAssigneeToggle={onToggle}
				labelsOpen={false}
				assigneesOpen
				onLabelsOpenChange={() => {}}
				onAssigneesOpenChange={() => {}}
			/>,
		);
		expect(marked().textContent).toContain("Unavailable");
		fireEvent.click(marked());
		expect(onToggle).toHaveBeenCalledWith(2);
	});
});
