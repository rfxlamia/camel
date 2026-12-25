import {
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
import type { TrackerProject } from "./trackerTypes";

const listTrackerBaselines = vi.fn();
const saveTrackerBaseline = vi.fn();
vi.mock("../../api", async () => ({
	ApiError: (await import("../../shared/apiRequest")).ApiError,
	api: {
		listTrackerBaselines: (...a: unknown[]) => listTrackerBaselines(...a),
		saveTrackerBaseline: (...a: unknown[]) => saveTrackerBaseline(...a),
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

function view(p: TrackerProject = project) {
	return <TrackerBaselines workspaceId={7} project={p} onReload={onReload} />;
}
const select = () => screen.findByRole("combobox", { name: "Compare with" });
const options = async () =>
	within(await select())
		.getAllByRole("option")
		.map((o) => o.textContent);

function openDialog() {
	fireEvent.click(screen.getByRole("button", { name: "Save baseline" }));
	const dialog = screen.getByRole("dialog", { name: "Save baseline" });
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
		expect(screen.queryByRole("button", { name: "Save baseline" })).toBeNull();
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
		expect(screen.queryByRole("button", { name: "Save baseline" })).toBeNull();
	});

	it("says when the baselines cannot be loaded", async () => {
		listTrackerBaselines.mockRejectedValue(new ApiError("boom", 500));
		render(view());
		expect((await screen.findByRole("alert")).textContent).toBe(
			"Couldn't load baselines.",
		);
	});
});
