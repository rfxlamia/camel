import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation, useNavigate } from "react-router";
import { afterEach, expect, it, vi } from "vitest";
import {
	FOCUS_RUNNING_SINCE,
	makeFocusSession,
} from "../../shared/focusFixtures.test-support";
import { ToastProvider } from "../../shared/ToastContext";
import { Input, Select } from "../../shared/ui";
import { useWorkspace, WorkspaceProvider } from "../../shared/WorkspaceContext";
import { FocusSessionProvider, useFocusSession } from "../focus";
import { ThemeProvider, useTheme } from "./ThemeProvider";

const { loadWorkspaces, loadFocus } = vi.hoisted(() => ({
	loadWorkspaces: vi.fn(),
	loadFocus: vi.fn(),
}));
vi.mock("../../api", () => ({
	ApiError: Error,
	api: {
		getWorkspaces: loadWorkspaces,
		getSettings: async () => ({ boardName: "Atlas", version: 1 }),
		focus: { get: loadFocus, getConfig: async () => ({ enabled: true }) },
		ticketIntake: { getConfig: async () => ({ enabled: false }) },
	},
}));
vi.mock("../board", () => ({
	useBoard: () => ({ subscribeFocusEvents: () => () => undefined }),
}));
const user = {
	id: 7,
	username: "alex",
	displayName: "Alex",
	needsUsername: false,
	emailVerified: true,
};
const signOut = vi.fn();

function Editor() {
	const { theme, setTheme, setMode } = useTheme();
	const { activeWorkspaceId, setBoardViewMode, boardViewMode } = useWorkspace();
	const { session } = useFocusSession();
	const navigate = useNavigate();
	const { pathname } = useLocation();
	return (
		<>
			<button
				type="button"
				onClick={() => {
					setBoardViewMode("list");
					navigate("/board/card/481");
				}}
			>
				Open
			</button>
			<Input aria-label="Draft" />
			<Select aria-label="Role" defaultValue="member">
				<option value="member">Member</option>
				<option value="admin">Admin</option>
			</Select>
			<button type="button" onClick={() => setMode("dark")}>
				Dark
			</button>
			<button type="button" onClick={() => setTheme("apple")}>
				Switch
			</button>
			<output>
				{[
					theme,
					pathname,
					activeWorkspaceId,
					boardViewMode,
					session?.id,
					session?.state,
				].join("|")}
			</output>
		</>
	);
}

afterEach(() => {
	cleanup();
	for (const key of [
		"camel:theme:7",
		"activeWorkspaceId",
		"boardViewModeByWorkspace",
	])
		localStorage.removeItem(key);
});

it("retains the route, workspace, running session, shared-control values and focused draft on a theme change", async () => {
	loadWorkspaces.mockResolvedValue({
		workspaces: [
			{
				id: 7,
				name: "Atlas",
				role: "owner",
				isPersonal: false,
				memberCount: 1,
			},
		],
		pendingInvites: [],
	});
	loadFocus.mockResolvedValue({
		session: makeFocusSession({
			state: "running",
			runningSince: FOCUS_RUNNING_SINCE,
		}),
	});
	localStorage.setItem("activeWorkspaceId", "7");
	render(
		<ToastProvider>
			<ThemeProvider userId={user.id}>
				<WorkspaceProvider user={user} onSignedOut={signOut}>
					<FocusSessionProvider>
						<MemoryRouter initialEntries={["/board"]}>
							<Editor />
						</MemoryRouter>
					</FocusSessionProvider>
				</WorkspaceProvider>
			</ThemeProvider>
		</ToastProvider>,
	);
	await screen.findByText("pastel|/board|7|board|1|running");
	fireEvent.click(screen.getByText("Open"));
	const role = screen.getByLabelText<HTMLSelectElement>("Role");
	fireEvent.change(role, { target: { value: "admin" } });
	const draft = screen.getByLabelText<HTMLInputElement>("Draft");
	draft.focus();
	fireEvent.input(draft, { target: { value: "Keep this edit" } });
	fireEvent.click(screen.getByText("Switch"));
	expect(document.documentElement.dataset.colorMode).toBe("light");
	expect(
		screen.getByText("apple|/board/card/481|7|list|1|running"),
	).toBeTruthy();
	fireEvent.click(screen.getByText("Dark"));
	expect(document.documentElement.dataset.colorMode).toBe("dark");
	expect(document.documentElement.dataset.theme).toBe("apple");
	expect(screen.getByLabelText("Draft")).toBe(draft);
	expect(document.activeElement).toBe(draft);
	expect(draft.value).toBe("Keep this edit");
	expect(screen.getByLabelText("Role")).toBe(role);
	expect(role.value).toBe("admin");
	expect(
		screen.getByText("apple|/board/card/481|7|list|1|running"),
	).toBeTruthy();
	expect(loadWorkspaces).toHaveBeenCalledTimes(1);
	expect(loadFocus).toHaveBeenCalledTimes(1);
});
