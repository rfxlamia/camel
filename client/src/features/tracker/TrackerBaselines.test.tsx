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
import { savedOn, TrackerBaselines } from "./TrackerBaselines";
import type { TrackerProject, WorkItem } from "./trackerTypes";

const listTrackerBaselines = vi.fn();
const saveTrackerBaseline = vi.fn();
const getTrackerBaseline = vi.fn();
vi.mock("../../api", async () => ({
	ApiError: (await import("../../shared/apiRequest")).ApiError,
	api: {
		listTrackerBaselines: (...a: unknown[]) => listTrackerBaselines(...a),
		saveTrackerBaseline: (...a: unknown[]) => saveTrackerBaseline(...a),
		getTrackerBaseline: (...a: unknown[]) => getTrackerBaseline(...a),
	},
}));

const project = {
	id: 3,
	canManage: true,
	phases: [],
} as unknown as TrackerProject;
const onReload = vi.fn();

const baseline = (id: number, name: string) => ({
	id,
	name,
	createdAt: `2026-12-0${id}T10:00:00.000Z`,
	savedBy: "Jane",
});
const option = (id: number, name: string) =>
	`${name} (saved ${savedOn(baseline(id, name).createdAt)})`;

function view(p: TrackerProject = project, items: WorkItem[] = []) {
	return (
		<TrackerBaselines
			workspaceId={7}
			project={p}
			itemsByPhase={new Map([[null, items]])}
			onReload={onReload}
		/>
	);
}
const select = async () => {
	const menu = await screen.findByRole("button", { name: "Timeline options" });
	if (menu.getAttribute("aria-expanded") === "false") fireEvent.click(menu);
	return screen.findByRole("combobox", { name: "Compare with" });
};
const options = async () =>
	within(await select())
		.getAllByRole("option")
		.map((o) => o.textContent);

function openDialog() {
	fireEvent.click(screen.getByRole("button", { name: "Timeline options" }));
	fireEvent.click(
		screen.getByRole("button", { name: "Save schedule snapshot" }),
	);
	const dialog = screen.getByRole("dialog", { name: "Save schedule snapshot" });
	return {
		dialog,
		name: within(dialog).getByLabelText("Name"),
		submit: within(dialog).getByRole("button", { name: "Save" }),
	};
}

function fill(value: string) {
	const form = openDialog();
	fireEvent.change(form.name, { target: { value } });
	return form;
}

beforeEach(() => {
	vi.clearAllMocks();
	listTrackerBaselines.mockResolvedValue({ baselines: [] });
	HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
		this.open = true;
	};
});
afterEach(cleanup);

