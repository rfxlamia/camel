import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const loaders = vi.hoisted(() => ({
	getWorkspaceMembers: vi.fn(),
	listTrackerVocabularies: vi.fn(),
	listTrackerProjects: vi.fn(),
}));

vi.mock("../../api", () => ({ api: loaders }));

import { createRef, useState } from "react";
import {
	TaskMetadataCatalogProvider,
	useTaskMetadataCatalogs,
} from "../../shared/TaskMetadataCatalogProvider";
import { BoardFilterControls } from "./BoardFilterControls";
import { type BoardCardFilters, EMPTY_BOARD_FILTERS } from "./boardCardFilters";
import type { BoardFilterOption } from "./useBoardFilterOptions";

const project = (id: number, name: string) => ({
	id,
	name,
	startDate: null,
	endDate: null,
	position: id,
	version: 1,
	phases: [],
});

beforeEach(() => {
	loaders.getWorkspaceMembers.mockResolvedValue({
		members: [
			{ userId: 4, username: "ana", displayName: "Ana", role: "member" },
		],
	});
	loaders.listTrackerVocabularies.mockImplementation(
		(_workspaceId: number, kind: string) =>
			Promise.resolve(
				kind === "label"
					? [{ id: 20, kind: "label", name: "Bug", position: 1, colour: "" }]
					: [],
			),
	);
	loaders.listTrackerProjects.mockResolvedValue([project(9, "Web")]);
});

afterEach(cleanup);

let retryCatalog: ReturnType<typeof useTaskMetadataCatalogs>["retry"];
function CatalogRetry() {
	retryCatalog = useTaskMetadataCatalogs().retry;
	return null;
}

/** Inside a focusable <main>, as on the page: a press on text lands there. */
async function renderControls(
	filters: BoardCardFilters = EMPTY_BOARD_FILTERS,
	sprints?: BoardFilterOption[],
) {
	const onChange = vi.fn();
	const triggerRef = createRef<HTMLButtonElement>();
	const tree = (shownSprints?: BoardFilterOption[]) => (
		<main tabIndex={-1}>
			<TaskMetadataCatalogProvider workspaceId={7}>
				<CatalogRetry />
				<BoardFilterControls
					filters={filters}
					onChange={onChange}
					triggerRef={triggerRef}
					sprints={shownSprints}
				/>
				<button type="button">Outside</button>
			</TaskMetadataCatalogProvider>
		</main>
	);
	const view = render(tree(sprints));
	await act(async () => {});
	return {
		onChange,
		triggerRef,
		showSprints: (next: BoardFilterOption[]) => view.rerender(tree(next)),
	};
}

/** The project list changed elsewhere and loads again, as a live event does. */
async function reloadProjects(projects: ReturnType<typeof project>[]) {
	loaders.listTrackerProjects.mockResolvedValue(projects);
	await act(async () => retryCatalog("project", { silent: true }));
}

function Stateful({ initial }: { initial: BoardCardFilters }) {
	const [filters, setFilters] = useState(initial);
	return (
		<BoardFilterControls
			filters={filters}
			onChange={setFilters}
			triggerRef={createRef<HTMLButtonElement>()}
		/>
	);
}

async function renderStateful(initial: BoardCardFilters) {
	await act(async () => {
		render(
			<TaskMetadataCatalogProvider workspaceId={7}>
				<Stateful initial={initial} />
			</TaskMetadataCatalogProvider>,
		);
	});
}

function groupNamed(name: string) {
	return within(screen.getByRole("group", { name: "Filter cards" })).getByRole(
		"group",
		{ name },
	);
}

function chip(group: string, name: string) {
	return within(groupNamed(group)).getByRole("button", { name });
}

async function openPanel() {
	const trigger = screen.getByRole("button", { name: /^Filters/ });
	if (trigger.getAttribute("aria-expanded") !== "true") {
		await act(async () => {
			fireEvent.click(trigger);
		});
	}
	return screen.getByRole("group", { name: "Filter cards" });
}

async function nextFrame() {
	await act(
		() =>
			new Promise<void>((resolve) => requestAnimationFrame(() => resolve())),
	);
}

