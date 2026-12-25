import {
	cleanup,
	fireEvent,
	render,
	screen,
	within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../api";
import { apiMock } from "../../shared/apiMock.test-support";
import { formatDueRange } from "../../shared/boardViewUtils";
import {
	makeProject,
	makeWorkItem,
} from "../../shared/trackerFixtures.test-support";
import { rollup } from "../../shared/trackerRollup";
import { ProjectOverview } from "./ProjectOverview";
import type { TrackerItemAssignee, TrackerProject } from "./trackerTypes";

vi.mock("../../api", async () =>
	(await import("../../shared/apiMock.test-support")).apiModuleMock(),
);

const status = (
	id: number,
	category: "backlog" | "started" | "completed" | "canceled",
) => ({
	id,
	kind: "status" as const,
	name: category,
	position: id,
	colour: "oklch(0.7 0.1 200)",
	category,
});

const person = (id: number, displayName: string): TrackerItemAssignee => ({
	id,
	username: `user-${id}`,
	displayName,
});

const project = (overrides: Partial<TrackerProject> = {}) =>
	makeProject({ id: 1, startDate: null, endDate: null, ...overrides });

const item = (
	id: number,
	category: "backlog" | "started" | "completed" | "canceled",
	assignees: TrackerItemAssignee[] = [],
) => makeWorkItem({ id, status: status(id, category), assignees });

const callbacks = {
	onSaved: vi.fn(),
	onReload: vi.fn(async () => undefined),
	onRefusal: vi.fn(async () => false),
	showToast: vi.fn(),
};

function element(
	overrides: Partial<TrackerProject> = {},
	items = [item(1, "started")],
	workspaceId: number | null = 7,
) {
	return (
		<ProjectOverview
			project={project({ canManage: false, ...overrides })}
			items={items}
			workspaceId={workspaceId}
			onSaved={callbacks.onSaved}
			onReload={callbacks.onReload}
			onRefusal={callbacks.onRefusal}
			showToast={callbacks.showToast}
		/>
	);
}

function show(
	overrides: Partial<TrackerProject> = {},
	items = [item(1, "started")],
	workspaceId: number | null = 7,
) {
	return render(element(overrides, items, workspaceId));
}

function descriptionBox() {
	return screen.getByRole("textbox", {
		name: "Description",
	}) as HTMLTextAreaElement;
}

afterEach(() => {
	cleanup();
	callbacks.onSaved.mockReset();
	callbacks.onReload.mockReset();
	callbacks.onReload.mockImplementation(async () => undefined);
	callbacks.onRefusal.mockReset();
	callbacks.onRefusal.mockImplementation(async () => false);
	callbacks.showToast.mockReset();
	apiMock.updateTrackerProject.mockReset();
});

describe("ProjectOverview", () => {
	it("omits dates when both are null", () => {
		show();
		expect(screen.queryByRole("region", { name: "Dates" })).toBeNull();
	});

	it("shows a start date without an empty end", () => {
		show({ startDate: "2026-06-21" });
		const dates = screen.getByRole("region", { name: "Dates" });
		expect(dates.textContent).toBe(formatDueRange("2026-06-21", null));
		expect(dates.textContent).not.toContain("–");
	});

	it("shows an end date without an empty start", () => {
		show({ endDate: "2026-12-08" });
		const dates = screen.getByRole("region", { name: "Dates" });
		expect(dates.textContent).toBe(formatDueRange(null, "2026-12-08"));
		expect(dates.textContent).not.toContain("–");
	});

	it("shows both dates", () => {
		show({ startDate: "2026-12-08", endDate: "2026-12-10" });
		expect(screen.getByRole("region", { name: "Dates" }).textContent).toBe(
			formatDueRange("2026-12-08", "2026-12-10"),
		);
	});

	it("lists project managers by display name", () => {
		show({
			managers: [
				{ userId: 1, username: "ada", displayName: "Ada" },
				{ userId: 2, username: "budi", displayName: "Budi" },
			],
		});
		const managers = within(
			screen.getByRole("region", { name: "Project managers" }),
		);
		expect(
			managers.getAllByRole("listitem").map((row) => row.textContent),
		).toEqual(["Ada", "Budi"]);
	});

	it("says when the project has no manager", () => {
		show();
		expect(screen.getByText("No project manager yet.")).toBeTruthy();
		cleanup();
		show({ managers: [] });
		expect(screen.getByText("No project manager yet.")).toBeTruthy();
	});

	it("lists each assignee once, even when two share a display name", () => {
		show({}, [
			item(1, "started", [person(1, "Ada"), person(2, "Ada")]),
			item(2, "started", [person(1, "Ada"), person(3, "Budi")]),
		]);
		const assignees = within(screen.getByRole("region", { name: "Assignees" }));
		expect(
			assignees.getAllByRole("listitem").map((row) => row.textContent),
		).toEqual(["Ada", "Ada", "Budi"]);
	});

	it("says when nobody is assigned", () => {
		show({}, [item(1, "started", [])]);
		expect(screen.getByText("No one is assigned yet.")).toBeTruthy();
	});

	it("shows a description and keeps its line breaks", () => {
		show({ description: "Ship it\nsoon" });
		const text = screen.getByText(/Ship it/);
		expect(text.textContent).toBe("Ship it\nsoon");
		expect(text.className).toContain("whitespace-pre-wrap");
	});

	it("says when the description is empty or absent", () => {
		show({ description: "" });
		expect(screen.getByText("No description yet.")).toBeTruthy();
		cleanup();
		show();
		expect(screen.getByText("No description yet.")).toBeTruthy();
	});

	it("shows the no-tasks result", () => {
		show({}, []);
		expect(screen.getByText("No tasks")).toBeTruthy();
		expect(screen.queryByRole("progressbar")).toBeNull();
	});

	it("shows the no-active-work result", () => {
		show({}, [item(1, "canceled")]);
		expect(screen.getByText("No active work")).toBeTruthy();
	});

	it("draws rollup progress and does not count a second way", () => {
		const items = [item(1, "completed"), item(2, "started")];
		show({}, items);
		const result = rollup(items);
		if (result.kind !== "percent") throw new Error("expected a percent");
		expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe(
			String(Math.round(result.ratio * 100)),
		);
	});

	it("hides the editor from a member and when canManage is absent", () => {
		show({ canManage: false, description: "Ship it" });
		expect(screen.queryByRole("textbox", { name: "Description" })).toBeNull();
		expect(screen.getByText("Ship it")).toBeTruthy();
		cleanup();
		show({ canManage: undefined, description: "" });
		expect(screen.queryByRole("textbox", { name: "Description" })).toBeNull();
		expect(screen.getByText("No description yet.")).toBeTruthy();
	});

	it("gives a manager an empty description box instead of the empty state", () => {
		show({ canManage: true });
		expect(descriptionBox().value).toBe("");
		expect(screen.queryByText("No description yet.")).toBeNull();
		expect(screen.queryByText("Ship it")).toBeNull();
	});

	it("saves the description with the current name and version", async () => {
		const saved = project({
			canManage: true,
			description: "hi",
			version: 2,
		});
		apiMock.updateTrackerProject.mockResolvedValue(saved);
		const view = show({ canManage: true, description: "" });
		fireEvent.change(descriptionBox(), { target: { value: "  hi  " } });
		fireEvent.click(screen.getByRole("button", { name: "Save description" }));
		expect(apiMock.updateTrackerProject).toHaveBeenCalledWith(7, 1, {
			name: "Project",
			version: 1,
			description: "  hi  ",
		});
		await vi.waitFor(() => {
			expect(descriptionBox().value).toBe("hi");
		});
		expect(callbacks.onSaved).toHaveBeenCalledWith(saved);
		view.rerender(
			element({ canManage: true, description: "Later", version: 3 }),
		);
		expect(descriptionBox().value).toBe("Later");
	});

	it("sends an empty description when the box is cleared", async () => {
		apiMock.updateTrackerProject.mockResolvedValue(
			project({ canManage: true, description: "", version: 2 }),
		);
		show({ canManage: true, description: "Keep" });
		fireEvent.change(descriptionBox(), { target: { value: "" } });
		fireEvent.click(screen.getByRole("button", { name: "Save description" }));
		expect(apiMock.updateTrackerProject).toHaveBeenCalledWith(7, 1, {
			name: "Project",
			version: 1,
			description: "",
		});
	});

	it("leaves the typed text when the save is rejected", async () => {
		apiMock.updateTrackerProject.mockRejectedValue(new Error("offline"));
		show({ canManage: true, description: "Keep" });
		fireEvent.change(descriptionBox(), { target: { value: "Mine" } });
		fireEvent.click(screen.getByRole("button", { name: "Save description" }));
		await vi.waitFor(() => {
			expect(callbacks.showToast).toHaveBeenCalledWith(
				"Couldn't save the description. Check your connection and try again.",
				"error",
			);
		});
		expect(callbacks.onSaved).not.toHaveBeenCalled();
		expect(descriptionBox().value).toBe("Mine");
	});

	it("does not save without a workspace", () => {
		show({ canManage: true, description: "Keep" }, [item(1, "started")], null);
		fireEvent.change(descriptionBox(), { target: { value: "Next" } });
		fireEvent.click(screen.getByRole("button", { name: "Save description" }));
		expect(apiMock.updateTrackerProject).not.toHaveBeenCalled();
	});

	it("keeps a dirty draft when a stale save reloads another description", async () => {
		apiMock.updateTrackerProject.mockRejectedValue(
			new ApiError("conflict", 409, "version_conflict"),
		);
		const view = show({ canManage: true, description: "Hello" });
		fireEvent.change(descriptionBox(), { target: { value: "Mine" } });
		fireEvent.click(screen.getByRole("button", { name: "Save description" }));
		await vi.waitFor(() => {
			expect(callbacks.showToast).toHaveBeenCalledWith(
				"Someone else updated this project first — refreshed.",
				"warning",
			);
		});
		expect(callbacks.onReload).toHaveBeenCalled();
		expect(callbacks.onSaved).not.toHaveBeenCalled();
		view.rerender(
			element({ canManage: true, description: "Theirs", version: 2 }),
		);
		expect(descriptionBox().value).toBe("Mine");
	});

	it("shows a refusal through onRefusal", async () => {
		callbacks.onRefusal.mockResolvedValue(true);
		apiMock.updateTrackerProject.mockRejectedValue(
			new ApiError("no", 403, "forbidden"),
		);
		show({ canManage: true, description: "Keep" });
		fireEvent.click(screen.getByRole("button", { name: "Save description" }));
		await vi.waitFor(() => {
			expect(callbacks.onRefusal).toHaveBeenCalled();
		});
		expect(callbacks.showToast).not.toHaveBeenCalled();
		expect(callbacks.onSaved).not.toHaveBeenCalled();
	});

	it("shows the server message when the description is too long", async () => {
		apiMock.updateTrackerProject.mockRejectedValue(
			new ApiError("description must be 10000 characters or less", 400),
		);
		show({ canManage: true, description: "Keep" });
		fireEvent.change(descriptionBox(), { target: { value: "Way too long" } });
		fireEvent.click(screen.getByRole("button", { name: "Save description" }));
		await vi.waitFor(() => {
			expect(callbacks.showToast).toHaveBeenCalledWith(
				"description must be 10000 characters or less",
				"error",
			);
		});
		expect(descriptionBox().value).toBe("Way too long");
		expect(callbacks.onSaved).not.toHaveBeenCalled();
	});

	it("ignores a second click while the first save is in flight", () => {
		apiMock.updateTrackerProject.mockReturnValue(new Promise(() => {}));
		show({ canManage: true, description: "Keep" });
		const save = screen.getByRole("button", { name: "Save description" });
		fireEvent.click(save);
		fireEvent.click(save);
		expect(apiMock.updateTrackerProject).toHaveBeenCalledTimes(1);
	});

	it("does not apply a late save onto the project now on screen", async () => {
		let resolveSave: (value: TrackerProject) => void = () => {};
		apiMock.updateTrackerProject.mockImplementation(
			() =>
				new Promise((resolve) => {
					resolveSave = resolve;
				}),
		);
		const view = show({ canManage: true, description: "Old" });
		fireEvent.change(descriptionBox(), { target: { value: "Typed" } });
		fireEvent.click(screen.getByRole("button", { name: "Save description" }));
		view.rerender(element({ id: 2, canManage: true, description: "Other" }));
		resolveSave(
			project({ id: 1, canManage: true, description: "Typed", version: 2 }),
		);
		await vi.waitFor(() => {
			expect(callbacks.onSaved).toHaveBeenCalled();
		});
		expect(descriptionBox().value).toBe("Other");
	});

	it("keeps typing that happened while the save was in flight", async () => {
		let resolveSave: (value: TrackerProject) => void = () => {};
		apiMock.updateTrackerProject.mockImplementation(
			() =>
				new Promise((resolve) => {
					resolveSave = resolve;
				}),
		);
		show({ canManage: true, description: "Hello" });
		fireEvent.change(descriptionBox(), { target: { value: "Hello!" } });
		fireEvent.click(screen.getByRole("button", { name: "Save description" }));
		fireEvent.change(descriptionBox(), { target: { value: "Hello!!" } });
		resolveSave(
			project({ id: 1, canManage: true, description: "Hello!", version: 2 }),
		);
		await vi.waitFor(() => {
			expect(callbacks.onSaved).toHaveBeenCalled();
		});
		expect(descriptionBox().value).toBe("Hello!!");
	});

	it("follows a new description when the box was not edited", () => {
		const view = show({ canManage: true, description: "Hello" });
		view.rerender(element({ canManage: true, description: "There" }));
		expect(descriptionBox().value).toBe("There");
	});
});
