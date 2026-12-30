import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
} from "@testing-library/react";
import { StrictMode } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	workspaceId: 1,
	userId: 1,
	cardId: 42,
	get: vi.fn(),
	set: vi.fn(),
	save: vi.fn(),
	beat: vi.fn(),
	online: vi.fn(),
}));
vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => ({
		activeWorkspaceId: mocks.workspaceId,
		user: { id: mocks.userId },
	}),
}));
vi.mock("../../api", () => ({
	api: {
		heartbeat: mocks.beat,
		getPresence: mocks.online,
	},
	ApiError: class extends Error {
		status = 500;
	},
}));
vi.mock("../../shared/cardEditingApi", () => ({
	cardEditingApi: { get: mocks.get, set: mocks.set },
}));
vi.mock("./useContextPanelEditor", () => ({
	useContextPanelEditor: () => ({
		activeWorkspaceId: mocks.workspaceId,
		card: card(),
		title: "A task",
		description: "Details",
		assigneeIds: [],
		assigneeOptions: [],
		dueDate: null,
		labelIds: [],
		phaseId: null,
		priorityId: null,
		projectId: null,
		setTitle: () => {},
		setDescription: () => {},
		setAssigneeIds: () => {},
		setDueDate: () => {},
		setLabelIds: () => {},
		setPhaseId: () => {},
		setPriorityId: () => {},
		setProjectId: () => {},
		showTaskActions: false,
		ticketIntakeEnabled: false,
		save: mocks.save,
	}),
}));
vi.mock("./BoardCardTaxonomyFields", async () => {
	const { useState } = await import("react");
	const { TrackerPropertyPicker } = await import(
		"../../shared/TrackerPropertyPicker"
	);
	return {
		default: function MockTaxonomy() {
			const [open, setOpen] = useState(false);
			return (
				<TrackerPropertyPicker
					placeholder="Priority"
					searchPlaceholder="Find priority"
					triggerLabel="Field priority"
					icon={null}
					options={[{ id: "1", label: "High", selected: false }]}
					open={open}
					onOpenChange={setOpen}
					onSelect={() => {}}
					variant="inline"
				/>
			);
		},
	};
});
vi.mock("./CardAttachments", () => ({ default: () => null }));

import { ApiError } from "../../shared/apiRequest";
import { CardEditingIndicator } from "../../shared/CardEditingIndicator";
import { PresenceProvider } from "../../shared/PresenceContext";
import { useCardEditingLease } from "../../shared/useCardEditingLease";
import { TrackerRow } from "../tracker";
import { ContextPanelEditor } from "./ContextPanelEditor";
import ListView from "./ListView";

function card() {
	return {
		id: mocks.cardId,
		columnId: 5,
		title: "A task",
		description: "Details",
		position: 0.5,
		version: 1,
		key: "CA-1",
		createdAt: "2026-12-08T00:00:00Z",
		updatedAt: "2026-12-08T00:00:00Z",
		startedAt: null,
		doneAt: null,
		dueDate: null,
		assignees: [],
	};
}
function App() {
	return (
		<MemoryRouter>
			<PresenceProvider>
				<ContextPanelEditor
					board={{} as any}
					card={card()}
					saveCard={async () => "saved"}
					renderFocusEntryButton={() => null}
					onClose={() => {}}
				/>
				<CardEditingIndicator cardId={mocks.cardId} />
				<button>Outside</button>
			</PresenceProvider>
		</MemoryRouter>
	);
}
const editor = (userId: number, displayName: string, ttl = 30000) => ({
	cardId: 42,
	userId,
	displayName,
	expiresAt: new Date(Date.now() + ttl).toISOString(),
});
const flush = () => act(async () => {});
const advance = (ms: number) =>
	act(async () => {
		vi.advanceTimersByTime(ms);
	});
