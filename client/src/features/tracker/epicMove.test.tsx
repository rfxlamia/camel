// #478: moving an Epic from a project's Planning view. Real API client, prompt
// host and Epic list.
import {
	act,
	cleanup,
	fireEvent,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DataRouter } from "../../shared/dataRouter.test-support";
import {
	renderPromptHost,
	serveWorkItems,
	stopServingWorkItems,
} from "../../shared/workItemServer.test-support";
import { TrackerPlanningPanel } from "./TrackerPlanningPanel";
import type { TrackerProject } from "./trackerTypes";
import { useProjectEpics } from "./useProjectEpics";

vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => ({ user: { id: 3 }, activeWorkspaceId: 7 }),
}));

afterEach(async () => {
	// Lets the reload that follows a change finish against the fake server.
	await act(async () => {});
	cleanup();
	stopServingWorkItems();
});

const project = (id: number, name: string) =>
	({ id, name, position: id, phases: [] }) as unknown as TrackerProject;
const launch = project(1, "Launch");
const release = project(2, "Release");

const epic = {
	id: 30,
	key: "CA-1",
	projectId: 1,
	title: "Checkout",
	description: "",
	state: "planned",
	version: 3,
	createdAt: "2026-01-01T00:00:00Z",
	updatedAt: "2026-01-01T00:00:00Z",
};

const ref = (id: number, title: string) => ({ id, key: `CA-${id}`, title });
const preview = (token = "first") => ({
	status: 409,
	body: {
		error: "Moving this Epic to another project needs a confirmation.",
		code: "project_move",
		move: {
			token,
			epic: { key: "CA-1", title: "Checkout" },
			from: { id: 1, name: "Launch" },
			to: { id: 2, name: "Release" },
			projects: [
				{ id: 1, name: "Launch" },
				{ id: 2, name: "Release" },
				{ id: 3, name: "Support" },
			],
			tasks: [
				{
					...ref(2, "Dark mode"),
					column: { id: 1, name: "Doing" },
					phase: { id: 4, name: "Design" },
					sprint: { id: 5, name: "Sprint 1" },
					subtasks: [ref(3, "Colours")],
				},
				{
					...ref(4, "Palette"),
					column: null,
					phase: null,
					sprint: null,
					subtasks: [],
				},
			],
			dependencies: [
				{
					task: ref(2, "Dark mode"),
					other: ref(9, "Launch page"),
					direction: "blocked_by",
				},
			],
		},
	},
});

/** `answer` replies to each PATCH; a 200 takes the Epic out of the project. */
function open(
	answer: (body: Record<string, unknown>) => {
		status?: number;
		body: unknown;
	},
	projects = [launch, release],
) {
	let gone = false;
	const calls = serveWorkItems(({ method, body }) => {
		if (method !== "PATCH")
			return { body: { epics: gone ? [] : [epic], members: [] } };
		const reply = answer(body);
		gone ||= (reply.status ?? 200) === 200;
		return reply;
	});
	const onReload = vi.fn().mockResolvedValue(true);
	function Page() {
		const epics = useProjectEpics(7, launch);
		return (
			<TrackerPlanningPanel
				workspaceId={7}
				project={launch}
				projects={projects}
				items={[]}
				itemsByPhase={new Map()}
				statuses={[]}
				epics={epics}
				projectSprints={{ sprints: [] } as never}
				onAddTask={vi.fn()}
				onMoveTask={vi.fn()}
				onReload={onReload}
			/>
		);
	}
	renderPromptHost(
		<DataRouter>
			<Page />
		</DataRouter>,
	);
	const patches = () => calls.filter(({ method }) => method === "PATCH");
	return { patches, onReload };
}

const confirmable = (body: Record<string, unknown>) =>
	body.confirmMove ? { body: { ...epic, projectId: 2 } } : preview();

const trigger = () => screen.getByRole("button", { name: /^Filter by epic/ });
const press = (role: string, name: string) =>
	act(async () => fireEvent.click(screen.getByRole(role, { name })));
/** Opens the drawer from the filter's list. */
const openDrawer = async () => {
	fireEvent.click(trigger());
	fireEvent.click(
		await screen.findByRole("button", { name: "Open details of CA-1" }),
	);
};
const pickRelease = async () => {
	await openDrawer();
	await press("button", "More actions for CA-1");
	await press("menuitem", "Move to project");
	await press("menuitem", "Release");
};
const question = () =>
	screen.findByRole("dialog", { name: "Move CA-1 to Release?" });
const answer = async (name: string) =>
	act(async () => fireEvent.click(await screen.findByRole("button", { name })));
/** Whether the filter still lists the Epic. */
const listed = async () => {
	fireEvent.click(trigger());
	await screen.findByRole("checkbox", { name: "All epics" });
	return screen.queryByRole("checkbox", { name: /Checkout/ }) !== null;
};

