import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { useEffect, useState } from "react";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	workspaceId: 1,
	focusMode: true,
	focusActive: false,
	search: vi.fn(),
}));
vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => ({
		activeWorkspaceId: mocks.workspaceId,
		activeWorkspace: { name: "Search workspace" },
		focusModeEnabled: mocks.focusMode,
		hasActiveFocusSession: mocks.focusActive,
	}),
}));
vi.mock("./searchApi", () => ({ searchApi: { search: mocks.search } }));
vi.mock("../settings/SettingsPanels", () => ({
	ProfileSettingsPanel: () => <p>Profile panel</p>,
	WorkspaceSettingsPanel: () => <p>Workspace panel</p>,
}));

import { SettingsModalProvider } from "../settings";
import { GlobalSearch, SearchButton } from "./index";

function Location() {
	const { pathname, search } = useLocation();
	return <output data-testid="location">{pathname + search}</output>;
}
function App() {
	return (
		<MemoryRouter initialEntries={["/focus"]}>
			<SearchButton />
			<GlobalSearch />
			<main>
				<Location />
			</main>
		</MemoryRouter>
	);
}
beforeAll(() => {
	HTMLDialogElement.prototype.showModal = function () {
		this.setAttribute("open", "");
	};
	HTMLDialogElement.prototype.close = function () {
		this.removeAttribute("open");
	};
});
afterEach(() => {
	cleanup();
	vi.resetAllMocks();
	mocks.workspaceId = 1;
	mocks.focusMode = true;
});
const task = {
	kind: "task",
	targetId: 42,
	workspaceId: 1,
	title: "Launch task",
	href: "/board?task=SW-2",
};
const project = {
	kind: "project",
	targetId: 9,
	workspaceId: 1,
	title: "Launch project",
	href: "/projects/9",
};
describe("global command palette", () => {
	it.each([
		"metaKey",
		"ctrlKey",
	])("opens via %s+K and keeps Escape inside the dialog", async (modifier) => {
		mocks.search.mockResolvedValue([]);
		render(<App />);
		const opener = screen.getByRole("button", {
			name: "Search tasks, projects and pages",
		});
		opener.focus();
		fireEvent.keyDown(window, { key: "k", [modifier]: true });
		const input = await screen.findByRole("combobox");
		expect(opener.classList.contains("bg-surface")).toBe(true);
		expect(screen.getByRole("dialog").classList.contains("bg-elevated")).toBe(
			true,
		);
		expect(input.classList.contains("bg-surface")).toBe(true);
		const escaped = vi.fn();
		const handler = (e: KeyboardEvent) => {
			if (e.key === "Escape") escaped();
		};
		window.addEventListener("keydown", handler);
		fireEvent.keyDown(input, { key: "Escape" });
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
		expect(escaped).not.toHaveBeenCalled();
		await waitFor(() => expect(document.activeElement).toBe(opener));
		window.removeEventListener("keydown", handler);
	});
	it("opens from the sidebar button and navigates keyboard-selected task/project links", async () => {
		mocks.search.mockResolvedValue([task, project]);
		render(<App />);
		fireEvent.click(
			screen.getByRole("button", { name: "Search tasks, projects and pages" }),
		);
		const input = await screen.findByRole("combobox");
		fireEvent.change(input, { target: { value: "launch" } });
		await screen.findByRole("option", { name: /Launch task/ });
		expect(
			screen.getByRole("option", { name: /Launch task/ }).getAttribute("href"),
		).toBe("/board?task=SW-2");
		fireEvent.keyDown(input, { key: "ArrowDown" });
		fireEvent.keyDown(input, { key: "Enter" });
		await waitFor(() =>
			expect(screen.getByTestId("location").textContent).toBe("/projects/9"),
		);
		expect(screen.queryByRole("dialog")).toBeNull();
	});
	it("shows empty/errors while page navigation remains usable", async () => {
		mocks.search.mockResolvedValue([]);
		render(<App />);
		fireEvent.keyDown(window, { key: "k", ctrlKey: true });
		const input = await screen.findByRole("combobox");
		fireEvent.change(input, { target: { value: "no matches" } });
		await screen.findByText("No results. Try another search.");
		mocks.search.mockRejectedValue(new Error("Not found"));
		fireEvent.change(input, { target: { value: "board" } });
		await screen.findByRole("alert");
		const page = screen.getByRole("option", { name: /^Tasks/ });
		expect(page.getAttribute("href")).toBe("/board");
		fireEvent.click(page);
		await waitFor(() =>
			expect(screen.getByTestId("location").textContent).toBe("/board"),
		);
	});
	it("finds the Tasks page by its name and by its old name (#479)", async () => {
		mocks.search.mockResolvedValue([]);
		render(<App />);
		fireEvent.keyDown(window, { key: "k", ctrlKey: true });
		const input = await screen.findByRole("combobox");

		fireEvent.change(input, { target: { value: "Tasks" } });
		const [tasks, ...others] = screen.getAllByRole("option");
		expect(tasks.textContent).toBe("Taskspage");
		expect(tasks.getAttribute("href")).toBe("/board");
		expect(others).toHaveLength(0);

		// "board" is also part of "Dashboard", which stays below it.
		fireEvent.change(input, { target: { value: "Board" } });
		const [first] = screen.getAllByRole("option");
		expect(first.textContent).toBe("Taskspage");
		expect(first.getAttribute("aria-selected")).toBe("true");
		expect(screen.queryByRole("option", { name: /^Board/ })).toBeNull();
		fireEvent.keyDown(input, { key: "Enter" });
		await waitFor(() =>
			expect(screen.getByTestId("location").textContent).toBe("/board"),
		);
	});
	it("hides stale query and workspace snapshots immediately, including errors", async () => {
		let resolve!: (v: unknown) => void;
		mocks.search.mockImplementation((_id: number, q: string) =>
			q === "old"
				? new Promise((r) => {
						resolve = r;
					})
				: Promise.resolve([project]),
		);
		const view = render(<App />);
		fireEvent.keyDown(window, { key: "k", metaKey: true });
		const input = await screen.findByRole("combobox");
		fireEvent.change(input, { target: { value: "old" } });
		await waitFor(() => expect(mocks.search).toHaveBeenCalled());
		fireEvent.change(input, { target: { value: "new" } });
		await screen.findByText("Launch project");
		await act(async () => resolve([{ ...task, title: "Private old task" }]));
		expect(screen.queryByText("Private old task")).toBeNull();
		mocks.search.mockRejectedValue(new Error("Not found"));
		mocks.workspaceId = 2;
		view.rerender(<App />);
		expect(screen.queryByText("Launch project")).toBeNull();
		await screen.findByRole("alert");
	});
	it("restores focus to main when the mobile trigger unmounts", async () => {
		function Mobile() {
			const [visible, setVisible] = useState(true);
			return (
				<MemoryRouter>
					{visible && <SearchButton onOpen={() => setVisible(false)} />}
					<GlobalSearch />
					<main>Workspace</main>
				</MemoryRouter>
			);
		}
		mocks.search.mockResolvedValue([]);
		render(<Mobile />);
		const button = screen.getByRole("button", {
			name: "Search tasks, projects and pages",
		});
		button.focus();
		fireEvent.click(button);
		const input = await screen.findByRole("combobox");
		fireEvent.keyDown(input, { key: "Escape" });
		await waitFor(() =>
			expect(document.activeElement).toBe(screen.getByRole("main")),
		);
	});
});

