import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { GanttSidebar } from "./GanttSidebar";

afterEach(cleanup);

describe("GanttSidebar", () => {
	it("shows the Roadmap title and the Phases lane by default", () => {
		render(<GanttSidebar itemCount={2}>{null}</GanttSidebar>);
		expect(screen.getByText("Roadmap")).toBeTruthy();
		expect(screen.getByText("Phases")).toBeTruthy();
		expect(screen.getByText("2 tasks")).toBeTruthy();
	});

	it("takes another title and can leave out the Phases lane", () => {
		render(
			<GanttSidebar itemCount={1} title="Timeline" showMilestones={false}>
				{null}
			</GanttSidebar>,
		);
		expect(screen.getByText("Timeline")).toBeTruthy();
		expect(screen.queryByText("Roadmap")).toBeNull();
		expect(screen.queryByText("Phases")).toBeNull();
		expect(screen.getByText("1 task")).toBeTruthy();
	});
});