describe("moving an Epic to another project", () => {
	it("offers the workspace's projects, and nothing without another", async () => {
		open(confirmable);
		await openDrawer();
		await press("button", "More actions for CA-1");
		await press("menuitem", "Move to project");
		expect(
			screen.getAllByRole("menuitem").map((item) => item.textContent),
		).toEqual(["Release"]);
		cleanup();
		open(confirmable, [launch]);
		await openDrawer();
		// Converting and deleting come from the project page.
		expect(
			screen.queryByRole("button", { name: "More actions for CA-1" }),
		).toBeNull();
	});

	it("shows what goes along and what is lost", async () => {
		const { patches } = open(confirmable);
		await pickRelease();
		const dialog = await question();
		for (const text of [
			"Checkout",
			"2 Tasks move with it",
			"Dark mode (Doing)",
			"Palette (no column)",
			"1 Subtask moves with them",
			"Colours",
			"They lose these links to Launch",
			"Design",
			"Sprint 1",
			"CA-9 Launch page",
			"CA-2 blocked by:",
		])
			expect(dialog.textContent).toContain(text);
		expect(patches().map((p) => [p.path, p.body])).toEqual([
			["/tracker/epics/30", { version: 3, projectId: 2 }],
		]);
	});

	it("names both projects when nothing is lost", async () => {
		const bare = preview();
		const move = { ...bare.body.move, tasks: [], dependencies: [] };
		open(() => ({ ...bare, body: { ...bare.body, move } }));
		await pickRelease();
		const dialog = await question();
		expect(dialog.textContent).toContain("From Launch to Release.");
		expect(dialog.textContent).toContain("It has no Tasks.");
	});

	it.each(["Cancel", "Escape"])("changes nothing on %s", async (way) => {
		const { patches, onReload } = open(confirmable);
		await pickRelease();
		const dialog = await question();
		if (way === "Cancel") await answer("Cancel");
		else
			await act(async () => {
				fireEvent.keyDown(dialog, { key: "Escape" });
			});
		expect(patches()).toHaveLength(1);
		expect(screen.getByText("Nothing was changed.")).toBeTruthy();
		expect(onReload).not.toHaveBeenCalled();
		expect(document.activeElement).toBe(trigger());
		expect(await listed()).toBe(true);
	});

	it("moves it after the yes, and takes it and its Tasks out", async () => {
		const { patches, onReload } = open(confirmable);
		await pickRelease();
		await answer("Move Epic");
		expect(patches()[1].body).toEqual({
			version: 3,
			projectId: 2,
			confirmMove: "first",
		});
		await waitFor(() => expect(onReload).toHaveBeenCalledOnce());
		expect(screen.getByText("CA-1 moved to Release")).toBeTruthy();
		expect(screen.queryByText(/no longer in this project/)).toBeNull();
		expect(document.activeElement).toBe(trigger());
		expect(await listed()).toBe(false);
	});

	it("asks again when the preview changed", async () => {
		const { patches } = open((body) =>
			body.confirmMove === "second"
				? { body: { ...epic, projectId: 2 } }
				: preview(body.confirmMove ? "second" : "first"),
		);
		await pickRelease();
		await answer("Move Epic");
		const dialog = await question();
		expect(dialog.textContent).toContain("changed in the meantime");
		await answer("Move Epic");
		expect(patches()).toHaveLength(3);
		expect(await listed()).toBe(false);
	});

	it("asks a column per source column and takes the dialog's project (#472)", async () => {
		const columns = {
			destinations: [{ id: 52, title: "Working", status: "In Progress" }],
			rows: [
				{
					from: { id: 1, title: "Doing", status: "To Do" },
					cards: 2,
					suggested: null,
				},
			],
		};
		const { patches } = open(
			(body) => {
				if (body.confirmMove === "third") {
					return { body: { ...epic, projectId: 3 } };
				}
				const asked = preview(body.projectId === 3 ? "third" : "first");
				const move = {
					...asked.body.move,
					columns,
					to: { id: body.projectId as number, name: "Support" },
				};
				return { status: 409, body: { ...asked.body, move } };
			},
			[launch, release, { ...release, id: 3, name: "Support" }],
		);
		await pickRelease();
		const project = await screen.findByRole("combobox", { name: "Project" });
		expect(within(project).queryByText("No project")).toBeNull();
		await act(async () => {
			fireEvent.change(project, { target: { value: "3" } });
		});
		await act(async () => {
			fireEvent.change(
				await screen.findByRole("combobox", { name: "Doing (2)" }),
				{ target: { value: "52" } },
			);
		});
		await answer("Move Epic");

		expect(patches().map(({ body }) => body)).toEqual([
			{ version: 3, projectId: 2 },
			{ version: 3, projectId: 3, confirmMove: "preview" },
			{
				version: 3,
				projectId: 3,
				confirmMove: "third",
				moveColumns: [{ from: 1, to: 52 }],
			},
		]);
		expect(await screen.findByText("CA-1 moved to Support")).toBeTruthy();
	});

	it("says why a move failed and keeps the Epic", async () => {
		const { onReload } = open(() => ({
			status: 400,
			body: { error: "project not found" },
		}));
		await pickRelease();
		await waitFor(() =>
			expect(screen.getByText("project not found")).toBeTruthy(),
		);
		expect(onReload).not.toHaveBeenCalled();
		expect(await listed()).toBe(true);
	});
});
