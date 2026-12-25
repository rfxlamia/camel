import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { createRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../api", async () =>
	(await import("../../shared/apiMock.test-support")).apiModuleMock(),
);

import { ApiError } from "../../api";
import { apiMock } from "../../shared/apiMock.test-support";
import type { TrackerProject } from "../../types";
import TrackerProjectPresetDialog from "./TrackerProjectPresetDialog";

const { listTrackerProjects, updateTrackerProjectSettings } = apiMock;

const project: TrackerProject = {
	id: 42,
	name: "Launch",
	startDate: null,
	endDate: null,
	position: 1024,
	version: 3,
	sprintsEnabled: false,
	timeEstimatesEnabled: false,
	canManage: true,
	phases: [],
};

function renderDialog() {
	const props = {
		onSaved: vi.fn(),
		onOpen: vi.fn(),
		onTour: vi.fn(),
		onClose: vi.fn(),
	};
	render(
		<TrackerProjectPresetDialog
			workspaceId={7}
			project={project}
			returnFocusRef={createRef<HTMLButtonElement>()}
			{...props}
		/>,
	);
	return props;
}

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const radio = (name: string | RegExp) =>
	screen.getByRole<HTMLInputElement>("radio", { name });

/** Waits for the first steps, which replace the question after a save. */
async function savedStep(props: ReturnType<typeof renderDialog>) {
	const dialog = await screen.findByRole("dialog", {
		name: "Your project is set up",
	});
	expect(props.onSaved).toHaveBeenCalledTimes(1);
	expect(props.onClose).not.toHaveBeenCalled();
	return dialog;
}

/** A save that stays open until the test settles it. */
function deferSave() {
	let resolve!: (value: TrackerProject) => void;
	updateTrackerProjectSettings.mockReturnValueOnce(
		new Promise((done) => {
			resolve = done;
		}),
	);
	return () => resolve({ ...project, version: 4 });
}

beforeEach(() => {
	listTrackerProjects.mockReset();
	updateTrackerProjectSettings.mockReset();
	updateTrackerProjectSettings.mockResolvedValue({ ...project, version: 4 });
});

afterEach(cleanup);

describe("TrackerProjectPresetDialog", () => {
	it("asks with nothing chosen and focus on the first answer", () => {
		renderDialog();
		expect(
			screen.getByRole("dialog", { name: "How does your team work?" }),
		).toBeTruthy();
		const radios = screen.getAllByRole<HTMLInputElement>("radio");
		expect(radios).toHaveLength(4);
		expect(radios.some((r) => r.checked)).toBe(false);
		expect(document.activeElement).toBe(radios[0]);
		expect((button("Use preset") as HTMLButtonElement).disabled).toBe(true);
	});

	it.each([
		["Work arrives continuously", "Kanban", false],
		["We plan in short cycles", "Scrum", true],
		["We schedule phases", "Waterfall", false],
		["We combine phases and cycles", "Hybrid", true],
	])("recommends a preset for “%s” and saves %s", async (answer, name, sprints) => {
		const props = renderDialog();
		fireEvent.click(radio(answer));
		expect(
			screen.getByText(
				new RegExp(
					`We recommend ${name}\\. .*${sprints ? "turns sprint planning on" : "leaves sprint planning off"} and leaves time estimates off`,
				),
			),
		).toBeTruthy();

		const save = button(`Use ${name}`);
		fireEvent.click(save);
		fireEvent.click(save);
		await savedStep(props);
		expect(props.onSaved).toHaveBeenCalledTimes(1);
		expect(updateTrackerProjectSettings.mock.calls).toEqual([
			[
				7,
				42,
				{ version: 3, sprintsEnabled: sprints, timeEstimatesEnabled: false },
			],
		]);
	});

	it.each([
		["Skip", () => fireEvent.click(button("Skip"))],
		["Close", () => fireEvent.click(button("Close"))],
		[
			"Escape",
			() => fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" }),
		],
	])("%s leaves without saving, also after choosing an answer", (_, leave) => {
		const props = renderDialog();
		fireEvent.click(radio("We plan in short cycles"));
		leave();
		expect(props.onClose).toHaveBeenCalledTimes(1);
		expect(props.onSaved).not.toHaveBeenCalled();
		expect(updateTrackerProjectSettings).not.toHaveBeenCalled();
	});

	it("stays open and keeps the answer while a save runs", async () => {
		const finish = deferSave();
		const props = renderDialog();
		fireEvent.click(radio("We plan in short cycles"));
		fireEvent.click(button("Use Scrum"));

		fireEvent.click(button("Skip"));
		fireEvent.click(button("Close"));
		fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
		fireEvent.click(radio("We schedule phases"));
		expect(props.onClose).not.toHaveBeenCalled();
		expect(radio("We plan in short cycles").checked).toBe(true);
		// Native disabled would drop keyboard focus out of the dialog.
		expect((button("Use Scrum") as HTMLButtonElement).disabled).toBe(false);

		finish();
		await savedStep(props);
	});

	it("reports a failed save, keeps the answer and allows a retry", async () => {
		updateTrackerProjectSettings.mockRejectedValueOnce(new Error("offline"));
		const props = renderDialog();
		fireEvent.click(radio("We combine phases and cycles"));
		fireEvent.click(button("Use Hybrid"));
		expect((await screen.findByRole("alert")).textContent).toContain(
			"Couldn't save",
		);
		expect(props.onClose).not.toHaveBeenCalled();
		expect(radio("We combine phases and cycles").checked).toBe(true);

		fireEvent.click(button("Use Hybrid"));
		await savedStep(props);
		expect(screen.queryByRole("alert")).toBeNull();
	});
});

