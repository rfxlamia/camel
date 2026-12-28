import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { DailyWorkloadChanges } from "./DailyWorkloadChanges";
import {
	burndownOf,
	steadyDays,
	taskBurndown,
	timeBurndown,
} from "./sprintBurndown.test-support";

afterEach(cleanup);

describe("DailyWorkloadChanges", () => {
	it("shows the net change of the sprint and what made it", () => {
		render(<DailyWorkloadChanges data={taskBurndown} />);
		expect(screen.getByRole("img", { name: /Net change −2/ })).toBeTruthy();
		expect(screen.getByText("Net change")).toBeTruthy();
		// Added 1 + reopened 1, completed 2, removed 1 + canceled 1.
		const [added, completed, removed] = screen.getAllByRole("list")[1].children;
		expect(added.textContent).toBe("2Added");
		expect(completed.textContent).toBe("2Completed");
		expect(removed.textContent).toBe("2Removed");
	});

	it("explains each figure on hover", () => {
		render(<DailyWorkloadChanges data={taskBurndown} />);
		expect(
			screen.getAllByTitle("1 task added, 1 task reopened").length,
		).toBeGreaterThan(0);
		expect(
			screen.getAllByTitle("1 task removed, 1 task canceled").length,
		).toBeGreaterThan(0);
	});

	it("says so when nothing changed", () => {
		render(<DailyWorkloadChanges data={burndownOf(steadyDays(3, 0))} />);
		expect(screen.getByText("No changes in this sprint yet.")).toBeTruthy();
		expect(screen.queryByRole("img")).toBeNull();
	});

	it("says so for a sprint with no days", () => {
		render(<DailyWorkloadChanges data={burndownOf([])} />);
		expect(screen.getByText("No changes in this sprint yet.")).toBeTruthy();
	});

	it("shows hours for a sprint measured in time", () => {
		render(<DailyWorkloadChanges data={timeBurndown} />);
		expect(
			screen.getByRole("img", { name: /Net change −1h 30m/ }),
		).toBeTruthy();
	});

	it("stays readable on a long sprint: one gauge however many days", () => {
		render(<DailyWorkloadChanges data={burndownOf(steadyDays(60))} />);
		expect(screen.getAllByRole("img")).toHaveLength(1);
	});
});
