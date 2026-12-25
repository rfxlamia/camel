import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	getCapacity: vi.fn(),
	setWeeklyHours: vi.fn(),
	addAvailability: vi.fn(),
	removeAvailability: vi.fn(),
}));
vi.mock("./workloadApi", () => ({ workloadApi: mocks }));

import { CapacityPanel } from "./CapacityPanel";
import { useCapacity } from "./useCapacity";

const MEMBERS = [
	{ userId: 1, displayName: "Alice" },
	{ userId: 2, displayName: "Bob" },
	{ userId: 3, displayName: "Carol" },
];

function member(userId: number, weeklyMinutes: number | null) {
	return {
		userId,
		weeklyMinutes,
		exceptions: [] as object[],
		capacityMinutes: weeklyMinutes,
		unavailable: weeklyMinutes === 0,
		plannedMinutes: 0,
		unscheduledMinutes: 0,
		overdueMinutes: 0,
		unestimated: 0,
		overloaded: false,
	};
}

const report = () => ({
	week: { from: "2026-12-07", to: "2026-12-13" },
	members: [
		member(1, 2250),
		{
			...member(2, 0),
			exceptions: [
				{
					id: 9,
					startDate: "2026-12-10",
					endDate: "2026-12-11",
					dailyMinutes: 0,
				},
			],
		},
		member(3, null),
	],
});

function Panel({ canEdit, me }: { canEdit: boolean; me: number }) {
	const capacity = useCapacity(7, "this");
	return (
		<CapacityPanel
			workspaceId={7}
			members={MEMBERS}
			canEdit={canEdit}
			currentUserId={me}
			report={capacity.report}
			reportWeek={capacity.reportWeek}
			error={capacity.error}
			onChanged={capacity.reload}
		/>
	);
}

const renderPanel = (canEdit: boolean, me = 1) =>
	render(<Panel canEdit={canEdit} me={me} />);

const field = (name: string) =>
	screen.findByLabelText(`Weekly hours for ${name}`);

const save = (name: string) =>
	screen.getByRole("button", { name: `Save hours for ${name}` });

const row = (index: number) =>
	screen.getByRole("list", { name: "Capacity by member" }).children[
		index
	] as HTMLElement;

describe("CapacityPanel", () => {
	beforeEach(() => {
		mocks.getCapacity.mockReset().mockImplementation(async () => report());
		mocks.setWeeklyHours.mockReset().mockResolvedValue({});
		mocks.addAvailability.mockReset().mockResolvedValue({});
		mocks.removeAvailability.mockReset().mockResolvedValue(undefined);
	});
	afterEach(cleanup);

	it("shows a member the hours read-only, with 0 apart from not set", async () => {
		renderPanel(false);
		expect(await screen.findByText("37.5 h per week")).toBeTruthy();
		expect(screen.getByText("0 h per week")).toBeTruthy();
		expect(screen.getByText("Not set")).toBeTruthy();
		expect(screen.getByText("Unavailable this week")).toBeTruthy();
		expect(screen.queryByLabelText(/Weekly hours for/)).toBeNull();
	});

	it("lets an owner or admin set, zero and clear hours", async () => {
		renderPanel(true);
		const carol = await field("Carol");
		for (const [typed, minutes] of [
			["37,5", 2250],
			["0", 0],
		] as const) {
			fireEvent.change(carol, { target: { value: typed } });
			fireEvent.click(save("Carol"));
			await waitFor(() =>
				expect(mocks.setWeeklyHours).toHaveBeenLastCalledWith(7, 3, minutes),
			);
		}
		const alice = await field("Alice");
		fireEvent.change(alice, { target: { value: " " } });
		fireEvent.click(save("Alice"));
		await waitFor(() =>
			expect(mocks.setWeeklyHours).toHaveBeenLastCalledWith(7, 1, null),
		);
		// Every save reloads what the server computes.
		expect(mocks.getCapacity.mock.calls.length).toBeGreaterThan(1);
	});

	it("saves nothing while the value is not a number of hours", async () => {
		renderPanel(true);
		const alice = await field("Alice");
		for (const typed of ["abc", "-4", "169", "1e3"]) {
			fireEvent.change(alice, { target: { value: typed } });
			expect(screen.getByRole("alert").textContent).toContain("0 to 168");
			expect(save("Alice")).toHaveProperty("disabled", true);
		}
		expect(mocks.setWeeklyHours).not.toHaveBeenCalled();
	});

	it("keeps the typed value and says why when saving fails", async () => {
		mocks.setWeeklyHours.mockRejectedValue(new Error("Nope"));
		renderPanel(true);
		const alice = await field("Alice");
		fireEvent.change(alice, { target: { value: "20" } });
		fireEvent.click(save("Alice"));
		expect((await screen.findByRole("alert")).textContent).toContain("Nope");
		expect((alice as HTMLInputElement).value).toBe("20");
	});

	it("lets a member change only their own availability", async () => {
		renderPanel(false, 2);
		await screen.findByText("Not set");
		expect(
			screen.getAllByRole("button", { name: "Add time off" }),
		).toHaveLength(1);
		const bob = within(row(1));
		fireEvent.change(bob.getByLabelText("From"), {
			target: { value: "2026-12-14" },
		});
		fireEvent.click(bob.getByRole("button", { name: "Add time off" }));
		await waitFor(() =>
			expect(mocks.addAvailability).toHaveBeenCalledWith(7, 2, {
				startDate: "2026-12-14",
				endDate: "2026-12-14",
				dailyMinutes: 0,
			}),
		);
		fireEvent.click(bob.getByRole("button", { name: /^Remove Away/ }));
		await waitFor(() =>
			expect(mocks.removeAvailability).toHaveBeenCalledWith(7, 2, 9),
		);
	});

	it("shows other people's availability without controls", async () => {
		renderPanel(true, 1);
		await screen.findByLabelText("Availability of Bob");
		expect(screen.queryByRole("button", { name: /^Remove/ })).toBeNull();
	});

	it("says when capacity cannot load", async () => {
		mocks.getCapacity.mockRejectedValue(new Error("down"));
		renderPanel(true);
		expect((await screen.findByRole("alert")).textContent).toContain(
			"Couldn't load capacity",
		);
	});
});