const box = (name: string) =>
	screen.getByRole<HTMLInputElement>("checkbox", { name });
const SPRINTS = "Sprint planning";
const ESTIMATES = "Time estimates";

describe("TrackerProjectPresetDialog settings", () => {
	it("shows the settings at the preset's values once an answer is chosen", () => {
		renderDialog();
		expect(screen.queryByRole("checkbox")).toBeNull();
		fireEvent.click(radio("We plan in short cycles"));
		expect([box(SPRINTS).checked, box(ESTIMATES).checked]).toEqual([
			true,
			false,
		]);
	});

	it.each([
		["We plan in short cycles", SPRINTS, false, false],
		["Work arrives continuously", ESTIMATES, false, true],
	])("saves a customized “%s” as shown", async (answer, name, sprintsEnabled, timeEstimatesEnabled) => {
		const props = renderDialog();
		fireEvent.click(radio(answer));
		fireEvent.click(box(name));
		fireEvent.click(button("Save settings"));
		await savedStep(props);
		expect(updateTrackerProjectSettings.mock.calls).toEqual([
			[7, 42, { version: 3, sprintsEnabled, timeEstimatesEnabled }],
		]);
	});

	it("offers the preset again when the settings match it, and resets on another answer", () => {
		renderDialog();
		fireEvent.click(radio("We plan in short cycles"));
		fireEvent.click(box(ESTIMATES));
		expect(button("Save settings")).toBeTruthy();
		fireEvent.click(box(ESTIMATES));
		expect(button("Use Scrum")).toBeTruthy();

		fireEvent.click(box(ESTIMATES));
		fireEvent.click(radio("We schedule phases"));
		expect([box(SPRINTS).checked, box(ESTIMATES).checked]).toEqual([
			false,
			false,
		]);
		expect(button("Use Waterfall")).toBeTruthy();
	});

	it("skips after customizing without saving", () => {
		const props = renderDialog();
		fireEvent.click(radio("We schedule phases"));
		fireEvent.click(box(SPRINTS));
		fireEvent.click(button("Skip"));
		expect(props.onClose).toHaveBeenCalledTimes(1);
		expect(updateTrackerProjectSettings).not.toHaveBeenCalled();
	});

	it("ignores the settings while a save runs", async () => {
		const finish = deferSave();
		const props = renderDialog();
		fireEvent.click(radio("We plan in short cycles"));
		fireEvent.click(button("Use Scrum"));
		fireEvent.click(box(SPRINTS));
		expect(box(SPRINTS).checked).toBe(true);
		finish();
		await savedStep(props);
	});
});

