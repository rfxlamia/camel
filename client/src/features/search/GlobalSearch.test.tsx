import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { useState } from "react";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	workspaceId: 1,
	activeFocus: false,
	search: vi.fn(),
}));
vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => ({
		activeWorkspaceId: mocks.workspaceId,
		activeWorkspace: { name: "Search workspace" },
		focusModeEnabled: true,
		hasActiveFocusSession: mocks.activeFocus,
	}),
}));
vi.mock("./searchApi", () => ({ searchApi: { search: mocks.search } }));

import { GlobalSearch, SearchButton } from "./index";

function Location() {
	return <output data-testid="location">{useLocation().pathname}</output>;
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
	mocks.activeFocus = false;
});
const task = {
	kind: "task",
	targetId: 42,
	workspaceId: 1,
	title: "Launch task",
	href: "/tracker/SW-2",
};
const project = {
	kind: "project",
	targetId: 9,
	workspaceId: 1,
	title: "Launch project",
	href: "/tracker/p/9",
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
		expect(screen.getByRole("dialog")).toBeTruthy();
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
		).toBe("/tracker/SW-2");
		fireEvent.keyDown(input, { key: "ArrowDown" });
		fireEvent.keyDown(input, { key: "Enter" });
		await waitFor(() =>
			expect(screen.getByTestId("location").textContent).toBe("/tracker/p/9"),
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
		const page = screen.getByRole("option", { name: /Board/ });
		expect(page.getAttribute("href")).toBe("/board");
		fireEvent.click(page);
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

it("only offers the Focus route when an active session can open it", async () => {
	mocks.search.mockResolvedValue([]);
	const view = render(<App />);
	fireEvent.keyDown(window, { key: "k", ctrlKey: true });
	fireEvent.change(await screen.findByRole("combobox"), {
		target: { value: "focus" },
	});
	await screen.findByText("No results. Try another search.");
	mocks.activeFocus = true;
	view.rerender(<App />);
	expect(
		screen.getByRole("option", { name: /Focus/ }).getAttribute("href"),
	).toBe("/focus");
});
