import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	getCapacity: vi.fn(),
	setWeeklyHours: vi.fn(),
}));
vi.mock("./workloadApi", () => ({ workloadApi: mocks }));

import { CapacityPanel } from "./CapacityPanel";

const MEMBERS = [
	{ userId: 1, displayName: "Alice" },
	{ userId: 2, displayName: "Bob" },
	{ userId: 3, displayName: "Carol" },
];

const renderPanel = (canEdit: boolean) =>
	render(<CapacityPanel workspaceId={7} members={MEMBERS} canEdit={canEdit} />);

const field = (name: string) =>
	screen.findByLabelText(`Weekly hours for ${name}`);

const save = (name: string) =>
	screen.getByRole("button", { name: `Save hours for ${name}` });

describe("CapacityPanel", () => {
	beforeEach(() => {
		mocks.getCapacity.mockReset().mockResolvedValue({
			members: [
				{ userId: 1, weeklyMinutes: 2250 },
				{ userId: 2, weeklyMinutes: 0 },
				{ userId: 3, weeklyMinutes: null },
			],
		});
		mocks.setWeeklyHours.mockReset().mockResolvedValue({});
	});
	afterEach(cleanup);

	it("shows a member the hours read-only, with 0 apart from not set", async () => {
		renderPanel(false);
		expect(await screen.findByText("37.5 h per week")).toBeTruthy();
		expect(screen.getByText("0 h per week")).toBeTruthy();
		expect(screen.getByText("Not set")).toBeTruthy();
		expect(screen.queryByRole("textbox")).toBeNull();
	});

	it("lets an owner or admin set, zero and clear hours", async () => {
		renderPanel(true);
		const carol = await field("Carol");
		for (const [typed, minutes] of [
			["37,5", 2250],
			["0", 0],
			[" ", null],
		] as const) {
			fireEvent.change(carol, { target: { value: typed } });
			fireEvent.click(save("Carol"));
			await waitFor(() =>
				expect(mocks.setWeeklyHours).toHaveBeenLastCalledWith(7, 3, minutes),
			);
			await waitFor(() =>
				expect(save("Carol")).toHaveProperty("disabled", true),
			);
		}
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

	it("says when the hours cannot load", async () => {
		mocks.getCapacity.mockRejectedValue(new Error("down"));
		renderPanel(true);
		expect((await screen.findByRole("alert")).textContent).toContain(
			"Couldn't load capacity",
		);
	});
});