describe("TrackerBaselines (#412)", () => {
	it("lists every baseline with its saved date, newest first, none chosen", async () => {
		listTrackerBaselines.mockResolvedValue({
			baselines: [baseline(1, "Kickoff"), baseline(2, "Replan")],
		});
		render(view());
		expect(await options()).toEqual([
			"No comparison",
			option(2, "Replan"),
			option(1, "Kickoff"),
		]);
		expect(((await select()) as HTMLSelectElement).value).toBe("");
		expect(listTrackerBaselines).toHaveBeenCalledWith(7, 3);
	});

	it("shows no picker without baselines", async () => {
		render(view());
		await waitFor(() => expect(listTrackerBaselines).toHaveBeenCalled());
		expect(screen.queryByRole("combobox")).toBeNull();
	});

	it("lets a member compare but not save", async () => {
		listTrackerBaselines.mockResolvedValue({
			baselines: [baseline(1, "Kickoff")],
		});
		render(view({ ...project, canManage: false }));
		expect(await select()).toBeTruthy();
		expect(
			screen.queryByRole("button", { name: "Save schedule snapshot" }),
		).toBeNull();
	});

	it("saves the trimmed name and lists it", async () => {
		saveTrackerBaseline.mockResolvedValue(baseline(1, "Kickoff"));
		render(view());
		listTrackerBaselines.mockResolvedValue({
			baselines: [baseline(1, "Kickoff")],
		});
		fireEvent.click(fill("  Kickoff ").submit);
		expect(await options()).toContain(option(1, "Kickoff"));
		expect(saveTrackerBaseline).toHaveBeenCalledWith(7, 3, "Kickoff");
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	});

	it("asks for a name and sends nothing without one", () => {
		render(view());
		const form = fill("   ");
		fireEvent.click(form.submit);
		expect(
			within(form.dialog).getByText("Enter a name for this baseline."),
		).toBeTruthy();
		expect(document.activeElement).toBe(form.name);
		expect(saveTrackerBaseline).not.toHaveBeenCalled();
	});

	it("sends one request for a double submit", () => {
		saveTrackerBaseline.mockReturnValue(new Promise(() => {}));
		render(view());
		const { submit } = fill("Kickoff");
		fireEvent.click(submit);
		fireEvent.click(submit);
		expect(saveTrackerBaseline).toHaveBeenCalledTimes(1);
	});

	it.each([
		[
			new ApiError(
				"A baseline with this name already exists.",
				409,
				"name_taken",
			),
			"A baseline with this name already exists.",
		],
		[new ApiError("boom", 500), "Couldn't save the baseline. Try again."],
	])("keeps the dialog open and says why: %s", async (error, message) => {
		saveTrackerBaseline.mockRejectedValue(error);
		render(view());
		const form = fill("Kickoff");
		fireEvent.click(form.submit);
		expect((await within(form.dialog).findByRole("alert")).textContent).toBe(
			message,
		);
		expect(onReload).not.toHaveBeenCalled();
	});

	it("reloads the project after a 403 and keeps the reason on screen", async () => {
		const reason =
			"Only Owners, Admins and this project's managers can save baselines.";
		saveTrackerBaseline.mockRejectedValue(new ApiError(reason, 403));
		const { rerender } = render(view());
		fireEvent.click(fill("Kickoff").submit);
		await waitFor(() => expect(onReload).toHaveBeenCalled());
		rerender(view({ ...project, canManage: false }));
		expect(screen.getByRole("dialog").textContent).toContain(reason);
		expect(
			screen.queryByRole("button", { name: "Save schedule snapshot" }),
		).toBeNull();
	});

	it("says when the baselines cannot be loaded", async () => {
		listTrackerBaselines.mockRejectedValue(new ApiError("boom", 500));
		render(view());
		expect((await screen.findByRole("alert")).textContent).toBe(
			"Couldn't load baselines.",
		);
	});
});

