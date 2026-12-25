// Characterization tests for DashboardView (the /dashboard page body): loading, error banner, the four
// flow-metric tiles with week-over-week deltas, recent activity and the charts'
// weekly data tables. Charts render at 0×0 in jsdom, so chart internals are not
// asserted.

import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router";
import {
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import type { MetricsHistoryBucket } from "./boardTypes";
import { toChartPoints } from "./dashboardMetrics";

const { mockUseBoard, mockGetMetricsHistory, workspace } = vi.hoisted(() => ({
	mockUseBoard: vi.fn(),
	mockGetMetricsHistory: vi.fn(),
	workspace: { activeWorkspaceId: 1 as number | null },
}));

vi.mock("../../api", async (importOriginal) => {
	const actual = await importOriginal<typeof import("../../api")>();
	return {
		...actual,
		api: { ...actual.api, getMetricsHistory: mockGetMetricsHistory },
	};
});

vi.mock("./BoardContext", async (importOriginal) => ({
	...(await importOriginal<typeof import("./BoardContext")>()),
	useBoard: () => mockUseBoard(),
}));

vi.mock("../workload", () => ({
	AttentionSection: (props: { workspaceId: number; refreshKey: number }) => (
		<section
			data-testid="attention-section"
			data-workspace={props.workspaceId}
			data-refresh={props.refreshKey}
		/>
	),
	WorkloadSection: ({ workspaceId }: { workspaceId: number }) => (
		<section data-testid="workload-section" data-workspace={workspaceId} />
	),
}));

vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => ({ activeWorkspaceId: workspace.activeWorkspaceId }),
}));

import DashboardView from "./DashboardView";

const DAY = 24 * 60 * 60 * 1000;

function bucket(
	weekStart: string,
	overrides: Partial<MetricsHistoryBucket>,
): MetricsHistoryBucket {
	return {
		weekStart,
		throughput: 0,
		avgLeadTimeMs: null,
		avgCycleTimeMs: null,
		wipCount: 0,
		...overrides,
	} as MetricsHistoryBucket;
}

const HISTORY = [
	bucket("2026-11-23T12:00:00Z", {
		throughput: 3,
		avgLeadTimeMs: 2 * DAY,
		avgCycleTimeMs: DAY,
		wipCount: 4,
	}),
	bucket("2026-11-30T12:00:00Z", {
		throughput: 5,
		avgLeadTimeMs: 3 * DAY,
		avgCycleTimeMs: DAY,
		wipCount: 2,
	}),
];

function renderPage() {
	return render(
		<MemoryRouter>
			<DashboardView />
		</MemoryRouter>,
	);
}

/** The KPI tile for a metric (the first section titled `label`; charts come later). */
function tile(label: string): HTMLElement {
	const [heading] = screen.getAllByRole("heading", { name: label, level: 3 });
	return heading.closest("section") as HTMLElement;
}

beforeAll(() => {
	if (!("ResizeObserver" in globalThis)) {
		globalThis.ResizeObserver = class {
			observe() {}
			unobserve() {}
			disconnect() {}
		} as unknown as typeof ResizeObserver;
	}
});

beforeEach(() => {
	mockUseBoard.mockReturnValue({ metrics: { wipCount: 6 }, activity: [] });
	mockGetMetricsHistory.mockResolvedValue({ weeks: HISTORY });
});

afterEach(() => {
	workspace.activeWorkspaceId = 1;
	cleanup();
	vi.clearAllMocks();
});