describe("Settings from search", () => {
	let mounts = 0;
	function View() {
		useEffect(() => {
			mounts += 1;
		}, []);
		return <Location />;
	}
	function SettingsApp({ mobile = false }: { mobile?: boolean }) {
		const [visible, setVisible] = useState(true);
		return (
			<MemoryRouter initialEntries={["/dashboard"]}>
				<SettingsModalProvider>
					{visible && (
						<SearchButton
							onOpen={mobile ? () => setVisible(false) : undefined}
						/>
					)}
					<GlobalSearch />
					<main>
						<View />
					</main>
				</SettingsModalProvider>
			</MemoryRouter>
		);
	}
	async function searchSettings() {
		const opener = screen.getByRole("button", {
			name: "Search tasks, projects and pages",
		});
		opener.focus();
		fireEvent.click(opener);
		const input = await screen.findByRole("combobox");
		fireEvent.change(input, { target: { value: "settings" } });
		return { opener, input };
	}
	function expectSettingsOverDashboard() {
		const dialog = screen.getByRole("dialog", { name: "Settings" });
		expect(screen.queryByRole("combobox")).toBeNull();
		expect(screen.getByText("Profile panel")).toBeTruthy();
		expect(screen.getByTestId("location").textContent).toBe("/dashboard");
		expect(mounts).toBe(1);
		return dialog;
	}

	it.each([
		"Enter",
		"click",
	])("opens the Settings modal over the page on %s, then returns focus to the opener", async (how) => {
		mounts = 0;
		mocks.search.mockResolvedValue([]);
		render(<SettingsApp />);
		const { opener, input } = await searchSettings();
		const option = await screen.findByRole("option", { name: /Settings/ });
		if (how === "Enter") fireEvent.keyDown(input, { key: "Enter" });
		else fireEvent.click(option);
		const dialog = expectSettingsOverDashboard();
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(dialog.contains(document.activeElement)).toBe(true);
		fireEvent.click(screen.getByRole("button", { name: "Close settings" }));
		expect(screen.queryByRole("dialog", { name: "Settings" })).toBeNull();
		expect(document.activeElement).toBe(opener);
	});

	it("closes dialogs left open behind search so Settings isn't stuck under them", async () => {
		mounts = 0;
		mocks.search.mockResolvedValue([]);
		function Dialogs() {
			const [open, setOpen] = useState(true);
			return (
				<>
					<dialog data-testid="uncontrolled">
						<button type="button">Inside new task</button>
					</dialog>
					{open && (
						<dialog
							open
							data-testid="controlled"
							onCancel={(event) => {
								event.preventDefault();
								setOpen(false);
							}}
						/>
					)}
				</>
			);
		}
		render(
			<>
				<Dialogs />
				<SettingsApp />
			</>,
		);
		const uncontrolled = screen.getByTestId(
			"uncontrolled",
		) as HTMLDialogElement;
		uncontrolled.showModal();
		const inside = screen.getByRole("button", { name: "Inside new task" });
		inside.focus();
		fireEvent.keyDown(window, { key: "k", ctrlKey: true });
		const input = await screen.findByRole("combobox");
		fireEvent.change(input, { target: { value: "settings" } });
		await screen.findByRole("option", { name: /Settings/ });
		fireEvent.keyDown(input, { key: "Enter" });
		const dialog = expectSettingsOverDashboard();
		expect(uncontrolled.hasAttribute("open")).toBe(false);
		expect(screen.queryByTestId("controlled")).toBeNull();
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(dialog.contains(document.activeElement)).toBe(true);
		fireEvent.click(screen.getByRole("button", { name: "Close settings" }));
		expect(document.activeElement).toBe(screen.getByRole("main"));
	});

	it("returns focus to main when the mobile trigger is gone", async () => {
		mounts = 0;
		mocks.search.mockResolvedValue([]);
		render(<SettingsApp mobile />);
		const { input } = await searchSettings();
		await screen.findByRole("option", { name: /Settings/ });
		fireEvent.keyDown(input, { key: "Enter" });
		expectSettingsOverDashboard();
		fireEvent.click(screen.getByRole("button", { name: "Close settings" }));
		expect(document.activeElement).toBe(screen.getByRole("main"));
	});
});

it("offers the Focus route whenever focus mode is on (#363)", async () => {
	mocks.search.mockResolvedValue([]);
	const view = render(<App />);
	fireEvent.keyDown(window, { key: "k", ctrlKey: true });
	fireEvent.change(await screen.findByRole("combobox"), {
		target: { value: "focus" },
	});
	expect(
		(await screen.findByRole("option", { name: /Focus/ })).getAttribute("href"),
	).toBe("/focus");
	mocks.focusMode = false;
	view.rerender(<App />);
	await screen.findByText("No results. Try another search.");
	expect(screen.queryByRole("option", { name: /Focus/ })).toBeNull();
	// A session that is still live keeps the route, so it can be finished.
	mocks.focusActive = true;
	view.rerender(<App />);
	expect(
		(await screen.findByRole("option", { name: /Focus/ })).getAttribute("href"),
	).toBe("/focus");
	mocks.focusMode = true;
	mocks.focusActive = false;
});
