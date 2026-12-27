import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	list: vi.fn(),
	set: vi.fn(),
	item: { id: 42, key: "CA-2", source: "tracker", title: "A task" },
}));
vi.mock("./ToastContext", async (importOriginal) => ({
	...(await importOriginal<typeof import("./ToastContext")>()),
	useShowToast: () => () => {},
	useToastState: () => null,
}));
vi.mock("./WorkspaceContext", () => ({
	useWorkspace: () => ({ activeWorkspaceId: 1, user: { id: 7 } }),
}));
vi.mock("../features/starred/starredApi", () => ({
	starredApi: { list: mocks.list, set: mocks.set },
}));
vi.mock("../features/board/ContextPanelEditor", () => ({
	ContextPanelEditor: () => null,
}));
vi.mock("../features/focus", async (importOriginal) => ({
	...(await importOriginal<typeof import("../features/focus")>()),
	default: () => null,
}));
vi.mock("../features/board", async (importOriginal) => ({
	...(await importOriginal<typeof import("../features/board")>()),
	useBoard: () => ({}),
}));
vi.mock("../features/tracker", async (importOriginal) => ({
	...(await importOriginal<typeof import("../features/tracker")>()),
	useTrackerDetailData: () => ({
		item: mocks.item,
		draft: { title: "A task", description: "" },
		events: [],
		projects: [],
	}),
	useTrackerDetailEditing: () => ({ dirty: false }),
	TrackerDetailRail: () => null,
	TrackerChangelog: () => null,
}));

import { ContextPanelSurface } from "../features/board";
import { StarredProvider, StarredSidebar } from "../features/starred";
import TaskDrawer from "../layout/TaskDrawer";

const saved = [
	{
		kind: "board",
		targetId: 1,
		workspaceId: 1,
		title: "Board",
		href: "/board",
	},
	{
		kind: "project",
		targetId: 9,
		workspaceId: 1,
		title: "Launch",
		href: "/projects/9",
	},
	{
		kind: "task",
		targetId: 42,
		workspaceId: 1,
		title: "A task",
		href: "/board?task=CA-2",
	},
];
afterEach(() => {
	cleanup();
	vi.resetAllMocks();
});
describe("task star controls", () => {
	it.each([
		"/board/card/42",
		"/projects/9?task=CA-2",
	])("persists and reloads the task control at %s", async (path) => {
		mocks.list.mockResolvedValue([]);
		mocks.set.mockResolvedValue(undefined);
		function App() {
			return (
				<MemoryRouter initialEntries={[path]}>
					<StarredProvider>
						<Routes>
							<Route
								path="/board/card/:cardId"
								element={
									<ContextPanelSurface
										board={
											{
												columns: [
													{
														id: 5,
														title: "Doing",
														cards: [
															{
																id: 42,
																columnId: 5,
																title: "A task",
																key: "CA-2",
															},
														],
													},
												],
											} as any
										}
										renderFocusEntryButton={() => null}
									/>
								}
							/>
							<Route
								path="/projects/:id"
								element={<TaskDrawer taskKey="CA-2" />}
							/>
						</Routes>
						<StarredSidebar />
					</StarredProvider>
				</MemoryRouter>
			);
		}
		const view = render(<App />);
		const button = await screen.findByRole("button", {
			name: "Star task A task",
		});
		mocks.list.mockResolvedValue(saved);
		fireEvent.click(button);
		await waitFor(() =>
			expect(mocks.set).toHaveBeenCalledWith(1, "task", 42, true),
		);
		expect(await screen.findByLabelText("3 starred items")).toBeTruthy();
		view.unmount();
		render(<App />);
		expect(
			await screen.findByRole("button", { name: "Unstar task A task" }),
		).toBeTruthy();
	});
});
