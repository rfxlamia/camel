import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../shared/apiRequest";
import { TrackerMilestoneConvertDialog } from "./TrackerMilestoneConvertDialog";
import type { TrackerMilestone, TrackerProject } from "./trackerTypes";

const convertTrackerMilestones = vi.fn();
vi.mock("../../api", () => ({
	api: {
		convertTrackerMilestones: (...a: unknown[]) =>
			convertTrackerMilestones(...a),
	},
}));

const project = {
	id: 3,
	phases: [{ id: 1, name: "Beta" }],
} as unknown as TrackerProject;
const ms = (id: number, name: string, startDate: string, endDate = startDate) =>
	({
		id,
		projectId: 3,
		name,
		startDate,
		endDate,
		createdAt: "",
	}) as TrackerMilestone;

const onConverted = vi.fn().mockResolvedValue(undefined);
const onClose = vi.fn();

const dialog = (milestones: TrackerMilestone[]) => (
	<TrackerMilestoneConvertDialog
		workspaceId={7}
		project={project}
		milestones={milestones}
		onConverted={onConverted}
		onClose={onClose}
	/>
);
const open = (milestones: TrackerMilestone[]) => render(dialog(milestones));
const field = (name: RegExp) => screen.getByLabelText(name) as HTMLInputElement;
const submit = () =>
	fireEvent.click(screen.getByRole("button", { name: "Convert to phases" }));

beforeEach(() => {
	HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
		this.setAttribute("open", "");
	};
	HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
		this.removeAttribute("open");
	};
	vi.clearAllMocks();
});
afterEach(cleanup);

describe("TrackerMilestoneConvertDialog (#408)", () => {
	it("shows a clash with an existing phase at once and blocks the convert", () => {
		open([ms(1, "beta", "2026-12-08"), ms(2, "GA", "2026-12-18")]);
		expect(
			screen.getByText("A phase already uses this name. Rename it."),
		).toBeTruthy();
		expect(field(/Phase name for beta/).getAttribute("aria-invalid")).toBe(
			"true",
		);
		submit();
		expect(convertTrackerMilestones).not.toHaveBeenCalled();
	});

	it("flags milestones that share a name with each other", () => {
		open([ms(1, "Go", "2026-12-08"), ms(2, "GO", "2026-12-09")]);
		expect(
			screen.getAllByText("A phase already uses this name. Rename it."),
		).toHaveLength(2);
	});

	it("sends the trimmed names once the clash is renamed", async () => {
		convertTrackerMilestones.mockResolvedValue({ phases: [] });
		open([
			ms(1, "beta", "2026-12-08"),
			ms(2, "GA", "2026-12-18", "2026-12-20"),
		]);
		fireEvent.change(field(/Phase name for beta/), {
			target: { value: "  Beta release " },
		});
		expect(
			screen.queryByText("A phase already uses this name. Rename it."),
		).toBeNull();
		submit();
		await waitFor(() => expect(onClose).toHaveBeenCalled());
		expect(convertTrackerMilestones).toHaveBeenCalledWith(7, 3, [
			{ id: 1, name: "Beta release" },
			{ id: 2, name: "GA" },
		]);
		expect(onConverted).toHaveBeenCalledTimes(1);
	});

	it("keeps the dialog open and says why when the server refuses", async () => {
		convertTrackerMilestones.mockRejectedValue(
			new ApiError(
				"A phase already uses this name. Rename the milestone to continue.",
				409,
			),
		);
		open([ms(1, "Launch", "2026-12-08")]);
		submit();
		expect((await screen.findByRole("alert")).textContent).toContain(
			"Rename the milestone",
		);
		expect(onClose).not.toHaveBeenCalled();
		expect(onConverted).not.toHaveBeenCalled();
	});

	it("names a milestone that arrives while open and keeps earlier edits (#539)", async () => {
		convertTrackerMilestones.mockResolvedValue({ phases: [] });
		const launch = ms(1, "Launch", "2026-12-08");
		const { rerender } = open([launch]);
		fireEvent.change(field(/Phase name for Launch/), {
			target: { value: "Launch week" },
		});

		rerender(dialog([launch, ms(2, "GA", "2026-12-18")]));
		expect(field(/Phase name for GA/).value).toBe("GA");
		expect(screen.queryByText("Enter a name.")).toBeNull();
		expect(field(/Phase name for Launch/).value).toBe("Launch week");

		submit();
		await waitFor(() =>
			expect(convertTrackerMilestones).toHaveBeenCalledWith(7, 3, [
				{ id: 1, name: "Launch week" },
				{ id: 2, name: "GA" },
			]),
		);
	});

	it("asks for a name when the person clears one", () => {
		open([ms(1, "Launch", "2026-12-08")]);
		fireEvent.change(field(/Phase name for Launch/), { target: { value: "" } });
		expect(field(/Phase name for Launch/).value).toBe("");
		expect(screen.getByText("Enter a name.")).toBeTruthy();
	});
});