describe("TrackerProjectPresetDialog refused saves", () => {
	/** Scrum plus time estimates, saved once and refused with `error`. */
	async function refuse(error: Error) {
		updateTrackerProjectSettings.mockRejectedValueOnce(error);
		const props = renderDialog();
		fireEvent.click(radio("We plan in short cycles"));
		fireEvent.click(box(ESTIMATES));
		fireEvent.click(button("Save settings"));
		const alert = await screen.findByRole("alert");
		return { props, alert };
	}
	const versions = () =>
		updateTrackerProjectSettings.mock.calls.map((call) => call[2].version);

	it.each([
		[
			"a refusal",
			new ApiError("Only managers can.", 403),
			/^Only managers can\.$/,
		],
		["a deleted project", new ApiError("Not found", 404), /no longer exists/],
		[
			"a server error",
			new ApiError("boom", 500),
			/^Couldn't save these settings\. Try again\.$/,
		],
		[
			"a lost connection",
			new TypeError("fetch failed"),
			/Check your connection/,
		],
	])("shows %s, keeps the settings and lets the person skip", async (_, error, text) => {
		const { props, alert } = await refuse(error);
		expect(alert.textContent).toMatch(text);
		expect([box(SPRINTS).checked, box(ESTIMATES).checked]).toEqual([
			true,
			true,
		]);
		expect(props.onSaved).not.toHaveBeenCalled();
		expect(updateTrackerProjectSettings).toHaveBeenCalledTimes(1);
		expect(listTrackerProjects).not.toHaveBeenCalled();
		fireEvent.click(button("Skip"));
		expect(props.onClose).toHaveBeenCalledTimes(1);
		expect(updateTrackerProjectSettings).toHaveBeenCalledTimes(1);
	});

	it("retries a stale save with the project's latest version", async () => {
		let answer!: (projects: TrackerProject[]) => void;
		listTrackerProjects.mockReturnValueOnce(
			new Promise((resolve) => {
				answer = resolve;
			}),
		);
		updateTrackerProjectSettings.mockRejectedValueOnce(
			new ApiError("stale", 409),
		);
		const props = renderDialog();
		fireEvent.click(radio("We plan in short cycles"));
		fireEvent.click(box(ESTIMATES));
		fireEvent.click(button("Save settings"));
		await waitFor(() => expect(listTrackerProjects).toHaveBeenCalledWith(7));

		fireEvent.click(button("Skip"));
		fireEvent.click(box(SPRINTS));
		expect(props.onClose).not.toHaveBeenCalled();
		expect(box(SPRINTS).checked).toBe(true);

		answer([
			{ ...project, id: 41, version: 90 },
			{ ...project, version: 8 },
		]);
		expect((await screen.findByRole("alert")).textContent).toMatch(
			/Someone else updated this project first/,
		);
		expect(versions()).toEqual([3]);

		fireEvent.click(button("Save settings"));
		await savedStep(props);
		expect(updateTrackerProjectSettings.mock.calls[1]).toEqual([
			7,
			42,
			{ version: 8, sprintsEnabled: true, timeEstimatesEnabled: true },
		]);
	});

	it("says so when the project is gone after a stale save", async () => {
		listTrackerProjects.mockResolvedValueOnce([
			{ ...project, id: 41, version: 90 },
		]);
		const { alert } = await refuse(new ApiError("stale", 409));
		expect(alert.textContent).toMatch(/no longer exists/);
	});

	it("can still be retried when loading the latest version fails", async () => {
		listTrackerProjects.mockRejectedValueOnce(new Error("offline"));
		const { props } = await refuse(new ApiError("stale", 409));
		fireEvent.click(button("Save settings"));
		await savedStep(props);
		expect(versions()).toEqual([3, 3]);
	});
});

