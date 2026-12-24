import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../shared/apiRequest";
import { TrackerTimelinePanel } from "./TrackerTimelinePanel";
import type { TrackerProject, WorkItem } from "./trackerTypes";

const createTrackerPhase = vi.fn();
const listTrackerDependencies = vi.fn();
vi.mock("../../api", async () => ({
	ApiError: (await import("../../shared/apiRequest")).ApiError,
	api: {
		listTrackerDependencies: (...a: unknown[]) => listTrackerDependencies(...a),
		createTrackerPhase: (...a: unknown[]) => createTrackerPhase(...a),
	},
}));

const project = {
	id: 3,
	canManage: true,
	phases: [],
} as unknown as TrackerProject;
const onReload = vi.fn();

function renderPanel(p = project) {
	return render(
		<TrackerTimelinePanel
			workspaceId={7}
			project={p}
			itemsByPhase={new Map()}
			onReload={onReload}
		/>,
	);
}

beforeEach(() => {
	vi.setSystemTime(new Date("2026-12-09T12:00:00"));
	vi.clearAllMocks();
	listTrackerDependencies.mockResolvedValue({ dependencies: [] });
});
afterEach(() => {
	cleanup();
	vi.useRealTimers();
});

describe("TrackerTimelinePanel add phase and milestones (#237, #408)", () => {
	it("paints Today as an ink button", () => {
		renderPanel();
		const today = screen.getByRole("button", { name: "Today" });
		expect(today.classList.contains("bg-ink")).toBe(true);
		expect(today.classList.contains("text-white")).toBe(true);
	});

	it("adds a phase from the form", async () => {
		createTrackerPhase.mockResolvedValue({ id: 2 });
		renderPanel();
		fireEvent.click(screen.getByRole("button", { name: "Add phase" }));
		const form = screen.getByRole("form", { name: "Add phase" });
		expect(form.parentElement?.className).toContain("left-0");
		expect(form.parentElement?.className).toContain(
			"@min-[48rem]/project:right-0",
		);
		const add = within(form).getByRole("button", { name: "Add" });
		fireEvent.change(within(form).getByLabelText("Name"), {
			target: { value: "   " },
		});
		fireEvent.change(within(form).getByLabelText("Start date"), {
			target: { value: "2026-12-18" },
		});
		fireEvent.change(within(form).getByLabelText("End date"), {
			target: { value: "2026-12-18" },
		});
		expect((add as HTMLButtonElement).disabled).toBe(true);
		fireEvent.change(within(form).getByLabelText("Name"), {
			target: { value: "GA" },
		});
		fireEvent.click(add);
		await waitFor(() => expect(onReload).toHaveBeenCalledTimes(1));
		expect(createTrackerPhase).toHaveBeenCalledWith(7, 3, {
			name: "GA",
			startDate: "2026-12-18",
			endDate: "2026-12-18",
		});
		expect(screen.queryByRole("form", { name: "Add phase" })).toBe(null);
	});

	it("keeps the form and shows the error when adding fails", async () => {
		createTrackerPhase.mockRejectedValue(
			new ApiError("date must be YYYY-MM-DD", 400),
		);
		renderPanel();
		fireEvent.click(screen.getByRole("button", { name: "Add phase" }));
		const form = screen.getByRole("form", { name: "Add phase" });
		fireEvent.change(within(form).getByLabelText("Name"), {
			target: { value: "GA" },
		});
		fireEvent.change(within(form).getByLabelText("Start date"), {
			target: { value: "2026-12-18" },
		});
		fireEvent.change(within(form).getByLabelText("End date"), {
			target: { value: "2026-12-18" },
		});
		fireEvent.click(within(form).getByRole("button", { name: "Add" }));
		expect((await within(form).findByRole("alert")).textContent).toBe(
			"date must be YYYY-MM-DD",
		);
		expect(
			(within(form).getByLabelText("Name") as HTMLInputElement).value,
		).toBe("GA");
	});

	it("brings a newly saved phase outside the current range into view", async () => {
		const launch = {
			name: "Launch",
			startDate: "2027-01-15",
			endDate: "2027-01-15",
		};
		createTrackerPhase.mockResolvedValue({ id: 4 });
		renderPanel();
		fireEvent.click(screen.getByRole("button", { name: "Add phase" }));
		const form = within(screen.getByRole("form", { name: "Add phase" }));
		fireEvent.change(form.getByLabelText("Name"), {
			target: { value: launch.name },
		});
		fireEvent.change(form.getByLabelText("Start date"), {
			target: { value: launch.startDate },
		});
		fireEvent.change(form.getByLabelText("End date"), {
			target: { value: launch.endDate },
		});
		fireEvent.click(form.getByRole("button", { name: "Add" }));
		expect(await screen.findByText("Jan 4 to Jan 17")).toBeTruthy();
	});

	it("right-aligns the phase popover when it would overflow the clip edge", () => {
		renderPanel();
		const rect = (right: number) =>
			({
				right,
				left: right - 320,
				top: 0,
				bottom: 0,
				width: 320,
				height: 0,
			}) as DOMRect;
		const spy = vi
			.spyOn(HTMLElement.prototype, "getBoundingClientRect")
			.mockImplementation(function (this: HTMLElement) {
				return this.classList.contains("tracker-milestone-popover")
					? rect(2000)
					: rect(800);
			});
		try {
			fireEvent.click(screen.getByRole("button", { name: "Add phase" }));
			const popover = screen
				.getByRole("form", { name: "Add phase" })
				.closest(".tracker-milestone-popover");
			expect(popover?.classList.contains("right-0")).toBe(true);
			expect(popover?.classList.contains("left-0")).toBe(false);
		} finally {
			spy.mockRestore();
		}
	});

	it("shows a member no way to add a phase", () => {
		renderPanel({ ...project, canManage: false });
		expect(screen.queryByRole("button", { name: "Add phase" })).toBeNull();
	});

	it("keeps an open form and its text when the role is lost", async () => {
		const view = renderPanel();
		fireEvent.click(screen.getByRole("button", { name: "Add phase" }));
		const name = screen.getByLabelText("Name") as HTMLInputElement;
		fireEvent.change(name, { target: { value: "GA" } });
		view.rerender(
			<TrackerTimelinePanel
				workspaceId={7}
				project={{ ...project, canManage: false }}
				itemsByPhase={new Map()}
				onReload={vi.fn()}
			/>,
		);
		expect((screen.getByLabelText("Name") as HTMLInputElement).value).toBe(
			"GA",
		);
		fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
		expect(screen.queryByRole("button", { name: "Add phase" })).toBeNull();
		await act(async () => {});
	});
});

