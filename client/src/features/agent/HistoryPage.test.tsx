import {
	cleanup,
	fireEvent,
	render,
	screen,
	within,
} from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgentBoard } from "../../types";
import HistoryPage from "./HistoryPage";

const mocks = vi.hoisted(() => ({
	workspaceId: 7 as number | null,
	getAgentBoards: vi.fn(),
}));
vi.mock("../../api", () => ({
	api: { getAgentBoards: mocks.getAgentBoards },
}));
vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => ({ activeWorkspaceId: mocks.workspaceId }),
}));

// Local noon keeps calendar-day bucketing stable in any timezone.
const NOW = new Date(2026, 11, 12, 12, 0, 0);
function daysAgo(days: number): string {
	return new Date(2026, 11, 12 - days, 12, 0, 0).toISOString();
}

function board(
	id: number,
	intent: string,
	createdAt: string,
	executionStatus?: AgentBoard["executionStatus"],
): AgentBoard {
	return {
		id,
		originalIntent: intent,
		createdAt,
		executionStatus,
		status: "approved",
		templateId: "dev-team",
		columns: [],
	} as unknown as AgentBoard;
}

function AgentRoute() {
	const location = useLocation();
	return <p>Agent at {location.search}</p>;
}

function renderPage() {
	return render(
		<MemoryRouter initialEntries={["/history"]}>
			<Routes>
				<Route path="/history" element={<HistoryPage />} />
				<Route path="/agent" element={<AgentRoute />} />
			</Routes>
		</MemoryRouter>,
	);
}

function row(intent: string): HTMLElement {
	const button = screen.getByText(intent).closest("button");
	if (!button) throw new Error(`no row for ${intent}`);
	return button;
}

beforeEach(() => {
	vi.useFakeTimers({ toFake: ["Date"] });
	vi.setSystemTime(NOW);
	mocks.workspaceId = 7;
	mocks.getAgentBoards.mockReset();
});

afterEach(() => {
	cleanup();
	vi.useRealTimers();
});

describe("HistoryPage", () => {
	it("asks for a workspace before loading", () => {
		mocks.workspaceId = null;

		renderPage();

		expect(
			screen.getByText("Select a workspace to view history."),
		).toBeTruthy();
		expect(mocks.getAgentBoards).not.toHaveBeenCalled();
	});

	it("shows a loading state while boards load", () => {
		mocks.getAgentBoards.mockReturnValue(new Promise(() => {}));

		renderPage();

		expect(screen.getByText("Loading boards...")).toBeTruthy();
		expect(mocks.getAgentBoards).toHaveBeenCalledWith(7);
	});

	it("offers a retry when loading fails", async () => {
		mocks.getAgentBoards.mockRejectedValue(new Error("offline"));

		renderPage();

		expect(
			await screen.findByText(
				"Couldn't load boards. Check your connection and try again.",
			),
		).toBeTruthy();
		expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
	});

	it("invites the first board when there are none", async () => {
		mocks.getAgentBoards.mockResolvedValue([]);

		renderPage();

		expect(await screen.findByText("No boards yet")).toBeTruthy();
		expect(
			screen
				.getByRole("link", { name: "Create your first board" })
				.getAttribute("href"),
		).toBe("/agent");
	});

	it("groups boards newest-first into recency buckets", async () => {
		mocks.getAgentBoards.mockResolvedValue([
			board(1, "Older plan", daysAgo(8), "done"),
			board(2, "Today plan", daysAgo(0), "running"),
			board(3, "Week plan", daysAgo(7), "failed"),
			board(4, "Yesterday plan", daysAgo(1)),
		]);

		renderPage();

		expect(await screen.findByText(/4 boards/)).toBeTruthy();
		expect(
			screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent),
		).toEqual(["Today", "Yesterday", "Previous 7 days", "Older"]);
		const intents = ["Today plan", "Yesterday plan", "Week plan", "Older plan"];
		const rows = intents.map(row);
		for (let i = 1; i < rows.length; i++) {
			expect(
				rows[i - 1].compareDocumentPosition(rows[i]) &
					Node.DOCUMENT_POSITION_FOLLOWING,
			).toBeTruthy();
		}
		expect(within(row("Today plan")).getByText("Running")).toBeTruthy();
		expect(within(row("Week plan")).getByText("Failed")).toBeTruthy();
		expect(within(row("Older plan")).getByText("Done")).toBeTruthy();
		expect(within(row("Yesterday plan")).getByText("Draft")).toBeTruthy();
	});

	it("filters by status and only offers statuses that exist", async () => {
		mocks.getAgentBoards.mockResolvedValue([
			board(1, "Shipped plan", daysAgo(0), "done"),
			board(2, "Another shipped", daysAgo(0), "done"),
			board(3, "Broken plan", daysAgo(0), "failed"),
		]);

		renderPage();

		const allChip = await screen.findByRole("button", { name: /^All\s*3$/ });
		expect(allChip).toBeTruthy();
		expect(screen.getByRole("button", { name: /^Done\s*2$/ })).toBeTruthy();
		expect(screen.queryByRole("button", { name: /^Running/ })).toBeNull();
		expect(screen.queryByRole("button", { name: /^Draft/ })).toBeNull();

		fireEvent.click(screen.getByRole("button", { name: /^Failed\s*1$/ }));

		expect(screen.getByText("Broken plan")).toBeTruthy();
		expect(screen.queryByText("Shipped plan")).toBeNull();
	});

	it("opens a board in the agent view", async () => {
		mocks.getAgentBoards.mockResolvedValue([
			board(42, "Open me", daysAgo(0), "done"),
		]);

		renderPage();
		await screen.findByText("Open me");
		fireEvent.click(row("Open me"));

		expect(screen.getByText("Agent at ?boardId=42")).toBeTruthy();
	});
});