beforeEach(() => {
	vi.useFakeTimers();
	mocks.beat.mockResolvedValue({ ok: true });
	mocks.online.mockResolvedValue({ users: [] });
	mocks.get.mockResolvedValue([]);
	mocks.set.mockResolvedValue(undefined);
	mocks.save.mockResolvedValue(undefined);
});
afterEach(async () => {
	cleanup();
	await flush();
	vi.useRealTimers();
	vi.resetAllMocks();
	mocks.workspaceId = 1;
	mocks.userId = 1;
	mocks.cardId = 42;
});
describe("card editing presence", () => {
	it("starts from actual fields, renews, stops on save/blur and hides self", async () => {
		mocks.get.mockResolvedValue([editor(1, "Alice"), editor(2, "Bob")]);
		render(<App />);
		await flush();
		expect(screen.getByText("Bob is editing")).toBeTruthy();
		expect(screen.queryByText("Alice is editing")).toBeNull();
		expect(mocks.set).not.toHaveBeenCalled();
		const title = screen.getByLabelText("Title");
		act(() => title.focus());
		await flush();
		const token = mocks.set.mock.calls[0][2];
		expect(mocks.set).toHaveBeenCalledWith(1, 42, token, true);
		await advance(10000);
		expect(
			mocks.set.mock.calls.filter((call) => call[3] === true),
		).toHaveLength(2);
		fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
		await flush();
		expect(mocks.save).toHaveBeenCalledTimes(1);
		expect(mocks.set).toHaveBeenCalledWith(1, 42, token, false);
		fireEvent.input(title, { target: { value: "Next" } });
		await flush();
		const next = mocks.set.mock.calls
			.filter((call) => call[3] === true)
			.at(-1)![2];
		expect(next).not.toBe(token);
		act(() => screen.getByRole("button", { name: "Outside" }).focus());
		await flush();
		expect(mocks.set).toHaveBeenCalledWith(1, 42, next, false);
	});
	it("serializes pending start and stop and never stacks failed heartbeats", async () => {
		let start!: () => void;
		mocks.set.mockImplementationOnce(
			() =>
				new Promise<void>((resolve) => {
					start = resolve;
				}),
		);
		const view = render(<App />);
		await flush();
		act(() => screen.getByLabelText("Title").focus());
		await flush();
		await advance(20000);
		expect(mocks.set).toHaveBeenCalledTimes(1);
		view.unmount();
		await flush();
		expect(mocks.set).toHaveBeenCalledTimes(1);
		await act(async () => start());
		expect(mocks.set.mock.calls.map((call) => call[3])).toEqual([true, false]);
		render(<App />);
		await flush();
		act(() => screen.getByLabelText("Title").focus());
		await flush();
		mocks.set.mockRejectedValueOnce(new Error("offline"));
		await advance(10000);
		await advance(10000);
		expect(
			mocks.set.mock.calls.filter((call) => call[3] === true).length,
		).toBeGreaterThanOrEqual(4);
	});
	it("uses a new cycle while an older stop is still pending and resets on card changes", async () => {
		const view = render(<App />);
		await flush();
		const title = screen.getByLabelText("Title");
		act(() => title.focus());
		await flush();
		const old = mocks.set.mock.calls[0][2];
		let stop!: () => void;
		mocks.set.mockImplementationOnce(
			() =>
				new Promise<void>((r) => {
					stop = r;
				}),
		);
		fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
		await flush();
		fireEvent.input(title, { target: { value: "More" } });
		await flush();
		const next = mocks.set.mock.calls
			.filter((call) => call[3] === true)
			.at(-1)![2];
		expect(next).not.toBe(old);
		await act(async () => stop());
		mocks.cardId = 43;
		view.rerender(<App />);
		await flush();
		expect(mocks.set).toHaveBeenCalledWith(1, 42, next, false);
		expect(mocks.set.mock.calls.some((call) => call[1] === 43 && call[3])).toBe(
			false,
		);
	});
	it("cleans every StrictMode cycle without clearing the newer session", async () => {
		function Controlled() {
			useCardEditingLease(42, true);
			return null;
		}
		const view = render(
			<StrictMode>
				<PresenceProvider>
					<Controlled />
				</PresenceProvider>
			</StrictMode>,
		);
		await flush();
		const tokens = mocks.set.mock.calls
			.filter((call) => call[3] === true)
			.map((call) => call[2]);
		expect(new Set(tokens).size).toBe(2);
		view.unmount();
		await flush();
		for (const token of tokens)
			expect(mocks.set).toHaveBeenCalledWith(1, 42, token, false);
	});
	it("expires locally while GET hangs and discards late expired responses", async () => {
		mocks.get.mockResolvedValueOnce([editor(2, "Bob", 5000)]);
		render(<App />);
		await flush();
		expect(screen.getByText("Bob is editing")).toBeTruthy();
		let finish!: (rows: unknown) => void;
		mocks.get.mockReturnValue(
			new Promise((resolve) => {
				finish = resolve;
			}),
		);
		await advance(6000);
		expect(screen.queryByText("Bob is editing")).toBeNull();
		expect(mocks.get).toHaveBeenCalledTimes(2);
		await act(async () => finish([editor(2, "Expired", -1)]));
		expect(screen.queryByText("Expired is editing")).toBeNull();
	});
	it("hides stale workspace/user results before paint and clears revoked access", async () => {
		let old!: (rows: unknown) => void;
		mocks.get.mockReturnValueOnce(
			new Promise((resolve) => {
				old = resolve;
			}),
		);
		const view = render(<App />);
		mocks.workspaceId = 2;
		mocks.get.mockResolvedValue([editor(3, "Eve")]);
		view.rerender(<App />);
		await flush();
		expect(screen.getByText("Eve is editing")).toBeTruthy();
		await act(async () => old([editor(2, "Bob")]));
		expect(screen.queryByText("Bob is editing")).toBeNull();
		mocks.get.mockRejectedValue(new ApiError("Not found", 404));
		await advance(3000);
		expect(screen.queryByText("Eve is editing")).toBeNull();
		mocks.userId = 2;
		mocks.get.mockResolvedValue([editor(1, "Alice"), editor(2, "Bob")]);
		view.rerender(<App />);
		await flush();
		expect(screen.getByText("Alice is editing")).toBeTruthy();
		expect(screen.queryByText("Bob is editing")).toBeNull();
	});
	it("tracks a real portaled tracker board-source picker, excludes kebab and tracker-only", async () => {
		const statuses = [
			{
				id: 1,
				kind: "status" as const,
				name: "Backlog",
				position: 0.5,
				colour: "#888",
			},
		];
		function Row({ source }: { source: "board" | "tracker" }) {
			return (
				<MemoryRouter>
					<PresenceProvider>
						<TrackerRow
							item={
								{
									...card(),
									key: "CA-1",
									columnId: source === "board" ? 5 : null,
									status: statuses[0],
									priority: null,
									labels: [],
									assignees: [],
									projectId: null,
									phaseId: null,
									startDate: null,
									endDate: null,
								} as any
							}
							statuses={statuses}
							priorities={[]}
							onStatusChange={() => {}}
							onPriorityChange={() => {}}
						/>
					</PresenceProvider>
				</MemoryRouter>
			);
		}
		mocks.get.mockResolvedValue([editor(2, "Bob")]);
		const view = render(<Row source="board" />);
		await flush();
		expect(screen.getByText("Bob is editing")).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: "More properties" }));
		await flush();
		expect(mocks.set).not.toHaveBeenCalled();
		fireEvent.click(screen.getByRole("button", { name: "More properties" }));
		fireEvent.click(screen.getByRole("button", { name: "Backlog, CA-1" }));
		await flush();
		expect(mocks.set).toHaveBeenCalledWith(1, 42, expect.any(String), true);
		const combo = screen.getByRole("combobox", { name: "Change status…" });
		expect(
			screen.getByTestId("tracker-row-CA-1").parentElement?.contains(combo),
		).toBe(false);
		act(() => combo.focus());
		await flush();
		expect(
			mocks.set.mock.calls.filter((call) => call[3] === false),
		).toHaveLength(0);
		fireEvent.click(screen.getByRole("option", { name: /Backlog/ }));
		await flush();
		expect(mocks.set.mock.calls.some((call) => call[3] === false)).toBe(true);
		view.rerender(<Row source="tracker" />);
		expect(screen.queryByText("Bob is editing")).toBeNull();
		await flush();
		mocks.set.mockClear();
		fireEvent.click(screen.getByRole("button", { name: "Backlog, CA-1" }));
		await flush();
		expect(mocks.set).not.toHaveBeenCalled();
	});
});