describe("TrackerTimelinePanel task links (#406)", () => {
	const task = (id: number, startDate: string) =>
		({
			id,
			key: `T-${id}`,
			title: `Item ${id}`,
			phaseId: null,
			startDate,
			endDate: startDate,
			assignees: [],
			status: { name: "Todo", category: "backlog" },
		}) as unknown as WorkItem;
	const panel = (p: TrackerProject) => (
		<TrackerTimelinePanel
			workspaceId={7}
			project={p}
			itemsByPhase={
				new Map([[null, [task(1, "2026-12-08"), task(2, "2026-12-10")]]])
			}
			onReload={vi.fn()}
		/>
	);
	const list = () => screen.queryByRole("list", { name: "Task links" });

	beforeEach(() => {});

	it("loads the project's links and follows a project update", async () => {
		listTrackerDependencies.mockResolvedValue({
			dependencies: [{ predecessorId: 1, successorId: 2 }],
		});
		const { rerender } = render(panel(project));
		await waitFor(() => expect(list()).toBeTruthy());
		expect(listTrackerDependencies).toHaveBeenCalledWith(7, 3);

		listTrackerDependencies.mockResolvedValue({ dependencies: [] });
		rerender(panel({ ...project }));
		await waitFor(() => expect(list()).toBeNull());
	});

	it("says when links can't load and keeps the timeline", async () => {
		listTrackerDependencies.mockRejectedValue(new Error("down"));
		render(panel(project));
		expect((await screen.findByRole("alert")).textContent).toBe(
			"Couldn't load task links.",
		);
		expect(screen.getByRole("img", { name: /T-1 Item 1/ })).toBeTruthy();
	});
});
