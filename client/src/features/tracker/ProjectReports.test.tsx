import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
} from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { api } from "../../api";
import {
	backlogStatus,
	makeProject,
	makeWorkItem,
} from "../../shared/trackerFixtures.test-support";
import { workloadApi } from "../workload";
import { ProjectReports } from "./ProjectReports";

vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => ({ activeWorkspaceId: 7 }),
}));
vi.mock("../../api", () => ({
	api: { getMetrics: vi.fn(), getMetricsHistory: vi.fn() },
}));
vi.mock("../workload", () => ({ workloadApi: { get: vi.fn() } }));
const item = makeWorkItem({ id: 4, status: backlogStatus, projectId: 1 });
const view = (id = 1) => (
	<MemoryRouter>
		<ProjectReports
			data={{
				project: makeProject({ id }),
				projectItems: id === 1 ? [item] : [],
			}}
		/>
	</MemoryRouter>
);
beforeEach(() => {
	vi.mocked(api.getMetrics).mockResolvedValue({
		wipCount: 3,
		throughput: 99,
		avgLeadTimeMs: null,
		avgCycleTimeMs: null,
	});
	vi.mocked(api.getMetricsHistory).mockResolvedValue({
		weeks: [
			{
				weekStart: "2026-12-20",
				throughput: 5,
				wipCount: 7,
				avgLeadTimeMs: null,
				avgCycleTimeMs: null,
			},
		],
	});
	vi.mocked(workloadApi.get).mockResolvedValue({
		members: [
			{
				userId: 1,
				displayName: "Kai",
				open: 99,
				inProgress: 7,
				projects: [
					{ projectId: 1, name: "A", open: 4, inProgress: 2 },
					{ projectId: 2, name: "B", open: 95, inProgress: 5 },
				],
			},
		],
		unassigned: 99,
	});
});
afterEach(() => {
	cleanup();
	vi.resetAllMocks();
});
it("uses dashboard week, current WIP and only this project’s workload", async () => {
	render(view());
	expect(await screen.findByText("5 done")).toBeTruthy();
	expect(screen.getByText("3 in progress")).toBeTruthy();
	expect(screen.getByText("4 open · 2 in progress")).toBeTruthy();
	expect(
		screen.getByRole("link", { name: /Workspace Rename/ }).getAttribute("href"),
	).toBe("/tracker/CA-1");
	expect(api.getMetricsHistory).toHaveBeenCalledWith(7, 8, 1);
	expect(api.getMetrics).toHaveBeenCalledWith(7, 1);
});
it("retries a failed request and handles empty buckets", async () => {
	vi.mocked(workloadApi.get).mockRejectedValueOnce(new Error());
	render(view(3));
	fireEvent.click(await screen.findByText("Try again"));
	expect(await screen.findByText("No assigned open items.")).toBeTruthy();
});
it("ignores late results after changing projects", async () => {
	type Result = Awaited<ReturnType<typeof workloadApi.get>>;
	let resolve!: (value: Result) => void;
	const late = new Promise<Result>((done) => {
		resolve = done;
	});
	vi.mocked(workloadApi.get).mockReturnValueOnce(late);
	const page = render(view());
	page.rerender(view(2));
	expect(await screen.findByText("95 open · 5 in progress")).toBeTruthy();
	await act(async () => {
		resolve({ members: [], unassigned: 0 });
		await late;
	});
	expect(screen.getByText("95 open · 5 in progress")).toBeTruthy();
});
