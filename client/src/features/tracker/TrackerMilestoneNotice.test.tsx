import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TrackerMilestoneNotice } from "./TrackerMilestoneNotice";
import type { TrackerMilestone, TrackerProject } from "./trackerTypes";

const listTrackerMilestones = vi.fn();
vi.mock("../../api", () => ({
	api: {
		listTrackerMilestones: (...a: unknown[]) => listTrackerMilestones(...a),
		convertTrackerMilestones: vi.fn(),
	},
}));

const destroy = vi.fn();
const start = vi.fn();
vi.mock("./milestoneNotice", () => ({
	startMilestoneNotice: (...a: unknown[]) => {
		start(...a);
		return { destroy };
	},
}));

const project = (canManage: boolean) =>
	({ id: 3, canManage, phases: [] }) as unknown as TrackerProject;
const ms = (id: number, converted: boolean) =>
	({
		id,
		projectId: 3,
		name: `M${id}`,
		startDate: "2026-12-08",
		endDate: "2026-12-08",
		createdAt: "",
		converted,
	}) as TrackerMilestone;

function renderNotice(p: TrackerProject, paused = false) {
	return render(
		<TrackerMilestoneNotice
			workspaceId={7}
			project={p}
			paused={paused}
			onConverted={vi.fn()}
		/>,
	);
}
const settle = () => act(async () => {});

beforeEach(() => {
	sessionStorage.clear();
	vi.clearAllMocks();
});
afterEach(cleanup);

describe("TrackerMilestoneNotice (#408)", () => {
	it("starts the notice for a manager with unconverted milestones", async () => {
		listTrackerMilestones.mockResolvedValue({ milestones: [ms(1, false)] });
		renderNotice(project(true));
		await waitFor(() => expect(start).toHaveBeenCalledTimes(1));
	});

	it.each([
		["a member", project(false), [ms(1, false)], false],
		["no milestones", project(true), [], false],
		["all converted", project(true), [ms(1, true)], false],
		["another panel open", project(true), [ms(1, false)], true],
	])("stays quiet for %s", async (_name, p, milestones, paused) => {
		listTrackerMilestones.mockResolvedValue({ milestones });
		renderNotice(p, paused);
		await settle();
		await settle();
		expect(start).not.toHaveBeenCalled();
	});

	it("stays quiet once dismissed this session", async () => {
		sessionStorage.setItem("milestone-notice-3", "1");
		listTrackerMilestones.mockResolvedValue({ milestones: [ms(1, false)] });
		renderNotice(project(true));
		await settle();
		await settle();
		expect(start).not.toHaveBeenCalled();
	});

	it("destroys the popover on unmount and opens the dialog on convert", async () => {
		HTMLDialogElement.prototype.showModal ??= function (
			this: HTMLDialogElement,
		) {
			this.setAttribute("open", "");
		};
		HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
			this.removeAttribute("open");
		};
		listTrackerMilestones.mockResolvedValue({ milestones: [ms(1, false)] });
		const view = renderNotice(project(true));
		await waitFor(() => expect(start).toHaveBeenCalled());
		await act(async () => {
			start.mock.calls[0][0].onConvert();
		});
		expect(
			await screen.findByRole("dialog", {
				name: "Convert milestones to phases",
			}),
		).toBeTruthy();
		expect(sessionStorage.getItem("milestone-notice-3")).toBe("1");
		view.unmount();
		expect(destroy).toHaveBeenCalled();
	});
});