it("keeps the same form lease while focus moves into a portaled picker", async () => {
	render(<App />);
	await flush();
	const trigger = screen.getByRole("button", { name: "Field priority" });
	act(() => trigger.focus());
	await flush();
	fireEvent.click(trigger);
	await flush();
	const combo = screen.getByRole("combobox", { name: "Find priority" });
	expect(screen.getByRole("region", { name: "Details" }).contains(combo)).toBe(
		false,
	);
	act(() => combo.focus());
	await flush();
	expect(mocks.set.mock.calls.filter((call) => call[3] === true)).toHaveLength(
		1,
	);
	expect(mocks.set.mock.calls.filter((call) => call[3] === false)).toHaveLength(
		0,
	);
	act(() => screen.getByRole("button", { name: "Outside" }).focus());
	await flush();
	expect(mocks.set.mock.calls.filter((call) => call[3] === false)).toHaveLength(
		1,
	);
});

it("does not let completion of an old save end a new editing cycle", async () => {
	let finishSave!: () => void;
	mocks.save.mockReturnValueOnce(
		new Promise<void>((resolve) => {
			finishSave = resolve;
		}),
	);
	render(<App />);
	await flush();
	const title = screen.getByLabelText("Title");
	act(() => title.focus());
	await flush();
	const old = mocks.set.mock.calls[0][2];
	fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
	await flush();
	fireEvent.input(title, { target: { value: "New draft" } });
	await flush();
	const next = mocks.set.mock.calls
		.filter((call) => call[3] === true)
		.at(-1)![2];
	expect(next).not.toBe(old);
	await act(async () => finishSave());
	expect(
		mocks.set.mock.calls.some((call) => call[2] === next && call[3] === false),
	).toBe(false);
});

