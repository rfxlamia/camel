import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TrackerProject, TrackerSprint } from "../../types";

vi.mock("../../api", async () =>
	(await import("../../shared/apiMock.test-support")).apiModuleMock(),
);
vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => ({ user: { id: 3 }, activeWorkspaceId: 7 }),
}));
vi.mock("../../shared/ToastContext", () => ({ useShowToast: () => vi.fn() }));

import { apiMock, resetApiMock } from "../../shared/apiMock.test-support";
import {
	makeProject,
	makeSprint,
} from "../../shared/trackerFixtures.test-support";
import { taskBurndown } from "./sprintBurndown.test-support";
import { trends } from "./sprintTrends.test-support";
import { TrackerPlanningPanel } from "./TrackerPlanningPanel";
import { useProjectEpics } from "./useProjectEpics";
import { useProjectSprints } from "./useProjectSprints";

const on = makeProject({ id: 1, sprintsEnabled: true });
const off = { ...on, sprintsEnabled: false };
let stored: TrackerSprint[];

function Panel({ project }: { project: TrackerProject }) {
	const epics = useProjectEpics(7, project);
	const sprints = useProjectSprints(7, project);
	return (
		<TrackerPlanningPanel
			workspaceId={7}
			project={project}
			projects={[]}
			items={[]}
			itemsByPhase={new Map()}
			statuses={[]}
			epics={epics}
			projectSprints={sprints}
			onAddTask={vi.fn()}
			onMoveTask={vi.fn()}
			onReload={vi.fn()}
		/>
	);
}
async function open(project: TrackerProject) {
	const view = render(<Panel project={project} />, { wrapper: MemoryRouter });
	await waitFor(() => expect(screen.queryByText("Loading…")).toBeNull());
	return {
		show: (next: TrackerProject) =>
			act(async () => view.rerender(<Panel project={{ ...next }} />)),
	};
}
const section = () => screen.queryByRole("region", { name: "Ended sprints" });
const sprintButtons = () =>
	within(section() as HTMLElement).getAllByRole("button");
const toggle = (n: number) =>
	act(async () => void fireEvent.click(sprintButtons()[n]));

beforeEach(() => {
	apiMock.getWorkspaceMembers.mockResolvedValue({ members: [] });
	stored = [
		makeSprint({ id: 63, number: 3 }),
		makeSprint({
			id: 62,
			number: 2,
			state: "ended",
			goal: "Pay in one step",
			startDate: "2026-12-14",
			endDate: "2026-12-18",
			// Midday, so that no time zone changes the day.
			startedAt: "2026-12-14T12:00:00.000Z",
			endedAt: "2026-12-21T12:00:00.000Z",
		}),
		makeSprint({
			id: 61,
			number: 1,
			state: "ended",
			startedAt: "2026-12-01T12:00:00.000Z",
			endedAt: "2026-12-11T12:00:00.000Z",
		}),
	];
	apiMock.listTrackerEpics.mockResolvedValue({ epics: [] });
	apiMock.listTrackerSprints.mockImplementation(async () => ({
		sprints: [...stored],
	}));
	const row = {
		fromStart: true,
		outcome: "completed",
		destination: null,
		estimate: null,
	};
	apiMock.getSprintHistory.mockImplementation(async (_ws, id) => ({
		estimate: null,
		tasks:
			id === 61
				? []
				: [
						{ ...row, id: 1, key: "CA-1", title: "Pay" },
						{ ...row, id: 2, key: "CA-2", title: "Fax", outcome: "canceled" },
						{ ...row, id: 3, key: null, title: "Old", outcome: "removed" },
						{
							...row,
							id: 4,
							key: "CA-4",
							title: "Refund",
							fromStart: false,
							outcome: "moved_on",
							destination: "Sprint 3",
						},
						{ ...row, id: 5, key: "CA-5", title: "Mail", outcome: "moved_on" },
					],
	}));
});
afterEach(() => {
	cleanup();
	resetApiMock();
});

