// @vitest-environment jsdom
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
	workspaceId: 1,
	list: vi.fn(),
	set: vi.fn(),
	subscribe: () => () => {},
}));
vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => ({
		activeWorkspaceId: state.workspaceId,
		user: { id: 7 },
		settings: { boardName: "Camel", logoPath: null },
		workspaces: [],
		pendingInvites: [],
		remindedInviteIds: [],
		switchConfirm: { open: false },
	}),
}));
vi.mock("./starredApi", () => ({
	starredApi: { list: (id: number) => state.list(id), set: state.set },
}));

import { api } from "../../api";
import { MobileNav } from "../../layout/sidebar/MobileNav";
import { SidebarProjects } from "../../layout/sidebar/SidebarProjects";

vi.mock("../../features/board", async (importOriginal) => ({
	...(await importOriginal<typeof import("../../features/board")>()),
	useBoard: () => ({
		subscribeCardEvents: state.subscribe,
		subscribeTrackerEvents: state.subscribe,
		connectionRevision: 0,
	}),
}));

import { StarButton, StarredProvider, StarredSidebar } from "./index";

const row = {
	kind: "board",
	targetId: 1,
	workspaceId: 1,
	title: "Board one",
	href: "/board",
};
function App() {
	return (
		<MemoryRouter>
			<StarredProvider>
				<StarButton kind="board" targetId={1} />
				<StarredSidebar />
			</StarredProvider>
		</MemoryRouter>
	);
}
afterEach(() => {
	cleanup();
	vi.resetAllMocks();
	state.workspaceId = 1;
});
describe("Starred", () => {
	it("opens a starred shortcut and closes the mobile drawer", async () => {
		state.list.mockResolvedValue([row]);
		const onClose = vi.fn();
		render(
			<MemoryRouter>
				<StarredProvider>
					<MobileNav
						open
						onClose={onClose}
						mode="kanban"
						onModeChange={() => {}}
					/>
					<LocationProbe />
				</StarredProvider>
			</MemoryRouter>,
		);
		fireEvent.click(await screen.findByRole("link", { name: "Board one" }));
		expect(onClose).toHaveBeenCalledOnce();
		expect(screen.getByTestId("location").textContent).toBe("/board");
		expect(
			screen.getAllByRole("button", { name: "Unstar Tasks" }),
		).toHaveLength(1);
	});
	it("keeps the new workspace list when an old toggle finishes", async () => {
		let finishToggle!: () => void;
		let finishList!: (items: unknown) => void;
		state.list.mockResolvedValueOnce([row]);
		state.set.mockReturnValue(
			new Promise<void>((resolve) => {
				finishToggle = resolve;
			}),
		);
		const view = render(<App />);
		await screen.findByText("Board one");
		fireEvent.click(screen.getAllByRole("button", { name: "Unstar Tasks" })[0]);
		state.list.mockReturnValueOnce(
			new Promise((resolve) => {
				finishList = resolve;
			}),
		);
		state.workspaceId = 2;
		view.rerender(<App />);
		await act(async () => finishToggle());
		await act(async () =>
			finishList([{ ...row, workspaceId: 2, targetId: 2, title: "Board two" }]),
		);
		expect(screen.getByText("Board two")).toBeTruthy();
	});
	it("renders authorized list/count and persists unstar", async () => {
		state.list.mockResolvedValue([row]);
		state.set.mockResolvedValue(undefined);
		render(<App />);
		expect(
			(await screen.findByRole("link", { name: "Board one" })).getAttribute(
				"href",
			),
		).toBe("/board");
		expect(screen.getByLabelText("1 starred items").textContent).toBe("1");
		state.list.mockResolvedValue([]);
		fireEvent.click(screen.getAllByRole("button", { name: "Unstar Tasks" })[0]);
		await waitFor(() =>
			expect(state.set).toHaveBeenCalledWith(1, "board", 1, false),
		);
		await waitFor(() => expect(screen.queryByRole("link")).toBeNull());
	});
	it("collapses an empty Starred list to its label and one hint", async () => {
		let resolve!: (value: unknown) => void;
		state.list.mockReturnValueOnce(
			new Promise((r) => {
				resolve = r;
			}),
		);
		render(
			<MemoryRouter>
				<StarredProvider>
					<StarredSidebar />
				</StarredProvider>
			</MemoryRouter>,
		);
		const hint = "Star Tasks, a project, or a task to pin it here.";
		expect(screen.queryByText(hint)).toBeNull();
		await act(async () => resolve([]));
		expect(screen.getByText(hint).className).toContain("text-muted");
		const section = screen.getByRole("region", { name: "Starred" });
		expect(section.textContent).toBe(`Starred${hint}`);
		expect(screen.queryByLabelText("0 starred items")).toBeNull();
		expect(screen.queryByText("In this workspace")).toBeNull();
		expect(screen.queryByText("Star this board")).toBeNull();
		const heading = screen.getByRole("heading", { name: "Starred" });
		for (const token of [
			"text-xs",
			"font-bold",
			"uppercase",
			"tracking-[0.08em]",
			"text-muted",
		])
			expect(heading.className).toContain(token);
	});
	it("shows the load error without the empty hint", async () => {
		state.list.mockRejectedValue(new Error("boom"));
		render(
			<MemoryRouter>
				<StarredProvider>
					<StarredSidebar />
				</StarredProvider>
			</MemoryRouter>,
		);
		expect((await screen.findByRole("alert")).textContent).toContain(
			"Couldn't load starred items",
		);
		expect(
			screen.queryByText("Star Tasks, a project, or a task to pin it here."),
		).toBeNull();
	});
	it("matches the header icon buttons at header size", async () => {
		state.list.mockResolvedValue([]);
		render(
			<MemoryRouter>
				<StarredProvider>
					<StarButton kind="board" targetId={1} size="header" />
				</StarredProvider>
			</MemoryRouter>,
		);
		const button = await screen.findByRole("button", { name: "Star Tasks" });
		expect(button.className).toContain("size-9");
		expect(button.className).not.toContain("p-1.5");
		expect(button.querySelector("svg")?.getAttribute("width")).toBe("18");
	});
	it("uses the canvas hover fill on star buttons and starred links", async () => {
		state.list.mockResolvedValue([row]);
		render(<App />);
		const link = await screen.findByRole("link", { name: "Board one" });
		for (const el of [
			link,
			...screen.getAllByRole("button", { name: "Unstar Tasks" }),
		]) {
			expect(el.className).toContain("hover:bg-body/5");
			expect(el.className).not.toContain("hover:bg-subtle");
		}
	});
	it("drops stale workspace responses and clears revoked-access snapshots", async () => {
		let resolve!: (value: unknown) => void;
		state.list.mockReturnValueOnce(
			new Promise((r) => {
				resolve = r;
			}),
		);
		const view = render(<App />);
		state.workspaceId = 2;
		state.list.mockResolvedValue([]);
		view.rerender(<App />);
		await act(async () => resolve([row]));
		expect(screen.queryByText("Board one")).toBeNull();
		state.workspaceId = 1;
		state.list.mockResolvedValue([row]);
		view.rerender(<App />);
		await screen.findByText("Board one");
		state.list.mockRejectedValue(new Error("Not found"));
		fireEvent.focus(window);
		await waitFor(() => expect(screen.queryByText("Board one")).toBeNull());
	});
});