describe("BoardFilterControls", () => {
	it("offers the workspace's labels, members and projects as chips", async () => {
		await renderControls();
		await openPanel();

		expect(chip("Label", "Bug").getAttribute("aria-pressed")).toBe("false");
		expect(chip("Assignee", "Ana")).toBeTruthy();
		expect(chip("Project", "Web")).toBeTruthy();
	});

	it("reports each change merged into the current filters", async () => {
		const { onChange } = await renderControls({
			...EMPTY_BOARD_FILTERS,
			projectId: 9,
		});
		await openPanel();

		fireEvent.click(chip("Label", "Bug"));
		expect(onChange).toHaveBeenLastCalledWith({
			...EMPTY_BOARD_FILTERS,
			projectId: 9,
			labelId: 20,
		});

		fireEvent.click(chip("Assignee", "Ana"));
		expect(onChange).toHaveBeenLastCalledWith({
			...EMPTY_BOARD_FILTERS,
			projectId: 9,
			assigneeId: 4,
		});

		// Pressing the chosen chip clears that filter.
		expect(chip("Project", "Web").getAttribute("aria-pressed")).toBe("true");
		fireEvent.click(chip("Project", "Web"));
		expect(onChange).toHaveBeenLastCalledWith(EMPTY_BOARD_FILTERS);
	});

	it("moves between chips with the arrow keys", async () => {
		loaders.listTrackerProjects.mockResolvedValue([
			project(9, "Web"),
			project(10, "App"),
		]);
		await renderControls();
		await openPanel();
		const web = chip("Project", "Web");
		const app = chip("Project", "App");
		expect(web.tabIndex).toBe(0);
		expect(app.tabIndex).toBe(-1);

		web.focus();
		fireEvent.keyDown(web, { key: "ArrowRight" });
		expect(document.activeElement).toBe(app);
		expect(app.tabIndex).toBe(0);
		fireEvent.keyDown(app, { key: "ArrowRight" });
		expect(document.activeElement).toBe(web);
	});

	it("keeps focus in the row after clearing an unavailable choice", async () => {
		await renderStateful({ ...EMPTY_BOARD_FILTERS, labelId: 99 });
		await openPanel();
		const unavailable = chip("Label", "Unavailable");
		expect(unavailable.getAttribute("aria-pressed")).toBe("true");

		unavailable.focus();
		fireEvent.click(unavailable);

		expect(groupNamed("Label").textContent).not.toContain("Unavailable");
		expect(document.activeElement).toBe(chip("Label", "Bug"));
	});

	it("toggles Due this week", async () => {
		const { onChange } = await renderControls();
		const group = await openPanel();
		const toggle = within(group).getByRole("button", { name: "Due this week" });
		expect(toggle.getAttribute("aria-pressed")).toBe("false");

		fireEvent.click(toggle);
		expect(onChange).toHaveBeenLastCalledWith({
			...EMPTY_BOARD_FILTERS,
			dueThisWeek: true,
		});
	});

	it("draws Due this week and filter chips with the shared chip", async () => {
		await renderControls({ ...EMPTY_BOARD_FILTERS, dueThisWeek: true });
		const group = await openPanel();
		const toggle = within(group).getByRole("button", { name: "Due this week" });
		const label = chip("Label", "Bug");
		for (const el of [toggle, label]) {
			expect(el.className).toContain("rounded-chip");
			expect(el.className).not.toContain("rounded-full");
		}
		expect(toggle.querySelectorAll('[data-slot="chip-check"]')).toHaveLength(1);
		expect(label.querySelector('[data-slot="chip-check"]')).toBeNull();
	});

	it("starts closed and names the trigger with the active count", async () => {
		await renderControls({
			...EMPTY_BOARD_FILTERS,
			labelId: 20,
			dueThisWeek: true,
		});
		const trigger = screen.getByRole("button", {
			name: "Filters, 2 active",
		});
		expect(trigger.getAttribute("aria-expanded")).toBe("false");
		expect(screen.queryByRole("group", { name: "Filter cards" })).toBeNull();
		// Only an open panel looks after lost focus (#521).
		expect(document.activeElement).toBe(document.body);
	});

	it("focuses the first filter when opened", async () => {
		await renderControls();
		const trigger = screen.getByRole("button", { name: "Filters" });
		trigger.focus();
		const group = await openPanel();
		await nextFrame();
		expect(document.activeElement).toBe(
			within(group).getByRole("button", { name: "Due this week" }),
		);
	});

	it("closes on Escape and returns focus to the trigger", async () => {
		const { triggerRef } = await renderControls();
		await openPanel();
		await act(async () => {
			fireEvent.keyDown(document, { key: "Escape" });
		});
		expect(screen.queryByRole("group", { name: "Filter cards" })).toBeNull();
		expect(document.activeElement).toBe(triggerRef.current);
	});

	it("closes when focus leaves, but not when it goes nowhere", async () => {
		await renderControls();
		await openPanel();
		const select = chip("Label", "Bug");

		fireEvent.blur(select, { relatedTarget: null });
		expect(screen.getByRole("group", { name: "Filter cards" })).toBeTruthy();

		fireEvent.blur(select, {
			relatedTarget: screen.getByRole("button", { name: "Outside" }),
		});
		expect(screen.queryByRole("group", { name: "Filter cards" })).toBeNull();
	});

	it("closes on a press outside", async () => {
		await renderControls();
		await openPanel();
		fireEvent.mouseDown(screen.getByRole("button", { name: "Outside" }));
		expect(screen.queryByRole("group", { name: "Filter cards" })).toBeNull();
	});

	it("stays open when a press inside moves focus to the page's <main> (#530)", async () => {
		const { onChange } = await renderControls();
		await openPanel();
		await nextFrame();

		// What Safari does on a chip press: focus goes to <main>, then the click.
		act(() => screen.getByRole("main").focus());
		fireEvent.click(chip("Label", "Bug"));

		expect(onChange).toHaveBeenLastCalledWith({
			...EMPTY_BOARD_FILTERS,
			labelId: 20,
		});
		expect(screen.getByRole("group", { name: "Filter cards" })).toBeTruthy();
	});

	it("takes the focus of a press on its text, and closes on the Tab out after it (#530)", async () => {
		await renderControls();
		const group = await openPanel();
		await nextFrame();

		// Without it a browser gives a press on plain text to <main> instead.
		expect(group.getAttribute("tabindex")).toBe("-1");
		act(() => group.focus());
		expect(screen.getByRole("group", { name: "Filter cards" })).toBe(group);

		act(() => screen.getByRole("button", { name: "Outside" }).focus());
		expect(screen.queryByRole("group", { name: "Filter cards" })).toBeNull();
	});

	it.each([
		{ left: "other projects", remaining: [project(9, "Web")] },
		{ left: "no project", remaining: [] },
	])("moves focus to the trigger when the focused chip's project is deleted, with $left left (#521)", async ({
		remaining,
	}) => {
		await renderControls();
		await reloadProjects([...remaining, project(10, "App")]);
		await openPanel();
		await nextFrame();
		act(() => chip("Project", "App").focus());

		await reloadProjects(remaining);

		const panel = screen.getByRole("group", { name: "Filter cards" });
		expect(within(panel).queryByRole("button", { name: "App" })).toBeNull();
		expect(document.activeElement).toBe(
			screen.getByRole("button", { name: "Filters" }),
		);
	});

	it("moves focus to the trigger when the focused chip's whole row goes (#521)", async () => {
		const { showSprints } = await renderControls(EMPTY_BOARD_FILTERS, [
			{ id: 3, name: "Sprint 3" },
		]);
		await openPanel();
		await nextFrame();
		act(() => chip("Sprint", "Sprint 3").focus());

		showSprints([]);

		const panel = screen.getByRole("group", { name: "Filter cards" });
		expect(within(panel).queryByRole("group", { name: "Sprint" })).toBeNull();
		expect(document.activeElement).toBe(
			screen.getByRole("button", { name: "Filters" }),
		);
	});

	it("leaves focus alone when another chip's project is deleted (#521)", async () => {
		await renderControls();
		await reloadProjects([project(9, "Web"), project(10, "App")]);
		await openPanel();
		await nextFrame();
		const web = chip("Project", "Web");
		act(() => web.focus());

		await reloadProjects([project(9, "Web")]);

		expect(document.activeElement).toBe(web);
	});
});
