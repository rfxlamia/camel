import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GanttProvider } from "./GanttContext";
import { GanttFeatureListGroup } from "./GanttFeatures";
import { GanttColumns, GanttHeader } from "./GanttTimeline";
import { GanttWindowControls, useGanttWindow } from "./GanttWindowControls";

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

it("aligns weekly columns with leap-year month boundaries", () => {
	render(
		<GanttProvider windowStart="2023-12-01" days={91}>
			<GanttHeader today="2024-02-29" />
			<GanttColumns />
		</GanttProvider>,
	);
	expect(
		screen.getAllByTestId("gantt-month").map((el) => el.textContent),
	).toEqual(["Dec 2023", "Jan 2024", "Feb 2024"]);
	const weeks = screen.getAllByTestId("gantt-week");
	expect(weeks).toHaveLength(14);
	expect(weeks[0].style.gridColumn).toBe("span 3");
	expect(weeks[13].style.gridColumn).toBe("span 4");
	expect(
		screen.getAllByTestId("gantt-column").map((el) => el.style.gridColumn),
	).toEqual(weeks.map((el) => el.style.gridColumn));
});

function WindowHarness() {
	const controls = useGanttWindow();
	return (
		<>
			<GanttWindowControls compact controls={controls} />
			<GanttProvider
				windowStart={controls.windowStart}
				days={controls.days}
				focusDate={controls.anchor ?? controls.today}
			>
				<div />
			</GanttProvider>
		</>
	);
}
it("returns to Today even after scrolling away within the same month", () => {
	vi.stubGlobal(
		"ResizeObserver",
		class {
			constructor(private callback: ResizeObserverCallback) {}
			observe() {
				this.callback(
					[{ contentRect: { width: 600 } } as ResizeObserverEntry],
					this as unknown as ResizeObserver,
				);
			}
			disconnect() {}
		},
	);
	try {
		const { container } = render(<WindowHarness />);
		fireEvent.change(screen.getByLabelText("Zoom"), { target: { value: "6" } });
		const grid = container.querySelector(".gantt") as HTMLElement;
		grid.scrollLeft = 1400;
		fireEvent.click(screen.getByRole("button", { name: "Today" }));
		expect(grid.scrollLeft).toBe(0);
	} finally {
		vi.unstubAllGlobals();
	}
});