describe("TrackerProjectPresetDialog first steps", () => {
	async function save(answer: string, customize?: string) {
		const props = renderDialog();
		fireEvent.click(radio(answer));
		if (customize) fireEvent.click(box(customize));
		fireEvent.click(button(/^(Use|Save)/));
		await savedStep(props);
		return props;
	}
	const steps = () =>
		screen.getAllByRole("listitem").map((item) => item.textContent);
	const FIRST_SPRINT =
		"Create your first sprint on Planning and move tasks into it.";
	const SCRUM_STEPS = [
		"Add your tasks to the Board and put the most important ones at the top.",
		FIRST_SPRINT,
	];

	it.each([
		[
			"Work arrives continuously",
			"Kanban",
			[
				"Add tasks to the Board and pull the next one when you have room.",
				"Review the WIP limits on your columns.",
			],
		],
		["We plan in short cycles", "Scrum", SCRUM_STEPS],
		[
			"We schedule phases",
			"Waterfall",
			[
				"Add your phases in the List and give them dates.",
				"Add one-day phases on the Timeline for key dates and check the schedule.",
			],
		],
		[
			"We combine phases and cycles",
			"Hybrid",
			[
				"Add your phases in the List and check them on the Timeline.",
				FIRST_SPRINT,
			],
		],
	])("suggests first steps for “%s”", async (answer, name, expected) => {
		await save(answer);
		expect(steps()).toEqual(expected);
		// Tools that do not exist yet.
		expect(steps().join(" ")).not.toMatch(/estimate|backlog|dependenc/i);
		expect(screen.queryByRole("radio")).toBeNull();
		expect(screen.queryByRole("checkbox")).toBeNull();
		expect(screen.queryByText(/still being built/)).toBeNull();

		// The focused button describes what changed for screen readers.
		const open = button("Open project");
		expect(document.activeElement).toBe(open);
		const described = document.getElementById(
			open.getAttribute("aria-describedby") ?? "",
		);
		expect(described?.textContent).toContain(name);
		for (const step of expected) {
			expect(described?.textContent).toContain(step);
		}
	});

	it("follows the chosen answer when the settings were customized", async () => {
		await save("We plan in short cycles", ESTIMATES);
		expect(steps()).toEqual(SCRUM_STEPS);
	});

	it.each([
		["We plan in short cycles", "Give the tasks for this cycle"],
		["We combine phases and cycles", "Move the tasks for this cycle"],
	])("names no sprint for “%s” with sprint planning off", async (answer, step) => {
		await save(answer, SPRINTS);
		expect(steps()[1]).toContain(step);
		expect(steps().join(" ")).not.toMatch(/sprint/i);
	});

	it("says where to change both settings, and nothing about estimates to come", () => {
		renderDialog();
		const text = screen.getByRole("dialog").textContent;
		expect(text).toContain("You can change both in Project settings.");
		expect(text).not.toMatch(/still being built|only saves/i);
	});

	it.each([
		["Done", () => fireEvent.click(button("Done"))],
		["Close", () => fireEvent.click(button("Close"))],
		[
			"Escape",
			() => fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" }),
		],
	])("%s closes the first steps", async (_, leave) => {
		const props = await save("We schedule phases");
		leave();
		expect(props.onClose).toHaveBeenCalledTimes(1);
		expect(props.onOpen).not.toHaveBeenCalled();
	});

	it("offers the tour only here, and only as a choice", async () => {
		const props = renderDialog();
		fireEvent.click(radio("We schedule phases"));
		expect(screen.queryByRole("button", { name: /tour/ })).toBeNull();
		fireEvent.click(button("Use Waterfall"));
		await savedStep(props);
		expect(props.onTour).not.toHaveBeenCalled();
		fireEvent.click(button("Take the tour"));
		expect(props.onTour).toHaveBeenCalledTimes(1);
		expect(props.onOpen).not.toHaveBeenCalled();
		expect(updateTrackerProjectSettings).toHaveBeenCalledTimes(1);
	});

	it("opens the project", async () => {
		const props = await save("We schedule phases");
		fireEvent.click(button("Open project"));
		expect(props.onOpen).toHaveBeenCalledTimes(1);
	});
});