function LocationProbe() {
	return <output data-testid="location">{useLocation().pathname}</output>;
}
it("stars a project from the project row without navigating", async () => {
	localStorage.clear();
	Object.defineProperty(window, "matchMedia", {
		configurable: true,
		value: () => ({
			matches: true,
			addEventListener: () => {},
			removeEventListener: () => {},
		}),
	});
	vi.spyOn(api, "listTrackerProjects").mockResolvedValue([
		{ id: 9, name: "Launch", phases: [] },
	] as any);
	vi.spyOn(api, "listWorkItems").mockResolvedValue([]);
	state.list.mockResolvedValue([]);
	state.set.mockResolvedValue(undefined);
	render(
		<MemoryRouter>
			<StarredProvider>
				<SidebarProjects workspaceId={1}>
					<a href="/projects">Projects</a>
				</SidebarProjects>
				<LocationProbe />
			</StarredProvider>
		</MemoryRouter>,
	);
	const button = await screen.findByRole("button", {
		name: "Star project Launch",
	});
	expect(
		screen.getByRole("link", { name: /Launch/ }).getAttribute("href"),
	).toBe("/projects/9");
	expect(button.className).toContain("[@media(hover:hover)]:opacity-0");
	expect(button.className).toContain("group-hover:opacity-100");
	expect(button.className).toContain("group-focus-within:opacity-100");
	expect(button.closest("li")?.className).toContain("group");
	const projectName = screen.getByText("Launch", { selector: "span" });
	expect(projectName.className).toContain("break-words");
	expect(projectName.className).not.toContain("truncate");
	state.list.mockResolvedValue([
		{
			kind: "project",
			targetId: 9,
			workspaceId: 1,
			title: "Launch",
			href: "/projects/9",
		},
	]);
	fireEvent.click(button);
	await waitFor(() =>
		expect(state.set).toHaveBeenCalledWith(1, "project", 9, true),
	);
	const starred = await screen.findByRole("button", {
		name: "Unstar project Launch",
	});
	expect(starred.className).toContain("text-link");
	expect(starred.className).not.toContain("opacity-0");
	expect(screen.getByTestId("location").textContent).toBe("/");
});
