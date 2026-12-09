import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
} from "@testing-library/react";
import { MemoryRouter, useNavigate } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
	const card = new Set<(e: { type: string }) => void>(),
		tracker = new Set<(e: { type: string }) => void>();
	return {
		get: vi.fn(),
		card,
		tracker,
		userId: 1,
		revision: 0,
		workspaces: [1, 2],
		subscribeCard: (fn: (e: { type: string }) => void) => {
			card.add(fn);
			return () => card.delete(fn);
		},
		subscribeTracker: (fn: (e: { type: string }) => void) => {
			tracker.add(fn);
			return () => tracker.delete(fn);
		},
	};
});
vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => ({
		user: { id: mocks.userId },
		workspaces: mocks.workspaces.map((id) => ({ id })),
	}),
}));
vi.mock("../board", async (importOriginal) => ({
	...(await importOriginal<typeof import("../board")>()),
	useBoard: () => ({
		subscribeCardEvents: mocks.subscribeCard,
		subscribeTrackerEvents: mocks.subscribeTracker,
		connectionRevision: mocks.revision,
	}),
}));
vi.mock("./myWorkCountApi", () => ({ myWorkCountApi: { get: mocks.get } }));

import {
	beginMyWorkMutation,
	resetMyWorkMutationsForTests,
} from "../../shared/workItemMutations";
import {
	MyWorkCountBadge,
	MyWorkCountProvider,
	useMyWorkNudge,
} from "./MyWorkCount";

function NudgeProbe() {
	const { count, nudge } = useMyWorkNudge();
	return <output aria-label="nudge">{JSON.stringify({ count, nudge })}</output>;
}

function FilterButton() {
	const navigate = useNavigate();
	return (
		<button onClick={() => navigate("/my-work?scope=all&workspaceId=2&q=none")}>
			Change filters
		</button>
	);
}
function App() {
	return (
		<MemoryRouter initialEntries={["/my-work?q=other&limit=1"]}>
			<MyWorkCountProvider>
				<MyWorkCountBadge />
				<MyWorkCountBadge />
				<FilterButton />
			</MyWorkCountProvider>
		</MemoryRouter>
	);
}
const flush = () => act(async () => {});
const advance = (ms: number) =>
	act(async () => {
		vi.advanceTimersByTime(ms);
	});