describe("DashboardView", () => {
	it("shows a loading line until history arrives", () => {
		mockGetMetricsHistory.mockReturnValue(new Promise(() => {}));
		renderPage();
		expect(screen.getByText("Loading dashboard...")).toBeTruthy();
	});

	it("preserves live WIP and retries unavailable history", async () => {
		mockGetMetricsHistory.mockRejectedValueOnce(new Error("down"));
		renderPage();
		expect(
			await screen.findByText(/Couldn't load metric trends/i),
		).toBeTruthy();
		expect(within(tile("Throughput")).getByText("Unavailable")).toBeTruthy();
		expect(within(tile("Work in progress")).getByText("6")).toBeTruthy();
		expect(
			screen.queryByRole("heading", { name: "Throughput per week" }),
		).toBeNull();
		fireEvent.click(screen.getByRole("button", { name: "Retry" }));
		expect(await screen.findByText("5 done")).toBeTruthy();
	});

	it("renders the four flow metrics with week-over-week deltas", async () => {
		renderPage();
		await screen.findByText("5 done");
		expect(screen.queryByTestId("workload-section")).toBeNull();
		expect(screen.getByRole("heading", { name: "8-week trends" })).toBeTruthy();
		expect(
			screen.getByRole("heading", { name: "Recent activity" }),
		).toBeTruthy();
		expect(mockGetMetricsHistory).toHaveBeenCalledWith(1, 8);

		const throughput = tile("Throughput");
		expect(within(throughput).getByText("+2 vs last week")).toBeTruthy();

		const lead = tile("Lead time");
		expect(within(lead).getByText("3d")).toBeTruthy();
		expect(within(lead).getByText("+1d vs last week")).toBeTruthy();

		const cycle = tile("Cycle time");
		expect(within(cycle).getByText("1d")).toBeTruthy();
		expect(within(cycle).getByText("same as last week")).toBeTruthy();

		const wip = tile("Work in progress");
		expect(within(wip).getByText("6")).toBeTruthy();
		expect(within(wip).getByText("+2 vs last week")).toBeTruthy();
	});

	it("shows work needing attention next to the four flow tiles, even when trends fail", async () => {
		mockUseBoard.mockReturnValue({
			metrics: null,
			activity: [],
			refreshTick: 3,
		});
		mockGetMetricsHistory.mockRejectedValue(new Error("down"));
		renderPage();
		const section = await screen.findByTestId("attention-section");
		expect(screen.queryByTestId("workload-section")).toBeNull();
		expect(section.dataset.workspace).toBe("1");
		expect(section.dataset.refresh).toBe("3");
		for (const label of [
			"Throughput",
			"Lead time",
			"Cycle time",
			"Work in progress",
		]) {
			expect(tile(label)).toBeTruthy();
		}
	});

	it("falls back to history for the WIP value and delta without live metrics", async () => {
		mockUseBoard.mockReturnValue({ metrics: null, activity: [] });
		renderPage();
		await screen.findByText("5 done");
		const wip = tile("Work in progress");
		expect(within(wip).getByText("2")).toBeTruthy();
		expect(within(wip).getByText("−2 vs last week")).toBeTruthy();
	});

	it("drops the previous workspace's trends and ignores its late response", async () => {
		let resolveOld: (value: { weeks: MetricsHistoryBucket[] }) => void =
			() => {};
		mockGetMetricsHistory.mockReturnValueOnce(
			new Promise((resolve) => {
				resolveOld = resolve;
			}),
		);
		const view = renderPage();
		expect(screen.getByText("Loading dashboard...")).toBeTruthy();

		workspace.activeWorkspaceId = 2;
		mockGetMetricsHistory.mockRejectedValueOnce(new Error("down"));
		view.rerender(
			<MemoryRouter>
				<DashboardView />
			</MemoryRouter>,
		);
		expect(
			await screen.findByText(/Couldn't load metric trends/i),
		).toBeTruthy();
		await act(async () => {
			resolveOld({ weeks: HISTORY });
		});
		expect(screen.queryByText("5 done")).toBeNull();
		expect(within(tile("Throughput")).getByText("Unavailable")).toBeTruthy();
	});

	it("distinguishes missing durations from a measured zero", async () => {
		mockUseBoard.mockReturnValue({ metrics: null, activity: [] });
		mockGetMetricsHistory.mockResolvedValue({
			weeks: [bucket("2026-11-30T12:00:00Z", {})],
		});
		renderPage();
		await screen.findByText("0 done");
		expect(within(tile("Lead time")).getByText("No data")).toBeTruthy();
		expect(within(tile("Cycle time")).getByText("No data")).toBeTruthy();
		expect(within(tile("Work in progress")).getByText("0")).toBeTruthy();
		expect(
			screen.getByText("No cards were completed in this period."),
		).toBeTruthy();
		expect(
			screen.getByText("No lead times were recorded in this period."),
		).toBeTruthy();
		expect(
			screen.getByText("No cycle times were recorded in this period."),
		).toBeTruthy();
		const emptyChart = screen
			.getByText("No cards were completed in this period.")
			.closest("section");
		expect(emptyChart?.querySelector("details")).toBeNull();
	});

	it("lists recent activity, capped at five", async () => {
		const activity = Array.from({ length: 6 }, (_, i) => ({
			id: i + 1,
			type: "update",
			cardId: i + 1,
			cardTitle: `Card ${i + 1}`,
			fromColumn: null,
			toColumn: null,
			actor: { username: "ana", displayName: "Ana" },
			createdAt: "2026-12-01T12:00:00Z",
		}));
		mockUseBoard.mockReturnValue({ metrics: null, activity });
		renderPage();
		await screen.findByText("5 done");
		expect(screen.getByText(/updated “Card 1”/)).toBeTruthy();
		expect(screen.getByText(/updated “Card 5”/)).toBeTruthy();
		expect(screen.queryByText(/updated “Card 6”/)).toBeNull();
		expect(screen.getByRole("link", { name: /View all/ })).toBeTruthy();
	});

	it("first tile (Throughput) is the hero; the other tiles are brief cards", async () => {
		renderPage();
		await screen.findByText("5 done");
		const hero = tile("Throughput");
		expect(hero.className).toMatch(/\bbg-hero\b/);
		expect(hero.className).toMatch(/\btext-on-action\b/);
		expect(hero.className).toMatch(/\bshadow-glow\b/);
		for (const label of ["Lead time", "Cycle time", "Work in progress"]) {
			const card = tile(label);
			expect(card.className).toMatch(/\bbg-surface\b/);
			expect(card.className).toMatch(/\brounded-lg\b/);
			expect(card.className).toMatch(/\bshadow-md\b/);
			expect(card.className).not.toMatch(/\bbg-hero\b/);
		}
	});

	it("shows only flow metrics — no capacity, orbit or burndown", async () => {
		renderPage();
		await screen.findByText("5 done");
		expect(screen.queryByText(/capacity|orbit|burndown/i)).toBeNull();
	});

	it("shows the activity empty state with a link to the board", async () => {
		renderPage();
		await screen.findByText("5 done");
		expect(screen.getByText("No activity yet")).toBeTruthy();
		expect(
			screen.getByRole("link", { name: /Go to board/ }).getAttribute("href"),
		).toBe("/board");
	});

	it("gives the WIP chart a persistent weekly data table (#253)", async () => {
		renderPage();
		await screen.findByText("5 done");
		const [, heading] = screen.getAllByRole("heading", {
			name: "Work in progress",
			level: 3,
		});
		const chart = heading.closest("section") as HTMLElement;
		const details = chart.querySelector("details");
		expect(details?.querySelector("summary")?.textContent).toMatch(
			/Show weekly data/,
		);
		const rows = Array.from(chart.querySelectorAll("table tbody tr")).map(
			(row) => Array.from(row.children).map((cell) => cell.textContent),
		);
		const weeks = toChartPoints(HISTORY).map((point) => point.week);
		expect(rows).toEqual([
			[weeks[0], "4 cards"],
			[weeks[1], "2 cards"],
		]);
	});
});