describe("comparing with a baseline (#412)", () => {
	const item = (id: number, startDate: string, endDate: string) =>
		({
			id,
			key: `BL-${id}`,
			title: `Task ${id}`,
			source: "tracker",
			phaseId: null,
			startDate,
			endDate,
			status: { category: "started" },
		}) as unknown as WorkItem;
	const saved = (id: number, startDate: string, endDate: string) => ({
		id,
		key: `BL-${id}`,
		title: `Task ${id}`,
		phaseId: null,
		startDate,
		endDate,
		canceled: false,
	});
	const detail = (id: number, name: string, tasks: unknown[]) => ({
		...baseline(id, name),
		phases: [],
		tasks,
	});

	beforeEach(() => {
		listTrackerBaselines.mockResolvedValue({
			baselines: [baseline(1, "Kickoff"), baseline(2, "Replan")],
		});
		getTrackerBaseline.mockImplementation(async (_w, _p, id) =>
			id === 1
				? detail(1, "Kickoff", [
						saved(1, "2026-12-01", "2026-12-05"),
						saved(2, "2026-12-30", "2027-01-02"),
					])
				: detail(2, "Replan", [saved(1, "2026-12-04", "2026-12-08")]),
		);
	});

	const choose = async (value: string) =>
		fireEvent.change(await select(), { target: { value } });
	const section = (name: string) =>
		screen.findByRole("heading", { name: `Changes since ${name}` });
	const cells = (table: string, row: RegExp) =>
		within(
			within(screen.getByRole("table", { name: table })).getByRole("row", {
				name: row,
			}),
		)
			.getAllByRole("cell")
			.map((cell) => cell.textContent);
	const items = [
		item(1, "2026-12-04", "2026-12-04"),
		item(3, "2026-12-07", "2026-12-09"),
	];

	it("shows nothing until a baseline is chosen, and nothing again after", async () => {
		render(view(project, items));
		await select();
		expect(screen.queryByRole("table")).toBeNull();
		expect(getTrackerBaseline).not.toHaveBeenCalled();
		await choose("1");
		expect(await section("Kickoff")).toBeTruthy();
		expect(getTrackerBaseline).toHaveBeenCalledWith(7, 3, 1);
		await choose("");
		expect(screen.queryByRole("table")).toBeNull();
		expect(screen.queryByRole("heading")).toBeNull();
	});

	it("shows planned and current dates with the difference in days", async () => {
		render(view(project, items));
		await choose("1");
		await section("Kickoff");
		expect(cells("Changed", /BL-1/)).toEqual([
			"Dec 1, 2026",
			"Dec 4, 2026",
			"3 days later",
			"Dec 5, 2026",
			"Dec 4, 2026",
			"1 day earlier",
		]);
		expect(cells("Added", /BL-3/)).toEqual([
			"—",
			"Dec 7, 2026",
			"—",
			"—",
			"Dec 9, 2026",
			"—",
		]);
		expect(cells("Removed", /BL-2/)).toEqual([
			"Dec 30, 2026",
			"—",
			"—",
			"Jan 2, 2027",
			"—",
			"—",
		]);
	});

	it("follows the Tasks as they change", async () => {
		const { rerender } = render(view(project, items));
		await choose("2");
		await section("Replan");
		expect(cells("Changed", /BL-1/)[2]).toBe("No change");
		rerender(view(project, [item(1, "2026-12-04", "2026-12-08")]));
		expect(screen.queryByRole("table")).toBeNull();
		expect(
			screen.getByText("Nothing has changed since this baseline."),
		).toBeTruthy();
	});

	it("never shows one baseline's rows under another's name", async () => {
		render(view(project, items));
		await choose("1");
		await section("Kickoff");
		let answer: (value: unknown) => void = () => {};
		getTrackerBaseline.mockReturnValue(
			new Promise((resolve) => {
				answer = resolve;
			}),
		);
		await choose("2");
		expect(screen.queryByRole("table")).toBeNull();
		expect(screen.queryByText(/Nothing has changed/)).toBeNull();
		expect(screen.getByRole("status").textContent).toBe("Loading baseline…");
		answer(detail(2, "Replan", []));
		expect(await section("Replan")).toBeTruthy();
	});

	it("ignores a late answer for an earlier choice", async () => {
		let answerFirst: (value: unknown) => void = () => {};
		getTrackerBaseline.mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					answerFirst = resolve;
				}),
		);
		render(view(project, items));
		await choose("1");
		await choose("2");
		await section("Replan");
		await act(async () => answerFirst(detail(1, "Kickoff", [])));
		expect(
			screen.getByRole("heading", { name: "Changes since Replan" }),
		).toBeTruthy();
	});

	it("says when a baseline cannot be loaded, and tries again", async () => {
		getTrackerBaseline.mockRejectedValueOnce(new ApiError("boom", 500));
		render(view(project, items));
		await choose("2");
		const alert = await screen.findByRole("alert");
		expect(alert.textContent).toContain("Couldn't load this baseline.");
		fireEvent.click(within(alert).getByRole("button", { name: "Try again" }));
		expect(await section("Replan")).toBeTruthy();
	});
});
