import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import {
	MemoryRouter,
	Route,
	Routes,
	useLocation,
	useNavigate,
} from "react-router";
import { afterEach, expect, it, vi } from "vitest";
import {
	readBoardViewMode,
	writeBoardViewMode,
} from "../../shared/boardViewPrefs";
import LegacyProjectRedirect from "./LegacyProjectRedirect";
import TrackerIndexRedirect from "./TrackerIndexRedirect";

let workspace: number | null = 7;
vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => ({
		activeWorkspaceId: workspace,
		setBoardViewMode: (mode: "list") => {
			if (workspace === null) throw Error("missing workspace");
			writeBoardViewMode(workspace, mode);
		},
	}),
}));
function Destination() {
	const { pathname, search, hash } = useLocation();
	const navigate = useNavigate();
	return (
		<button onClick={() => navigate(-1)}>{pathname + search + hash}</button>
	);
}
function TestApp({ path }: { path: string }) {
	const [, refresh] = useState(0);
	return (
		<MemoryRouter initialEntries={["/origin", path]}>
			<button
				onClick={() => {
					workspace = 7;
					refresh(1);
				}}
			>
				Ready
			</button>
			<Routes>
				<Route path="/tracker" element={<TrackerIndexRedirect />} />
				<Route
					path="/tracker/p/:projectId"
					element={<LegacyProjectRedirect />}
				/>
				<Route path="/tracker/:key" element={<Destination />} />
				<Route path="*" element={<Destination />} />
			</Routes>
		</MemoryRouter>
	);
}
afterEach(() => {
	cleanup();
	workspace = 7;
	localStorage.clear();
});
it("replaces the index after the workspace is ready and selects only its List", async () => {
	workspace = null;
	writeBoardViewMode(7, "timeline");
	writeBoardViewMode(9, "board");
	render(<TestApp path="/tracker" />);
	expect(screen.queryByText("/board")).toBeNull();
	fireEvent.click(screen.getByText("Ready"));
	fireEvent.click(await screen.findByText("/board"));
	expect(await screen.findByText("/origin")).toBeTruthy();
	expect(readBoardViewMode(7)).toBe("list");
	expect(readBoardViewMode(9)).toBe("board");
});
it.each([
	["/tracker?tab=projects", "/projects"],
	["/tracker/PD-5", "/tracker/PD-5"],
	["/tracker/p/7?view=timeline#phase", "/projects/7?view=timeline#phase"],
])("preserves %s", async (path, to) => {
	writeBoardViewMode(7, "timeline");
	render(<TestApp path={path} />);
	expect(await screen.findByText(to)).toBeTruthy();
	expect(readBoardViewMode(7)).toBe("timeline");
});