describe("ended sprints on Planning", () => {
	it("lists them in order, with their facts and Tasks (S5.1)", async () => {
		await open(on);
		expect(sprintButtons().map((el) => el.textContent)).toEqual([
			"Sprint 2Ended 21 Dec 2026",
			"Sprint 1Ended 11 Dec 2026",
		]);
		expect(apiMock.getSprintHistory).not.toHaveBeenCalled();
		await toggle(0);
		expect(sprintButtons()[0].getAttribute("aria-expanded")).toBe("true");
		const facts = within(section() as HTMLElement);
		expect(facts.getByText("Pay in one step")).toBeTruthy();
		expect(
			facts.getAllByRole("definition").map((el) => el.textContent),
		).toEqual([
			"14–18 Dec",
			"14 Dec 2026, 12:00 UTC",
			"21 Dec 2026, 12:00 UTC",
		]);
		expect(
			within(facts.getByRole("list", { name: "Tasks of Sprint 2" }))
				.getAllByRole("listitem")
				.map((el) => el.textContent),
		).toEqual([
			"CA-1PayCompleted",
			"CA-2FaxCanceled",
			"OldRemoved",
			"CA-4RefundAdded laterMoved to Sprint 3",
			"CA-5MailMoved to No sprint",
		]);
	});

	// Run with TZ=Asia/Jakarta and TZ=UTC: the reader's own zone changes nothing.
	it.each([
		["UTC", "24 Dec 2026", "24 Dec 2026, 20:00 UTC"],
		["Asia/Jakarta", "25 Dec 2026", "25 Dec 2026, 03:00 GMT+7"],
		["Not/AZone", "24 Dec 2026", "24 Dec 2026, 20:00 UTC"],
	])("shows the end in the sprint's zone %s (#576)", async (timeZone, day, minute) => {
		stored = [{ ...stored[1], endedAt: "2026-12-24T20:00:00.000Z", timeZone }];
		await open(on);
		expect(sprintButtons()[0].textContent).toBe(`Sprint 2Ended ${day}`);
		await toggle(0);
		const facts = within(section() as HTMLElement);
		expect(facts.getAllByRole("definition")[2].textContent).toBe(minute);
	});

	it("mounts the trends and each ended sprint's burndown (#413)", async () => {
		apiMock.getSprintTrends.mockResolvedValue(trends);
		apiMock.getSprintBurndown.mockResolvedValue(taskBurndown);
		const { show } = await open({ ...on, timeEstimatesEnabled: true });
		const ended = within(section() as HTMLElement);
		await ended.findByRole("heading", { name: "Sprint trends" });
		expect(apiMock.getSprintTrends).toHaveBeenCalledWith(7, 1);
		const time = { name: "Estimated time done" };
		expect(ended.getByRole("columnheader", time)).toBeTruthy();
		await show({ ...on, timeEstimatesEnabled: false });
		expect(ended.queryByRole("columnheader", time)).toBeNull();

		await act(
			async () =>
				void fireEvent.click(ended.getByRole("button", { name: /^Sprint 2/ })),
		);
		await act(
			async () =>
				void fireEvent.click(
					ended.getByRole("button", { name: "Burndown of Sprint 2" }),
				),
		);
		expect(apiMock.getSprintBurndown.mock.calls).toEqual([[7, 62]]);
		expect(await ended.findByText(/at the end/)).toBeTruthy();
		expect(
			ended.getByText("No estimates were recorded for this sprint."),
		).toBeTruthy();
	});

	it("shows what it was estimated at, also with estimates off (#410)", async () => {
		const figures = (minutes: number | null, missing = 0) => ({
			minutes,
			missing,
		});
		const task = (id: number, from: object, to: object) => ({
			id,
			key: `CA-${id}`,
			title: "Pay",
			fromStart: true,
			outcome: "completed" as const,
			destination: null,
			estimate: { from, to },
		});
		apiMock.getSprintHistory.mockResolvedValue({
			tasks: [
				task(1, figures(120), figures(210)),
				task(2, figures(0), figures(0)),
				task(3, figures(null, 1), figures(null, 2)),
				task(4, figures(60, 1), figures(null, 2)),
			],
			estimate: { start: figures(180, 2), end: figures(null, 1) },
		});
		await open({ ...on, timeEstimatesEnabled: false });
		await toggle(0);
		const facts = within(section() as HTMLElement);
		expect(facts.getAllByRole("term").map((el) => el.textContent)).toEqual([
			"Planned",
			"Started",
			"Ended",
			"Estimate at the start",
			"Estimate at the end",
		]);
		expect(
			facts
				.getAllByRole("definition")
				.slice(3)
				.map((el) => el.textContent),
		).toEqual(["3h, 2 not fully estimated", "Nothing estimated in 1 task"]);
		expect(
			within(facts.getByRole("list", { name: "Tasks of Sprint 2" }))
				.getAllByRole("listitem")
				.map((el) => el.textContent),
		).toEqual([
			"CA-1PayEstimate 2h; later 3h 30mCompleted",
			"CA-2PayEstimate 0mCompleted",
			"CA-3PayNot estimatedCompleted",
			"CA-4PayEstimate 1h so far, 1 not estimated; later not estimatedCompleted",
		]);
	});

	it("loads the Tasks once, and says when there were none", async () => {
		await open(on);
		await toggle(1);
		expect(screen.getByText("This sprint had no tasks.")).toBeTruthy();
		await toggle(1);
		expect(screen.queryByText("This sprint had no tasks.")).toBeNull();
		await toggle(1);
		expect(apiMock.getSprintHistory.mock.calls).toEqual([[7, 61]]);
	});

	it("tries again after a failure", async () => {
		apiMock.getSprintHistory.mockRejectedValueOnce(new Error("offline"));
		await open(on);
		await toggle(0);
		expect(screen.getByRole("alert").textContent).toContain(
			"Couldn't load this sprint's tasks.",
		);
		await act(async () => {
			fireEvent.click(
				screen.getByRole("button", { name: "Try again to load Sprint 2" }),
			);
		});
		expect(screen.queryByRole("alert")).toBeNull();
		expect(screen.getByText("Refund")).toBeTruthy();
	});

	it("stays readable while planning is off (S8.2)", async () => {
		await open(off);
		expect(screen.queryByRole("heading", { name: "Sprints" })).toBeNull();
		await toggle(0);
		expect(screen.getByText("Refund")).toBeTruthy();
	});

	it("shows nothing for a project without ended sprints (S8.4)", async () => {
		apiMock.listTrackerSprints.mockResolvedValue({ sprints: [] });
		await open(off);
		expect(section()).toBeNull();
		expect(screen.queryByText(/Sprint history/)).toBeNull();
		cleanup();
		apiMock.listTrackerSprints.mockRejectedValue(new Error("offline"));
		await open(off);
		expect(screen.queryByRole("alert")).toBeNull();
	});

	it("shows a sprint that someone else ended", async () => {
		const { show } = await open(on);
		stored[0] = {
			...stored[0],
			state: "ended",
			endedAt: "2026-12-24T12:00:00.000Z",
		};
		await show(on);
		expect(sprintButtons()).toHaveLength(3);
	});

	it("does not take the list from while planning was off for the full one (S8.3)", async () => {
		stored.shift();
		const { show } = await open(off);
		let answer = (_value: object) => {};
		apiMock.listTrackerSprints.mockReturnValueOnce(
			new Promise((resolve) => {
				answer = resolve;
			}),
		);
		await show(on);
		expect(screen.getByText("Loading…")).toBeTruthy();
		expect(screen.queryByText(/No sprints yet/)).toBeNull();
		await act(async () =>
			answer({ sprints: [makeSprint({ id: 63, number: 3 }), ...stored] }),
		);
		expect(screen.getByRole("region", { name: "Sprint 3" })).toBeTruthy();
	});
});

it("folds history by default and counts only ended sprints even with planning off", async () => {
	await open(off);
	const summary = screen.getByText("Sprint history (2)");
	const details = summary.closest("details");
	expect(details?.open).toBe(false);
	fireEvent.click(summary);
	expect(details?.open).toBe(true);
	expect(sprintButtons()).toHaveLength(2);
	fireEvent.click(summary);
	expect(details?.open).toBe(false);
});