it("leases the real board list column picker through selection, Escape and unmount", async () => {
	mocks.get.mockResolvedValue([editor(2, "Bob")]);
	const onColumnChange = vi.fn();
	const task = card();
	const columns = [
		{ id: 5, title: "Backlog", position: 0.5, cards: [task], color: null },
		{ id: 6, title: "Done", position: 1.5, cards: [], color: null },
	] as any;
	const view = render(
		<PresenceProvider>
			<ListView
				columns={columns}
				onOpenCard={() => {}}
				onColumnChange={onColumnChange}
			/>
		</PresenceProvider>,
	);
	await flush();
	expect(mocks.set).not.toHaveBeenCalled();
	expect(screen.getByText("Bob is editing")).toBeTruthy();
	const open = async () => {
		fireEvent.click(screen.getByRole("button", { name: "Backlog, A task" }));
		await flush();
		expect(mocks.set).toHaveBeenLastCalledWith(1, 42, expect.any(String), true);
	};
	await open();
	fireEvent.click(screen.getByRole("option", { name: /Done/ }));
	await flush();
	expect(onColumnChange).toHaveBeenCalledWith(task, 6);
	expect(mocks.set).toHaveBeenLastCalledWith(1, 42, expect.any(String), false);
	await open();
	fireEvent.keyDown(screen.getByRole("combobox", { name: "Change column…" }), {
		key: "Escape",
	});
	await flush();
	expect(mocks.set).toHaveBeenLastCalledWith(1, 42, expect.any(String), false);
	await open();
	view.unmount();
	await flush();
	expect(mocks.set).toHaveBeenLastCalledWith(1, 42, expect.any(String), false);
});
