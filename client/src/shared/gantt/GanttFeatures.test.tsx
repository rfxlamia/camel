import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { GanttFeatureListGroup } from "./GanttFeatures";

afterEach(cleanup);

describe("GanttFeatureListGroup", () => {
	it("draws an empty band without content", () => {
		render(
			<GanttFeatureListGroup labelId="x" bandClassName="bg-sky-50">
				{null}
			</GanttFeatureListGroup>,
		);
		const band = screen.getByTestId("gantt-phase-separator");
		expect(band.textContent).toBe("");
		expect(band.getAttribute("aria-hidden")).toBe("true");
	});

	it("shows band content that stays in view and lets clicks through", () => {
		render(
			<GanttFeatureListGroup
				labelId="x"
				bandClassName="bg-sky-50"
				band={<span>Overdue</span>}
			>
				{null}
			</GanttFeatureListGroup>,
		);
		const band = screen.getByTestId("gantt-phase-separator");
		expect(band.textContent).toBe("Overdue");
		const wrapper = band.firstElementChild as HTMLElement;
		expect(wrapper.className).toContain("sticky");
		expect(wrapper.className).toContain("pointer-events-none");
		expect(band.getAttribute("aria-hidden")).toBe("true");
	});
});
