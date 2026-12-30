import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeWorkItem } from "../../shared/trackerFixtures.test-support";
import type { LiveItemEvent } from "./trackerLiveItemEvent";
import type { WorkItem } from "./trackerTypes";
import { useTrackerListData } from "./useTrackerListData";

const mockApi = vi.hoisted(() => ({
	listTrackerVocabularies: vi.fn(),
	listWorkItems: vi.fn(),
	listTrackerProjects: vi.fn(),
	getWorkspaceMembers: vi.fn(),
	getWorkItem: vi.fn(),
}));

vi.mock("../../api", async (importOriginal) => ({
	...(await importOriginal<typeof import("../../api")>()),
	api: mockApi,
}));

const status = {
	id: 1,
	kind: "status" as const,
	name: "Todo",
	position: 1,
	colour: "x",
};

function item(overrides: Partial<WorkItem> & { key: string }): WorkItem {
	return makeWorkItem({ id: 1, status, columnId: 1, ...overrides });
}

function setup() {
	let emitTracker: (event: LiveItemEvent) => void = () => undefined;
	let emitCard: (event: LiveItemEvent) => void = () => undefined;
	const unsubscribed: string[] = [];
	const subscribeTrackerEvents = (handler: (event: LiveItemEvent) => void) => {
		emitTracker = handler;
		return () => {
			unsubscribed.push("tracker");
		};
	};
	// The board stream sends card.* on its own registry.
	const subscribeCardEvents = (handler: (event: LiveItemEvent) => void) => {
		emitCard = handler;
		return () => {
			unsubscribed.push("card");
		};
	};
	// Stable props: a new callback per render would re-run the load effect.
	const options = {
		workspaceId: 1,
		showToast: vi.fn(),
		subscribeTrackerEvents,
		subscribeCardEvents,
		registerRefreshTrackerList: vi.fn(),
		revealGroup: vi.fn(),
	};
	const hook = renderHook(() => useTrackerListData(options));
	const emit = (event: LiveItemEvent) =>
		act(() =>
			event.type.startsWith("card.") ? emitCard(event) : emitTracker(event),
		);
	return { hook, emit, unsubscribed };
}

describe("useTrackerListData live events", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockApi.listTrackerVocabularies.mockResolvedValue([]);
		mockApi.listTrackerProjects.mockResolvedValue([]);
		mockApi.getWorkspaceMembers.mockResolvedValue({ members: [] });
		mockApi.listWorkItems.mockResolvedValue([
			item({ key: "CA-1", title: "Old" }),
			item({ key: "CA-2", id: 2 }),
		]);
	});

	it("patches a card.updated row without listing work items again", async () => {
		const { hook, emit } = setup();
		await waitFor(() => expect(hook.result.current.items).toHaveLength(2));
		mockApi.getWorkItem.mockResolvedValue(
			item({ key: "CA-1", title: "New", version: 2 }),
		);
		await emit({ type: "card.updated", payload: { key: "CA-1" } });
		await waitFor(() =>
			expect(hook.result.current.items[0]?.title).toBe("New"),
		);
		expect(mockApi.getWorkItem).toHaveBeenCalledWith(1, "CA-1");
		expect(mockApi.listWorkItems).toHaveBeenCalledTimes(1);
	});

	it("removes a card.deleted row without any fetch", async () => {
		const { hook, emit } = setup();
		await waitFor(() => expect(hook.result.current.items).toHaveLength(2));
		await emit({ type: "card.deleted", payload: { key: "CA-1" } });
		expect(hook.result.current.items.map((it) => it.key)).toEqual(["CA-2"]);
		expect(mockApi.getWorkItem).not.toHaveBeenCalled();
		expect(mockApi.listWorkItems).toHaveBeenCalledTimes(1);
	});

	it("falls back to a full reload for an event without a key", async () => {
		const { hook, emit } = setup();
		await waitFor(() => expect(hook.result.current.items).toHaveLength(2));
		await emit({ type: "card.updated" });
		await waitFor(() => expect(mockApi.listWorkItems).toHaveBeenCalledTimes(2));
		expect(mockApi.getWorkItem).not.toHaveBeenCalled();
	});

	it("patches a tracker.updated row by tracker item id", async () => {
		mockApi.listWorkItems.mockResolvedValue([
			item({ key: "CA-1", id: 9, columnId: null, title: "Old" }),
		]);
		const { hook, emit } = setup();
		await waitFor(() => expect(hook.result.current.items).toHaveLength(1));
		mockApi.getWorkItem.mockResolvedValue(
			item({ key: "CA-1", id: 9, columnId: null, title: "New", version: 2 }),
		);
		await emit({ type: "tracker.updated", trackerItemId: 9 });
		await waitFor(() =>
			expect(hook.result.current.items[0]?.title).toBe("New"),
		);
		expect(mockApi.listWorkItems).toHaveBeenCalledTimes(1);
	});

	it("unsubscribes from both event streams on unmount", async () => {
		const { hook, unsubscribed } = setup();
		await waitFor(() => expect(hook.result.current.items).toHaveLength(2));
		hook.unmount();
		expect(unsubscribed.sort()).toEqual(["card", "tracker"]);
	});
});
