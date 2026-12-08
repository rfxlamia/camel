import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
	workspaceId: 1,
	list: vi.fn(),
	set: vi.fn(),
}));
vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => ({
		activeWorkspaceId: state.workspaceId,
		user: { id: 7 },
	}),
}));
vi.mock("./starredApi", () => ({
	starredApi: { list: (id: number) => state.list(id), set: state.set },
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
		fireEvent.click(screen.getAllByRole("button", { name: "Unstar board" })[0]);
		await waitFor(() =>
			expect(state.set).toHaveBeenCalledWith(1, "board", 1, false),
		);
		await waitFor(() => expect(screen.queryByRole("link")).toBeNull());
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