beforeEach(() => {
	vi.useFakeTimers();
	mocks.get.mockResolvedValue({ count: 64 });
});
afterEach(() => {
	cleanup();
	vi.useRealTimers();
	vi.resetAllMocks();
	mocks.userId = 1;
	mocks.revision = 0;
	mocks.workspaces = [1, 2];
	resetMyWorkMutationsForTests();
});
describe("shared My Work count", () => {
	it("shares one unfiltered request across nav badges and ignores page filters", async () => {
		render(<App />);
		await flush();
		expect(
			screen.getAllByLabelText("64 active tasks assigned to you"),
		).toHaveLength(2);
		expect(mocks.get).toHaveBeenCalledTimes(1);
		expect(mocks.get).toHaveBeenCalledWith();
		fireEvent.click(screen.getByRole("button", { name: "Change filters" }));
		await flush();
		expect(
			screen.getAllByLabelText("64 active tasks assigned to you"),
		).toHaveLength(2);
		expect(mocks.get).toHaveBeenCalledTimes(1);
	});
	it("refreshes from events without starvation, mutation bus, reconnect, focus and other-workspace polling", async () => {
		const view = render(<App />);
		await flush();
		mocks.get.mockResolvedValue({ count: 63 });
		for (let i = 0; i < 3; i++) {
			act(() => {
				for (const handler of mocks.card) handler({ type: "card.updated" });
			});
			await advance(50);
		}
		expect(
			screen.getAllByLabelText("63 active tasks assigned to you"),
		).toHaveLength(2);
		mocks.get.mockResolvedValue({ count: 62 });
		act(() => {
			for (const handler of mocks.tracker) handler({ type: "tracker.deleted" });
		});
		await advance(150);
		expect(
			screen.getAllByLabelText("62 active tasks assigned to you"),
		).toHaveLength(2);
		mocks.get.mockResolvedValue({ count: 61 });
		act(() => {
			beginMyWorkMutation({
				workspaceId: 2,
				source: "tracker",
				key: "TW-1",
			} as any);
		});
		await advance(150);
		expect(
			screen.getAllByLabelText("61 active tasks assigned to you"),
		).toHaveLength(2);
		mocks.get.mockResolvedValue({ count: 60 });
		mocks.revision++;
		view.rerender(<App />);
		await flush();
		expect(
			screen.getAllByLabelText("60 active tasks assigned to you"),
		).toHaveLength(2);
		mocks.get.mockResolvedValue({ count: 59 });
		fireEvent.focus(window);
		await flush();
		expect(
			screen.getAllByLabelText("59 active tasks assigned to you"),
		).toHaveLength(2);
		mocks.get.mockResolvedValue({ count: 58 });
		await advance(15000);
		expect(
			screen.getAllByLabelText("58 active tasks assigned to you"),
		).toHaveLength(2);
	});
	it("hides failed snapshots and ignores old users or membership responses", async () => {
		const view = render(<App />);
		await flush();
		mocks.get.mockRejectedValue(new Error("offline"));
		fireEvent.focus(window);
		await flush();
		expect(screen.queryByText("64")).toBeNull();
		let resolve!: (v: { count: number }) => void;
		mocks.get.mockReturnValueOnce(
			new Promise((r) => {
				resolve = r;
			}),
		);
		fireEvent.focus(window);
		mocks.userId = 2;
		mocks.get.mockResolvedValue({ count: 3 });
		view.rerender(<App />);
		await flush();
		await act(async () => resolve({ count: 99 }));
		expect(screen.queryByText("99")).toBeNull();
		expect(
			screen.getAllByLabelText("3 active tasks assigned to you"),
		).toHaveLength(2);
		mocks.workspaces = [2];
		mocks.get.mockReturnValue(new Promise(() => {}));
		view.rerender(<App />);
		expect(screen.queryByText("3")).toBeNull();
	});
	it("shares the due-soon nudge from the same request and drops a malformed one", async () => {
		const nudge = {
			overdue: 1,
			dueSoon: 2,
			firstDue: "2026-12-09",
			lastDue: "2026-12-11",
		};
		mocks.get.mockResolvedValue({ count: 5, nudge });
		const view = render(
			<MemoryRouter>
				<MyWorkCountProvider>
					<MyWorkCountBadge />
					<NudgeProbe />
				</MyWorkCountProvider>
			</MemoryRouter>,
		);
		await flush();
		expect(screen.getByLabelText("nudge").textContent).toBe(
			JSON.stringify({ count: 5, nudge }),
		);
		expect(mocks.get).toHaveBeenCalledTimes(1);
		mocks.get.mockResolvedValue({
			count: 4,
			nudge: { overdue: -1, dueSoon: "2", firstDue: 7, lastDue: null },
		});
		fireEvent.focus(window);
		await flush();
		expect(
			screen.getByLabelText("4 active tasks assigned to you"),
		).toBeTruthy();
		expect(screen.getByLabelText("nudge").textContent).toBe(
			JSON.stringify({ count: 4, nudge: null }),
		);
		view.unmount();
	});
	it("hides the badge when no tasks are assigned", async () => {
		mocks.get.mockResolvedValue({ count: 0, nudge: null });
		render(
			<MemoryRouter>
				<MyWorkCountProvider>
					<MyWorkCountBadge />
					<NudgeProbe />
				</MyWorkCountProvider>
			</MemoryRouter>,
		);
		await flush();
		expect(screen.getByLabelText("nudge").textContent).toBe(
			JSON.stringify({ count: 0, nudge: null }),
		);
		expect(screen.queryByLabelText(/active task/)).toBeNull();
	});
	it("renders nothing outside the provider", () => {
		render(
			<>
				<MyWorkCountBadge />
				<NudgeProbe />
			</>,
		);
		expect(screen.getByLabelText("nudge").textContent).toBe(
			JSON.stringify({ count: null, nudge: null }),
		);
		expect(screen.queryByLabelText(/active task/)).toBeNull();
	});
});
