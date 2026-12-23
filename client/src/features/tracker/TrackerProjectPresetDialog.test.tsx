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

import { apiMock } from "../../shared/apiMock.test-support";
import type { TrackerProject } from "../../types";
import TrackerProjectPresetDialog from "./TrackerProjectPresetDialog";

const { updateTrackerProjectSettings } = apiMock;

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
	const props = { onSaved: vi.fn(), onClose: vi.fn() };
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
					`We recommend ${name}\\. .*${sprints ? "turns sprint planning on" : "leaves sprint planning off"}`,
				),
			),
		).toBeTruthy();

		const save = button(`Use ${name}`);
		fireEvent.click(save);
		fireEvent.click(save);
		await waitFor(() => expect(props.onClose).toHaveBeenCalledTimes(1));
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
		await waitFor(() => expect(props.onClose).toHaveBeenCalledTimes(1));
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
		await waitFor(() => expect(props.onClose).toHaveBeenCalledTimes(1));
		expect(screen.queryByRole("alert")).toBeNull();
	});
});
